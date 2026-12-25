<script module lang="ts">
	// Eine Sicherung mit Fotos wiegt wenige MB, auch mit vielen Meldungen bleibt sie unter diesem
	// Limit; alles darüber ist keine App-Sicherung und würde beim Einlesen den Arbeitsspeicher
	// belasten.
	const MAX_BACKUP_FILE_SIZE_BYTES = 25 * 1024 * 1024;
</script>

<script lang="ts">
	/**
	 * Abschnitt „Sicherung & Abgleich“: exportiert Historie und Profil als Datei und liest sie
	 * auf einem anderen Gerät wieder ein. Die Daten verlassen das Gerät nur über diese Datei.
	 */
	import { ChevronDown } from '@lucide/svelte';
	import { tick } from 'svelte';
	import BackupConflictDialog from '#lib/components/BackupConflictDialog.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { parseBackup, serializeBackup } from '#lib/backup/backupSchema.ts';
	import { isSameProfile } from '#lib/backup/isSameProfile.ts';
	import {
		buildWritePlan,
		describeWritePlan,
		type MergeDecisions
	} from '#lib/backup/applyHistoryMerge.ts';
	import { mergeHistory, needsDecision, type HistoryMerge } from '#lib/backup/mergeHistory.ts';
	import { buildBackupFileName, deliverBackup } from '#lib/backup/shareBackup.ts';
	import {
		addEntry,
		getProfile,
		listEntries,
		saveProfile,
		type UserProfile
	} from '#lib/history/db.ts';
	import { buttonDestructive, buttonPrimary, buttonSecondary } from '#lib/ui/buttonStyles.ts';

	interface Props {
		/** Wird nach einem Import mit neuen Einträgen aufgerufen, damit die Liste neu lädt. */
		onImported: () => void | Promise<void>;
		/**
		 * Klappbar und zu Beginn zugeklappt, sobald die Historie Einträge hat; ohne Einträge ist der
		 * Abschnitt eine feste Box.
		 */
		collapsible?: boolean;
	}

	let { onImported, collapsible = false }: Props = $props();

	const contentId = $props.id();
	let open = $state(false);
	const contentHidden = $derived(collapsible && !open);

	let statusMessage = $state('');
	let errorMessage = $state('');
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement | undefined>(undefined);
	let restoreButton = $state<HTMLButtonElement | undefined>(undefined);
	// Während des Abgleich-Dialogs ist „Wiederherstellen“ gesperrt; der Dialog kann den Fokus beim
	// Schließen deshalb nicht dorthin zurückgeben, das übernimmt `returnFocusToRestoreButton`.
	let focusRestoreButtonAfterDialogs = false;
	let profileDialog = $state<HTMLDialogElement | undefined>(undefined);
	let incomingProfile = $state<UserProfile | null>(null);
	let importSummary = '';
	let conflictDialog = $state<HTMLDialogElement | undefined>(undefined);
	let pendingMerge = $state<HistoryMerge | null>(null);
	let resolveDecisions: ((decisions: MergeDecisions | null) => void) | undefined;

	const NO_DECISIONS: MergeDecisions = { conflicts: new Map(), duplicates: new Map() };

	const resetMessages = () => {
		statusMessage = '';
		errorMessage = '';
	};

	/** Schreibt Historie und Profil in eine Datei und übergibt sie an Teilen-Menü oder Download. */
	const exportBackup = async () => {
		resetMessages();
		busy = true;
		try {
			const [entries, profile] = await Promise.all([listEntries(), getProfile()]);
			if (entries.length === 0 && !profile) {
				statusMessage = 'Es gibt noch nichts zu sichern.';
				return;
			}
			const json = await serializeBackup(entries, profile);
			const delivery = await deliverBackup(json, buildBackupFileName());
			if (delivery === 'shared') statusMessage = 'Sicherung wurde weitergegeben.';
			if (delivery === 'downloaded') statusMessage = 'Sicherung wurde als Datei heruntergeladen.';
		} catch (error) {
			console.error('Sicherung konnte nicht erstellt werden', error);
			errorMessage = 'Die Sicherung konnte nicht erstellt werden.';
		} finally {
			busy = false;
		}
	};

	/** Öffnet den Abgleich-Dialog und wartet auf die Entscheidung; `null` heißt abgebrochen. */
	const requestDecisions = async (merge: HistoryMerge): Promise<MergeDecisions | null> => {
		pendingMerge = merge;
		await tick();
		return new Promise((resolve) => {
			resolveDecisions = resolve;
			conflictDialog?.showModal();
		});
	};

	/** Setzt den Fokus nach dem Abgleich zurück auf „Wiederherstellen“, sobald kein Dialog mehr offen ist. */
	const returnFocusToRestoreButton = async () => {
		if (!focusRestoreButtonAfterDialogs || profileDialog?.open) return;
		focusRestoreButtonAfterDialogs = false;
		await tick();
		restoreButton?.focus();
	};

	const handleDecide = (decisions: MergeDecisions | null) => {
		resolveDecisions?.(decisions);
		resolveDecisions = undefined;
		pendingMerge = null;
	};

	/**
	 * Liest die gewählte Datei. Lese- und Formatfehler schreiben nichts. Weichen Meldungen ab oder
	 * gibt es mögliche Dubletten, entscheidet der Nutzer vorher; ein Abbruch schreibt nichts. Das
	 * Einspielen der Einträge ist nicht atomar: Scheitert ein Schreibzugriff, bleiben die bereits
	 * geschriebenen Einträge erhalten, und die Liste wird trotzdem neu geladen.
	 */
	const importBackup = async (event: Event & { currentTarget: HTMLInputElement }) => {
		const input = event.currentTarget;
		const file = input.files?.[0];
		// Gleiche Datei erneut wählen können, z.B. nach einer Korrektur.
		input.value = '';
		if (!file) return;
		// Bringt der Import die ersten Einträge, wird der Abschnitt klappbar; er bleibt dabei offen,
		// damit Ergebnis und Profil-Rückfrage sichtbar bleiben.
		open = true;
		resetMessages();
		if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
			errorMessage = `Die Datei ist zu groß für eine Sicherung (höchstens ${MAX_BACKUP_FILE_SIZE_BYTES / (1024 * 1024)} MB).`;
			return;
		}
		busy = true;
		try {
			let parsed: ReturnType<typeof parseBackup>;
			let localEntries: Awaited<ReturnType<typeof listEntries>>;
			try {
				parsed = parseBackup(await file.text());
				localEntries = await listEntries();
			} catch (error) {
				console.error('Sicherungsdatei konnte nicht gelesen werden', error);
				errorMessage = 'Die Sicherung konnte nicht gelesen werden.';
				return;
			}
			if (!parsed.ok) {
				errorMessage = parsed.error;
				return;
			}
			const merge = await mergeHistory(localEntries, parsed.history);
			let decisions: MergeDecisions | null = NO_DECISIONS;
			if (needsDecision(merge)) {
				focusRestoreButtonAfterDialogs = true;
				decisions = await requestDecisions(merge);
			}
			if (!decisions) {
				statusMessage = 'Wiederherstellen abgebrochen, nichts übernommen.';
				return;
			}
			const plan = buildWritePlan(merge, decisions);
			let writtenCount = 0;
			try {
				for (const entry of plan.entries) {
					await addEntry(entry);
					writtenCount += 1;
				}
			} catch (error) {
				console.error('Sicherung konnte nicht vollständig gespeichert werden', error);
				errorMessage = `Die Sicherung konnte nur teilweise gespeichert werden (${writtenCount} von ${plan.entries.length} ${plan.replaced > 0 ? 'Meldungen' : 'neuen Meldungen'}).`;
				if (writtenCount === 0) return;
				try {
					await onImported();
				} catch (refreshError) {
					// Die Teilerfolg-Meldung bleibt stehen; sie sagt mehr als ein Hinweis aufs Neuladen.
					console.error('Liste konnte nach dem Teilimport nicht neu geladen werden', refreshError);
				}
				return;
			}
			importSummary = describeWritePlan(plan);
			statusMessage = importSummary;
			if (plan.entries.length > 0) {
				try {
					await onImported();
				} catch (error) {
					console.error('Liste konnte nach dem Import nicht neu geladen werden', error);
					errorMessage =
						'Die Meldungen wurden gespeichert, die Liste konnte aber nicht aktualisiert werden. Lade die Seite neu.';
				}
			}

			if (!parsed.profile) return;
			try {
				const localProfile = await getProfile();
				if (!localProfile) {
					await saveProfile(parsed.profile);
					statusMessage = `${importSummary} Profil übernommen.`;
				} else if (!isSameProfile(localProfile, parsed.profile)) {
					incomingProfile = parsed.profile;
					profileDialog?.showModal();
				}
			} catch (error) {
				console.error('Profil konnte beim Import nicht übernommen werden', error);
				errorMessage = 'Die Meldungen wurden übernommen, das Profil aber nicht.';
			}
		} catch (error) {
			console.error('Sicherung konnte nicht vollständig eingespielt werden', error);
			errorMessage = 'Die Sicherung konnte nicht vollständig eingespielt werden.';
		} finally {
			busy = false;
			await returnFocusToRestoreButton();
		}
	};

	const closeProfileDialog = () => {
		profileDialog?.close();
		incomingProfile = null;
	};

	const keepLocalProfile = () => {
		statusMessage = `${importSummary} Lokales Profil beibehalten.`;
		closeProfileDialog();
	};

	const overwriteProfile = async () => {
		try {
			if (incomingProfile) await saveProfile(incomingProfile);
			statusMessage = `${importSummary} Profil überschrieben.`;
		} catch (error) {
			console.error('Profil konnte nicht gespeichert werden', error);
			errorMessage = 'Das Profil konnte nicht gespeichert werden.';
		}
		closeProfileDialog();
	};
</script>

<section aria-labelledby="backup-heading" class="group-inset">
	<h2
		id="backup-heading"
		class="text-xl font-semibold tracking-tight text-ink {collapsible ? '' : 'px-4 pt-4'}"
	>
		{#if collapsible}
			<button
				type="button"
				onclick={() => (open = !open)}
				aria-expanded={open}
				aria-controls={contentId}
				class="flex min-h-12 w-full items-center justify-between gap-3 p-4 text-left hover:bg-pressed active:bg-pressed"
			>
				Sicherung &amp; Abgleich
				<ChevronDown
					class="size-5 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none {open
						? 'rotate-180'
						: ''}"
					aria-hidden="true"
				/>
			</button>
		{:else}
			Sicherung &amp; Abgleich
		{/if}
	</h2>
	<div
		id={contentId}
		hidden={contentHidden}
		class="flex flex-col gap-3 px-4 pb-4 {collapsible ? '' : 'pt-3'}"
	>
		<p class="text-base text-ink-muted">
			Sichere Historie und Profil als Datei, z. B. in iCloud Drive, und lies sie auf einem anderen
			Gerät wieder ein. Deine Daten verlassen das Gerät nur über diese Datei – es gibt keinen
			Server, der sie speichert. Die Datei enthält persönliche Daten und Fotos, bewahre sie sicher
			auf.
		</p>
		<div class="flex flex-col gap-2 sm:flex-row">
			<button type="button" onclick={exportBackup} disabled={busy} class="flex-1 {buttonPrimary}">
				Sichern
			</button>
			<button
				bind:this={restoreButton}
				type="button"
				onclick={() => fileInput?.click()}
				disabled={busy}
				class="flex-1 {buttonSecondary}"
			>
				Wiederherstellen
			</button>
		</div>
	</div>
	<!-- Außerhalb des klappbaren Inhalts: Ein Ergebnis bleibt sichtbar und wird angesagt, auch wenn
	     der Abschnitt während des Sicherns zugeklappt wird. -->
	<p role="status" aria-live="polite" class="mx-4 mb-4 text-base text-ink empty:hidden">
		{statusMessage}
	</p>
	<p role="alert" class="mx-4 mb-4 text-base font-medium text-error-fg empty:hidden">
		{errorMessage}
	</p>
	<input
		bind:this={fileInput}
		type="file"
		accept="application/json,.json"
		aria-label="Sicherungsdatei auswählen"
		tabindex="-1"
		onchange={importBackup}
		class="sr-only"
	/>
</section>

{#if pendingMerge}
	<BackupConflictDialog
		bind:dialog={conflictDialog}
		conflicts={pendingMerge.conflicts}
		possibleDuplicates={pendingMerge.possibleDuplicates}
		onDecide={handleDecide}
	/>
{/if}

<ConfirmDialog
	bind:dialog={profileDialog}
	titleId="overwrite-profile-dialog-title"
	title="Profil überschreiben?"
	onclose={() => {
		incomingProfile = null;
		void returnFocusToRestoreButton();
	}}
>
	<p class="mt-1 text-lg text-ink-muted">
		Die Sicherung enthält ein anderes Profil als dieses Gerät. Soll das lokale Profil durch das aus
		der Sicherung ersetzt werden?
	</p>
	{#snippet actions()}
		<button type="button" onclick={keepLocalProfile} class="flex-1 {buttonSecondary}">
			Behalten
		</button>
		<button type="button" onclick={overwriteProfile} class="flex-1 {buttonDestructive}">
			Überschreiben
		</button>
	{/snippet}
</ConfirmDialog>

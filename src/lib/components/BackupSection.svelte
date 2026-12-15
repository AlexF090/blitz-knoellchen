<script lang="ts">
	/**
	 * Abschnitt „Sicherung & Abgleich“: exportiert Historie und Profil als Datei und liest sie
	 * auf einem anderen Gerät wieder ein. Die Daten verlassen das Gerät nur über diese Datei.
	 */
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import { parseBackup, serializeBackup } from '#lib/backup/backupSchema.ts';
	import { isSameProfile } from '#lib/backup/isSameProfile.ts';
	import { mergeHistory } from '#lib/backup/mergeHistory.ts';
	import { buildBackupFileName, deliverBackup } from '#lib/backup/shareBackup.ts';
	import {
		addEntry,
		getProfile,
		listEntries,
		saveProfile,
		type UserProfile
	} from '#lib/history/db.ts';
	import { buttonPrimary, buttonSecondary } from '#lib/ui/buttonStyles.ts';

	interface Props {
		/** Wird nach einem Import mit neuen Einträgen aufgerufen, damit die Liste neu lädt. */
		onImported: () => void | Promise<void>;
	}

	let { onImported }: Props = $props();

	let statusMessage = $state('');
	let errorMessage = $state('');
	let busy = $state(false);
	let fileInput = $state<HTMLInputElement | undefined>(undefined);
	let profileDialog = $state<HTMLDialogElement | undefined>(undefined);
	let incomingProfile = $state<UserProfile | null>(null);
	let importSummary = '';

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
		} catch {
			errorMessage = 'Die Sicherung konnte nicht erstellt werden.';
		} finally {
			busy = false;
		}
	};

	const describeMerge = (added: number, alreadyPresent: number): string =>
		`${added} neue ${added === 1 ? 'Meldung' : 'Meldungen'} übernommen, ${alreadyPresent} bereits vorhanden.`;

	/** Liest die gewählte Datei; bei einem Fehler wird nichts geschrieben. */
	const importBackup = async (event: Event & { currentTarget: HTMLInputElement }) => {
		const input = event.currentTarget;
		const file = input.files?.[0];
		// Gleiche Datei erneut wählen können, z.B. nach einer Korrektur.
		input.value = '';
		if (!file) return;
		resetMessages();
		busy = true;
		try {
			const parsed = parseBackup(await file.text());
			if (!parsed.ok) {
				errorMessage = parsed.error;
				return;
			}
			const merge = mergeHistory(await listEntries(), parsed.history);
			for (const entry of merge.added) await addEntry(entry);
			importSummary = describeMerge(merge.added.length, merge.alreadyPresent);
			statusMessage = importSummary;
			if (merge.added.length > 0) await onImported();

			if (!parsed.profile) return;
			const localProfile = await getProfile();
			if (!localProfile) {
				await saveProfile(parsed.profile);
				statusMessage = `${importSummary} Profil übernommen.`;
			} else if (!isSameProfile(localProfile, parsed.profile)) {
				incomingProfile = parsed.profile;
				profileDialog?.showModal();
			}
		} catch {
			errorMessage = 'Die Sicherung konnte nicht gelesen werden.';
		} finally {
			busy = false;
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
		} catch {
			errorMessage = 'Das Profil konnte nicht gespeichert werden.';
		}
		closeProfileDialog();
	};
</script>

<section
	aria-labelledby="backup-heading"
	class="flex flex-col gap-3 rounded-card bg-surface p-3 shadow-card"
>
	<h2 id="backup-heading" class="text-lg font-semibold text-ink">Sicherung &amp; Abgleich</h2>
	<p class="text-base text-ink-muted">
		Sichere Historie und Profil als Datei, z. B. in iCloud Drive, und lies sie auf einem anderen
		Gerät wieder ein. Deine Daten verlassen das Gerät nur über diese Datei – es gibt keinen Server,
		der sie speichert. Die Datei enthält persönliche Daten und Fotos, bewahre sie sicher auf.
	</p>
	<div class="flex flex-col gap-2 sm:flex-row">
		<button
			type="button"
			onclick={exportBackup}
			disabled={busy}
			class="min-h-11 flex-1 {buttonPrimary}"
		>
			Sichern
		</button>
		<button
			type="button"
			onclick={() => fileInput?.click()}
			disabled={busy}
			class="min-h-11 flex-1 {buttonSecondary}"
		>
			Wiederherstellen
		</button>
	</div>
	<input
		bind:this={fileInput}
		type="file"
		accept="application/json,.json"
		aria-label="Sicherungsdatei auswählen"
		tabindex="-1"
		onchange={importBackup}
		class="sr-only"
	/>
	<p role="status" aria-live="polite" class="text-base text-ink empty:hidden">{statusMessage}</p>
	<p role="alert" class="text-base font-medium text-error-fg empty:hidden">{errorMessage}</p>
</section>

<ConfirmDialog
	bind:dialog={profileDialog}
	titleId="overwrite-profile-dialog-title"
	title="Profil überschreiben?"
	onclose={() => (incomingProfile = null)}
>
	<p class="mt-1 text-lg text-ink-muted">
		Die Sicherung enthält ein anderes Profil als dieses Gerät. Soll das lokale Profil durch das aus
		der Sicherung ersetzt werden?
	</p>
	{#snippet actions()}
		<button type="button" onclick={keepLocalProfile} class="flex-1 {buttonSecondary}">
			Behalten
		</button>
		<button type="button" onclick={overwriteProfile} class="flex-1 {buttonPrimary}">
			Überschreiben
		</button>
	{/snippet}
</ConfirmDialog>

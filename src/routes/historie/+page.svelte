<script lang="ts">
	/**
	 * Historie der bereits versendeten Anzeigen — alles aus der lokalen IndexedDB, mit Bildansicht
	 * für die Beweisfotos und Löschfunktion je Eintrag bzw. für die gesamte Liste.
	 */
	import { onDestroy, onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import BackupSection from '#lib/components/BackupSection.svelte';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import FineBreakdown from '#lib/components/FineBreakdown.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PhotoViewer, { type ViewerPhoto } from '#lib/components/PhotoViewer.svelte';
	import { KNOWN_INCIDENT_TYPES } from '#lib/config/cities.ts';
	import { findCityById } from '#lib/config/resolveCity.ts';
	import { estimateFees, sumFineEstimatesWithFees } from '#lib/fines/estimateFees.ts';
	import { clearEntries, deleteEntry, listEntries, type HistoryEntry } from '#lib/history/db.ts';
	import { estimateHistoryEntryFine } from '#lib/history/historyFine.ts';
	import {
		buttonDestructive,
		buttonDestructiveSecondary,
		buttonSecondary
	} from '#lib/ui/buttonStyles.ts';
	import { Trash2 } from '@lucide/svelte';

	let entries = $state<HistoryEntry[]>([]);
	let loaded = $state(false);
	let loadFailed = $state(false);
	let retrying = $state(false);
	/** Zählt die Fehlschläge, damit jeder neue Fehlschlag erneut angesagt wird. */
	let loadFailureCount = $state(0);
	let viewerTarget = $state<{ entryId: string; index: number } | null>(null);
	let viewerOrigin = $state<HTMLElement | null>(null);
	let entryToDelete = $state<HistoryEntry | null>(null);
	let entryDialog = $state<HTMLDialogElement | undefined>(undefined);
	let deleteAllDialog = $state<HTMLDialogElement | undefined>(undefined);

	// Object-URLs werden einmalig beim Laden erzeugt (die Liste ändert sich danach nicht mehr)
	// und müssen daher explizit freigegeben werden, statt reaktiv wie in PhotoViewer selbst.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const objectUrlsByEntry = new Map<string, string[]>();

	/** Gibt die Object-URLs eines Eintrags frei, sobald er aus der Liste verschwindet. */
	const revokeEntryUrls = (entryId: string) => {
		for (const url of objectUrlsByEntry.get(entryId) ?? []) URL.revokeObjectURL(url);
		objectUrlsByEntry.delete(entryId);
	};

	/** Zählt die Ladevorgänge; nur das Ergebnis des jüngsten wird übernommen. */
	let latestLoad = 0;

	/**
	 * Lädt die Historie und erzeugt die Object-URLs der Vorschaubilder neu. Laufen zwei Ladevorgänge
	 * gleichzeitig (erneuter Versuch und Import), gilt nur der jüngere.
	 */
	const loadEntries = async () => {
		latestLoad += 1;
		const loadNumber = latestLoad;
		let loadedEntries: HistoryEntry[];
		try {
			loadedEntries = await listEntries();
		} catch (error) {
			if (loadNumber === latestLoad) throw error;
			// Ein jüngerer Ladevorgang hat das Ergebnis schon ersetzt; dieser Fehler ändert nichts mehr.
			console.error('Überholter Ladevorgang der Historie gescheitert', error);
			return;
		}
		if (loadNumber !== latestLoad) return;
		// Erst nach erfolgreichem Laden freigeben, sonst zeigte die alte Liste bei einem Fehler
		// ungültige Vorschaubilder.
		for (const entryId of [...objectUrlsByEntry.keys()]) revokeEntryUrls(entryId);
		entries = loadedEntries;
		for (const entry of entries) {
			objectUrlsByEntry.set(
				entry.id,
				entry.thumbnails.map((blob) => URL.createObjectURL(blob))
			);
		}
		loaded = true;
		// Auch ein Import nach einem gescheiterten ersten Laden behebt den Fehlerzustand.
		loadFailed = false;
	};

	/**
	 * Erstes Laden der Historie. Scheitert es (z. B. IndexedDB im privaten Modus gesperrt), meldet
	 * die Seite das, statt beim Laden stehen zu bleiben; „Sicherung & Abgleich“ bleibt erreichbar.
	 */
	const loadInitialEntries = async () => {
		try {
			await loadEntries();
		} catch (error) {
			console.error('Historie konnte nicht geladen werden', error);
			loadFailed = true;
			loadFailureCount += 1;
		} finally {
			loaded = true;
		}
	};

	onMount(loadInitialEntries);

	let mainElement = $state<HTMLElement>();

	/**
	 * Lädt nach einem Fehler erneut. Fehlermeldung, Button und „Sicherung & Abgleich“ bleiben dabei
	 * stehen, der Button ist gesperrt. Klappt es, verschwindet der Button mit dem Fokus, der Fokus
	 * landet dann auf der Seite.
	 */
	const retryLoad = async () => {
		if (retrying) return;
		retrying = true;
		await loadInitialEntries();
		retrying = false;
		if (loadFailed) return;
		await tick();
		// Nur wenn der Fokus mit dem Button verloren ging; einen anderswo gesetzten Fokus nicht stehlen.
		if (document.activeElement === document.body || !document.activeElement) mainElement?.focus();
	};

	onDestroy(() => {
		for (const urls of objectUrlsByEntry.values()) {
			for (const url of urls) URL.revokeObjectURL(url);
		}
	});

	const fineEstimates = $derived(
		new Map(
			entries.map((entry) => [
				entry.id,
				estimateFees(estimateHistoryEntryFine(entry, KNOWN_INCIDENT_TYPES))
			])
		)
	);
	const fineTotal = $derived(sumFineEstimatesWithFees([...fineEstimates.values()]));
	const entriesWithoutEstimate = $derived(
		[...fineEstimates.values()].filter((estimate) => !estimate).length
	);

	/** Das aktuell in der Bildansicht angezeigte Foto samt beschreibendem Alternativtext. */
	const viewerPhoto = $derived.by((): ViewerPhoto | null => {
		const target = viewerTarget;
		if (!target) return null;
		const entry = entries.find((candidate) => candidate.id === target.entryId);
		const blob = entry?.thumbnails[target.index];
		if (!entry || !blob) return null;
		const position = `${target.index + 1} von ${entry.thumbnails.length}`;
		return {
			blob,
			alt: entry.licensePlate
				? `Beweisfoto ${position} zu Kennzeichen ${entry.licensePlate}`
				: `Beweisfoto ${position}`
		};
	});

	/** Öffnet die Rückfrage vor dem Löschen eines einzelnen Eintrags. */
	const openEntryDialog = (entry: HistoryEntry) => {
		entryToDelete = entry;
		entryDialog?.showModal();
	};

	/** Löscht den bestätigten Eintrag aus Datenbank und Liste. */
	const confirmDeleteEntry = async () => {
		const entry = entryToDelete;
		if (!entry) return;
		await deleteEntry(entry.id);
		entries = entries.filter((candidate) => candidate.id !== entry.id);
		revokeEntryUrls(entry.id);
		entryToDelete = null;
		entryDialog?.close();
	};

	/** Leert die gesamte Historie. */
	const confirmDeleteAll = async () => {
		await clearEntries();
		for (const entryId of [...objectUrlsByEntry.keys()]) revokeEntryUrls(entryId);
		entries = [];
		deleteAllDialog?.close();
	};
</script>

<svelte:head>
	<title>Historie – Blitz-Knöllchen</title>
</svelte:head>

<PageHeader linkHref={resolve('/')} linkLabel="Zurück" linkIcon="back" contentWidth="reading" />
<main
	bind:this={mainElement}
	id="main"
	tabindex="-1"
	class="reading-container flex min-h-screen flex-col gap-4 pt-4 pb-8 outline-none"
>
	<div class="flex items-center justify-between gap-2">
		<h1 class="pt-2 text-large-title font-bold text-ink">Historie</h1>
		{#if entries.length > 0}
			<button
				type="button"
				onclick={() => deleteAllDialog?.showModal()}
				class="{buttonDestructiveSecondary} text-base"
			>
				Alle löschen
			</button>
		{/if}
	</div>

	{#if !loaded}
		<p role="status" class="text-ink-muted">Historie wird geladen…</p>
	{:else if loadFailed}
		<div class="flex flex-col items-start gap-2">
			<!-- Neu eingefügt bei jedem Fehlschlag, damit Bildschirmleser auch einen erneuten ansagen. -->
			{#key loadFailureCount}
				<p role="alert" class="font-medium text-error-fg">
					Die Historie konnte nicht geladen werden.
				</p>
			{/key}
			<button
				type="button"
				onclick={retryLoad}
				aria-disabled={retrying}
				aria-describedby={retrying ? 'history-retry-status' : undefined}
				class="{buttonSecondary} aria-disabled:cursor-not-allowed aria-disabled:border-border aria-disabled:font-normal aria-disabled:text-ink-muted aria-disabled:hover:bg-transparent"
			>
				Erneut versuchen
			</button>
			<!-- Die Statusregion steht schon vor dem Text im DOM, damit er zuverlässig angesagt wird. -->
			<p id="history-retry-status" role="status" class="text-ink-muted empty:hidden">
				{retrying ? 'Historie wird geladen…' : ''}
			</p>
		</div>
	{:else if entries.length === 0}
		<p role="status" class="text-ink-muted">Noch keine Anzeigen versendet.</p>
	{/if}

	<ul class="flex flex-col gap-3">
		{#each entries as entry (entry.id)}
			{@const estimate = fineEstimates.get(entry.id)}
			<li class="group-inset p-4">
				<div class="flex items-start justify-between gap-2">
					<h2 class="text-lg font-medium text-ink">{entry.incidentTypeLabels.join(', ')}</h2>
					<button
						type="button"
						onclick={() => openEntryDialog(entry)}
						aria-label="Eintrag löschen"
						title="Löschen"
						class="flex size-11 shrink-0 items-center justify-center rounded-full text-error-fg hover:bg-pressed active:bg-pressed"
					>
						<Trash2 class="size-5" aria-hidden="true" />
					</button>
				</div>
				<p class="text-lg text-ink-muted">{entry.locationAddress}</p>
				{#if entry.incident}
					<p class="text-base text-ink-muted">
						Bußgeldstelle {findCityById(entry.incident.cityId)?.label ?? entry.incident.cityId}
					</p>
				{/if}
				{#if entry.licensePlate}
					<p class="text-base text-ink-muted">
						{entry.licensePlate} · {entry.make} · {entry.color}
					</p>
				{/if}
				{#if entry.impairmentLabels?.length}
					<p class="text-base text-ink-muted">
						Ausmaß der Behinderung: {entry.impairmentLabels.join(', ')}
					</p>
				{/if}
				{#if entry.endangeredPersonLabels?.length}
					<p class="text-base text-ink-muted">
						Gefährdete Personen: {entry.endangeredPersonLabels.join(', ')}
					</p>
				{/if}
				{#if entry.endangeredPersonsNote?.trim()}
					<p class="text-base whitespace-pre-line text-ink-muted">
						Weitere Angaben zu gefährdeten Personen: {entry.endangeredPersonsNote.trim()}
					</p>
				{/if}
				{#if estimate}
					<FineBreakdown {estimate} class="mt-1">
						{#snippet disclaimer()}
							<span class="text-base text-ink-muted">(ohne Gewähr)</span>
						{/snippet}
					</FineBreakdown>
				{/if}
				<p class="text-base text-ink-muted">{new Date(entry.timestamp).toLocaleString('de-DE')}</p>

				{#if entry.thumbnails.length > 0}
					<div class="mt-2 grid grid-cols-4 gap-2">
						{#each objectUrlsByEntry.get(entry.id) ?? [] as url, index (url)}
							<button
								type="button"
								onclick={(event) => {
									viewerOrigin = event.currentTarget;
									viewerTarget = { entryId: entry.id, index };
								}}
								aria-label="Beweisfoto {index + 1} von {entry.thumbnails.length} vergrößern"
								class="block aspect-square overflow-hidden rounded-control border border-border"
							>
								<img
									src={url}
									alt=""
									width="96"
									height="96"
									loading="lazy"
									class="size-full object-cover"
								/>
							</button>
						{/each}
					</div>
				{/if}
			</li>
		{/each}
	</ul>

	{#if entries.length > 0}
		<section aria-labelledby="fine-total-heading" class="group-inset p-4">
			<h2 id="fine-total-heading" class="text-lg font-semibold text-ink">Summe aller Meldungen</h2>
			<p class="text-lg text-ink">
				{entries.length}
				{entries.length === 1 ? 'Meldung' : 'Meldungen'}, geschätzt:
			</p>
			<FineBreakdown estimate={fineTotal} fineLabel="Bußgelder" />
			{#if entriesWithoutEstimate > 0}
				<p class="text-base text-ink-muted">
					Davon {entriesWithoutEstimate} ohne Schätzung (ältere Einträge).
				</p>
			{/if}
			<p class="text-base text-ink-muted">
				Unverbindliche Schätzung ohne Gewähr, <a
					href="{resolve('/faq')}#bussgeld"
					class="underline"
				>
					wie die Beträge entstehen
				</a>.
			</p>
		</section>
	{/if}

	<!-- Erst nach dem Laden: Ob der Abschnitt zugeklappt startet, hängt von den Einträgen ab. -->
	{#if loaded}
		<BackupSection onImported={loadEntries} collapsible={entries.length > 0} />
	{/if}
</main>

<PhotoViewer photo={viewerPhoto} origin={viewerOrigin} onClose={() => (viewerTarget = null)} />

<ConfirmDialog
	bind:dialog={entryDialog}
	titleId="delete-entry-dialog-title"
	title="Eintrag löschen?"
>
	<p class="mt-1 text-lg text-ink-muted">
		{#if entryToDelete}
			{entryToDelete.licensePlate ?? entryToDelete.locationAddress} ·
			{new Date(entryToDelete.timestamp).toLocaleString('de-DE')} wird unwiderruflich gelöscht.
		{/if}
	</p>
	{#snippet actions()}
		<button
			type="button"
			onclick={() => {
				entryDialog?.close();
				entryToDelete = null;
			}}
			class="flex-1 {buttonSecondary}"
		>
			Abbrechen
		</button>
		<button type="button" onclick={confirmDeleteEntry} class="flex-1 {buttonDestructive}">
			Löschen
		</button>
	{/snippet}
</ConfirmDialog>

<ConfirmDialog
	bind:dialog={deleteAllDialog}
	titleId="delete-all-dialog-title"
	title="Alle Einträge löschen?"
>
	<p class="mt-1 text-lg text-ink-muted">
		Alle {entries.length} Einträge werden unwiderruflich aus der Historie gelöscht.
	</p>
	{#snippet actions()}
		<button type="button" onclick={() => deleteAllDialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirmDeleteAll} class="flex-1 {buttonDestructive}">
			Alle löschen
		</button>
	{/snippet}
</ConfirmDialog>

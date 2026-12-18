<script lang="ts">
	/**
	 * Der gemeinsame Foto-Pool der Anzeige: Auswahl neuer Dateien, Vorschau-Grid und Bildansicht.
	 * Die Zuordnung einzelner Fotos zu Fahrzeugen passiert nicht hier, sondern in VehicleBlock.
	 */
	import { blobSrc } from '#lib/photo/blobSrc.ts';
	import { pickImageFiles } from '#lib/photo/pickImageFiles.ts';
	import type { PhotoQueueProgress } from '#lib/photo/processPhotoQueue.ts';
	import type { PhotoEntry } from '#lib/validation/formSchema.ts';
	import { buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import { onPhotoBadge } from '#lib/ui/onPhotoStyles.ts';
	import RequiredMark from './RequiredMark.svelte';
	import FieldError from './FieldError.svelte';
	import PhotoViewer from './PhotoViewer.svelte';
	import { ImagePlus, X } from '@lucide/svelte';

	interface Props {
		photos: PhotoEntry[];
		/** Wie oft ein Foto Fahrzeugen zugeordnet ist — bei 0 „nicht zugeordnet“, ab 2 ein Zähler. */
		usageCounts?: Record<string, number>;
		/** Validierungsfehler des Pools (z.B. „mindestens ein Foto nötig“). */
		error?: string | null;
		/** Fehler beim Verarbeiten einzelner Dateien, z.B. gescheiterte HEIC-Konvertierung. */
		processingError?: string | null;
		/** Fortschritt der laufenden Verarbeitung; `null`, wenn gerade nichts verarbeitet wird. */
		progress?: PhotoQueueProgress | null;
		maxPhotosPerVehicle: number;
		/** Meldet alle auf einmal ausgewählten Dateien. */
		onAddFiles: (files: File[]) => void | Promise<void>;
		onRemove: (photoId: string) => void;
	}

	let {
		photos,
		usageCounts = {},
		error = null,
		processingError = null,
		progress = null,
		maxPhotosPerVehicle,
		onAddFiles,
		onRemove
	}: Props = $props();

	let fileInput: HTMLInputElement | undefined;
	let viewerPhoto: PhotoEntry | null = $state(null);
	let viewerOrigin: HTMLElement | null = $state(null);

	const progressText = $derived(
		progress ? `Foto ${progress.current} von ${progress.total} wird verarbeitet …` : ''
	);

	const photoCountLabel = (count: number) => (count === 1 ? '1 Foto' : `${count} Fotos`);

	const unassignedCount = $derived(photos.filter((photo) => !usageCounts[photo.id]).length);
	// Nur das erste Foto wird automatisch zugeordnet; ohne Hinweis gingen die übrigen beim Absenden
	// unbemerkt nicht mit.
	const unassignedHint = $derived(
		unassignedCount === 1
			? '1 Foto ist keinem Fahrzeug zugeordnet und wird nicht mitgesendet. Wähle es bei einem Fahrzeug aus oder lege mit „+ Weiteres Fahrzeug hinzufügen“ ein neues an.'
			: `${unassignedCount} Fotos sind keinem Fahrzeug zugeordnet und werden nicht mitgesendet. Wähle sie bei einem Fahrzeug aus oder lege mit „+ Weiteres Fahrzeug hinzufügen“ ein neues an.`
	);

	/**
	 * Ansage für Bildschirmleser: nur Start und Ende der Verarbeitung, nicht jedes einzelne Foto.
	 * Die Live-Region bleibt dauerhaft eingehängt, weil Änderungen an einer neu eingefügten Region
	 * nicht zuverlässig vorgelesen werden.
	 */
	let announcement = $state('');
	let announcedTotal = 0;

	$effect(() => {
		if (progress) {
			if (announcedTotal > 0) return;
			announcedTotal = progress.total;
			announcement = `${photoCountLabel(progress.total)} ${progress.total === 1 ? 'wird' : 'werden'} verarbeitet …`;
			return;
		}
		if (announcedTotal === 0) return;
		const total = announcedTotal;
		announcedTotal = 0;
		// Bei Fehlern spricht die Fehlermeldung (role="alert"); eine Erfolgsmeldung daneben wäre
		// widersprüchlich und doppelt.
		if (processingError) {
			announcement = '';
			return;
		}
		const processed = `${photoCountLabel(total)} verarbeitet`;
		// Nur das erste Foto wird automatisch zugeordnet; wer den Pool nicht sieht, erfährt so, dass
		// die übrigen ohne Zuordnung nicht mitgehen.
		announcement = unassignedCount > 0 ? `${processed}. ${unassignedHint}` : processed;
	});

	/** Die drei Schritte unter der leeren Ablagefläche. */
	const EMPTY_STEPS = [
		'Ort und Zeit kommen aus dem Foto',
		'Kennzeichen per Klick lesen',
		'je Fahrzeug eine Anzeige'
	];

	/** Zieht gerade jemand Dateien über den Pool? Steuert nur die Hervorhebung. */
	let isDraggingFiles = $state(false);
	const isDropBlocked = $derived(progress !== null);
	const isEmpty = $derived(photos.length === 0);

	const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

	// dragenter und dragleave feuern auch beim Wechsel zwischen Kindelementen. Der Zähler gleicht
	// sie aus, ohne sich auf relatedTarget zu verlassen, das Safari beim Ziehen nicht zuverlässig
	// setzt; erst bei 0 hat der Zeiger den Abschnitt verlassen.
	let dragDepth = 0;

	const onDragEnter = (event: DragEvent) => {
		if (!hasFiles(event)) return;
		dragDepth += 1;
		isDraggingFiles = !isDropBlocked;
	};

	const onDragOver = (event: DragEvent) => {
		if (!hasFiles(event)) return;
		// preventDefault erlaubt das Ablegen; ohne öffnet der Browser die Datei selbst.
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = isDropBlocked ? 'none' : 'copy';
		// Läuft fortlaufend, folgt also auch einer Verarbeitung, die während des Ziehens endet.
		isDraggingFiles = !isDropBlocked;
	};

	const onDragLeave = (event: DragEvent) => {
		if (!hasFiles(event)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) isDraggingFiles = false;
	};

	let sectionElement = $state<HTMLElement>();

	// Bleibt der Zähler hängen, etwa weil das Element unter dem Zeiger beim Ziehen ersetzt wurde
	// und kein dragleave mehr kam, löst er sich, sobald der Zeiger woanders über der Seite ist.
	const onWindowDragOver = (event: DragEvent) => {
		if (event.target instanceof Node && sectionElement?.contains(event.target)) return;
		dragDepth = 0;
		isDraggingFiles = false;
	};

	/** Waren unter den zuletzt abgelegten Dateien welche, die keine Fotos sind? */
	let hasRejectedDrop = $state(false);
	/** Zählt solche Ablagen; ein neuer Wert fügt den Hinweis neu ein, damit er erneut vorgelesen wird. */
	let rejectedDropCount = $state(0);

	/**
	 * Übernimmt abgelegte Fotos wie eine Auswahl im Dateidialog. Andere Dateien fallen weg; ein
	 * Hinweis nennt das, bis wieder etwas hinzukommt.
	 */
	const onDrop = async (event: DragEvent) => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		dragDepth = 0;
		isDraggingFiles = false;
		if (isDropBlocked) return;
		const dropped = event.dataTransfer?.files ?? [];
		const files = pickImageFiles(dropped);
		hasRejectedDrop = files.length < dropped.length;
		if (hasRejectedDrop) rejectedDropCount += 1;
		if (files.length === 0) return;
		await onAddFiles(files);
	};

	/** Gibt alle ausgewählten Dateien gesammelt weiter. */
	const onFileSelected = async (event: Event & { currentTarget: HTMLInputElement }) => {
		const input = event.currentTarget;
		const files = Array.from(input.files ?? []);
		// Leeren, damit dieselbe Datei direkt danach erneut ausgewählt werden kann.
		input.value = '';
		if (files.length === 0) return;
		hasRejectedDrop = false;
		await onAddFiles(files);
	};
</script>

<!-- Der ganze Abschnitt nimmt abgelegte Fotos an; der Dateidialog bleibt der gleichwertige Weg
     ohne Ziehen. -->
<svelte:window ondragover={onWindowDragOver} />

<section
	bind:this={sectionElement}
	aria-labelledby="photo-pool-heading"
	ondragenter={onDragEnter}
	ondragover={onDragOver}
	ondragleave={onDragLeave}
	ondrop={onDrop}
>
	<h2 id="photo-pool-heading" tabindex="-1" class="section-header">
		Beweisfotos <RequiredMark />
	</h2>
	<!-- Ein Fehler rahmt die Gruppe zusätzlich zur Meldung, damit er auch beim Überfliegen auffällt. -->
	<div
		class="group-inset p-4"
		class:ring-2={error || isDraggingFiles}
		class:ring-error-fg={error && !isDraggingFiles}
		class:ring-primary-600={isDraggingFiles}
	>
		<p class="text-base text-ink-muted">
			Wähle alle Fotos auf einmal aus — mindestens ein Foto ist erforderlich. Pro Fahrzeug sind
			maximal
			{maxPhotosPerVehicle} Fotos möglich.
		</p>

		<div
			class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] {isEmpty
				? 'lg:grid-cols-1'
				: 'lg:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]'}"
		>
			{#each photos as photo (photo.id)}
				<div class="relative aspect-square">
					<button
						type="button"
						onclick={(event) => {
							viewerOrigin = event.currentTarget;
							viewerPhoto = photo;
						}}
						aria-label="Foto {photo.fileName} vergrößern{usageCounts[photo.id]
							? ''
							: ', nicht zugeordnet'}"
						class="group block size-full overflow-hidden rounded-control border border-border bg-surface-sunken"
					>
						<img {@attach blobSrc(photo.blob)} alt="" class="size-full object-cover" />
						<span
							class="absolute inset-0 flex items-center justify-center bg-ink/0 opacity-0 transition-opacity group-hover:bg-ink/20 group-hover:opacity-100 pointer-coarse:bg-ink/20 pointer-coarse:opacity-100"
						>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								class="size-6 text-on-photo"
								aria-hidden="true"
							>
								<path
									d="M1.5 12s4-7 10.5-7 10.5 7 10.5 7-4 7-10.5 7-10.5-7-10.5-7Z"
									stroke-linecap="round"
									stroke-linejoin="round"
								/>
								<circle cx="12" cy="12" r="3" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</span>
					</button>
					{#if !usageCounts[photo.id]}
						<span
							aria-hidden="true"
							class="absolute bottom-1 left-1 max-w-[calc(100%-0.5rem)] rounded-md bg-surface px-1.5 py-0.5 text-sm leading-tight font-medium text-ink ring-1 ring-border"
						>
							nicht zugeordnet
						</span>
					{:else if usageCounts[photo.id] > 1}
						<span
							aria-label="Verwendet bei {usageCounts[photo.id]} Fahrzeugen"
							class="absolute top-1 left-1 rounded-full bg-primary-button px-1.5 py-0.5 text-xs text-on-primary"
						>
							<span aria-hidden="true">{usageCounts[photo.id]}×</span>
						</span>
					{/if}
					<button
						type="button"
						onclick={() => onRemove(photo.id)}
						aria-label="Foto {photo.fileName} entfernen"
						class="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5 focus-visible:outline-offset-[-3px]"
					>
						<span
							aria-hidden="true"
							class="flex size-7 items-center justify-center rounded-full {onPhotoBadge}"
						>
							<X class="size-4" strokeWidth={2.5} />
						</span>
					</button>
				</div>
			{/each}

			{#if progress}
				<div
					class="relative flex aspect-square items-center justify-center overflow-hidden rounded-control border-control border-border bg-surface-sunken"
					aria-hidden="true"
				>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						class="size-6 animate-spin text-ink-muted motion-reduce:animate-none"
						aria-hidden="true"
					>
						<circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" opacity="0.25" />
						<path
							d="M22 12a10 10 0 0 0-10-10"
							stroke="currentColor"
							stroke-width="3"
							stroke-linecap="round"
						/>
					</svg>
				</div>
			{/if}

			<!-- Bleibt auch während der Verarbeitung eingehängt, damit der Fokus nicht verloren geht; das
			sr-only-Eingabefeld liegt im Label, damit dessen Fokusring sichtbar wird. -->
			<label
				for="photo-pool-input"
				class="relative flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-control border-2 border-dashed border-border text-base font-medium text-primary-600 hover:bg-pressed active:bg-pressed has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary-600 {isEmpty
					? 'lg:aspect-auto lg:min-h-72 lg:gap-3 lg:rounded-group lg:p-8'
					: ''}"
			>
				<!-- Ohne Fotos wird die Kachel ab lg zur großen Ablagefläche; display:none blendet die
				     jeweils andere Beschriftung auch aus dem zugänglichen Namen aus. -->
				<span class="contents {isEmpty ? 'lg:hidden' : ''}">
					<span class="text-2xl leading-none" aria-hidden="true">+</span>
					Foto
				</span>
				{#if isEmpty}
					<span class="hidden flex-col items-center gap-3 lg:flex">
						<span
							class="flex size-16 items-center justify-center rounded-group bg-primary-50"
							aria-hidden="true"
						>
							<ImagePlus class="size-8" />
						</span>
						<span class="text-2xl font-semibold text-ink">Fotos hierher ziehen</span>
						<span class="text-lg font-normal text-ink-muted">oder</span>
						<span class="inline-flex {buttonSecondary}">Fotos auswählen</span>
					</span>
				{/if}
				<input
					bind:this={fileInput}
					id="photo-pool-input"
					type="file"
					accept="image/*"
					multiple
					disabled={progress !== null}
					onchange={onFileSelected}
					class="sr-only"
				/>
			</label>
		</div>
		{#if isEmpty}
			<ol class="mt-4 hidden justify-center gap-8 text-base text-ink-muted xl:flex">
				{#each EMPTY_STEPS as step, index (step)}
					<li class="flex items-center gap-2">
						<span
							class="flex size-6 items-center justify-center rounded-pill bg-surface-sunken text-sm font-semibold text-ink"
							aria-hidden="true"
						>
							{index + 1}
						</span>
						{step}
					</li>
				{/each}
			</ol>
		{/if}
		{#if unassignedCount > 0}
			<p class="mt-3 text-base text-ink-muted">{unassignedHint}</p>
		{/if}

		<p role="status" class="sr-only">{announcement}</p>
		{#if progress}
			<p aria-hidden="true" class="mt-2 text-base text-ink-muted">{progressText}</p>
		{/if}
		{#if processingError}<p role="alert" class="mt-2 text-base font-medium text-error-fg">
				{processingError}
			</p>{/if}
		{#if hasRejectedDrop}
			{#key rejectedDropCount}
				<p role="alert" class="mt-2 text-base font-medium text-error-fg">
					Nur Fotos lassen sich hinzufügen.
				</p>
			{/key}
		{/if}
		{#if error}<FieldError message={error} class="mt-2 text-base font-medium text-error-fg" />{/if}
	</div>
</section>

<PhotoViewer photo={viewerPhoto} origin={viewerOrigin} onClose={() => (viewerPhoto = null)} />

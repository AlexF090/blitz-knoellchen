<script lang="ts">
	/**
	 * Untere Leiste der Foto-Vorschau eines Fahrzeugs: das Kennzeichenfeld und „Aus Foto lesen“.
	 * Ein Klick liest den Teil des Fotos, der in der Vorschau gerade sichtbar ist (also die
	 * aktuelle Zoom- und Pan-Ansicht). Die Texterkennung läuft lokal im Browser. Ihr Ergebnis
	 * steht direkt im Kennzeichenfeld, das an das Fahrzeug gebunden ist; dort lässt es sich
	 * prüfen und korrigieren.
	 */
	import { createPlateRecognizer } from '#lib/ocr/plateRecognizer.ts';
	import type { CreatePlateRecognizer, PlateRecognizer } from '#lib/ocr/plateRecognizer.ts';
	import { readPlateFromPhoto } from '#lib/ocr/readPlateFromPhoto.ts';
	import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
	import { buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import { ScanText } from '@lucide/svelte';
	import { onDestroy, tick } from 'svelte';
	import LicensePlateInput from './LicensePlateInput.svelte';

	interface Props {
		/** Das Foto, aus dem gelesen wird. */
		photo: Blob;
		/** Eindeutige Id des Felds, abweichend vom Formularfeld. */
		fieldId: string;
		licensePlate: string;
		licensePlateCountry: string;
		/** Fehlermeldung des Formulars zum Kennzeichen. */
		error?: string;
		/** Liefert den sichtbaren Teil des Fotos; ohne Angabe gilt das ganze Foto. */
		getVisibleRegion?: () => VisibleRegion | null;
		/** Ersetzbar für Tests; der Standard lädt tesseract.js erst bei der ersten Erkennung. */
		createRecognizer?: CreatePlateRecognizer;
	}

	let {
		photo,
		fieldId,
		licensePlate = $bindable(),
		licensePlateCountry,
		error,
		getVisibleRegion,
		createRecognizer = createPlateRecognizer
	}: Props = $props();

	type Phase = 'idle' | 'loading' | 'reading' | 'recognized' | 'nothing-found' | 'failed';

	const WHOLE_PHOTO: VisibleRegion = {
		rectangle: { x: 0, y: 0, width: 1, height: 1 },
		coverage: 1
	};

	let phase = $state<Phase>('idle');
	let plateInput = $state<HTMLInputElement>();
	let recognizer: PlateRecognizer | undefined;
	let isDestroyed = false;

	const isBusy = $derived(phase === 'loading' || phase === 'reading');

	const STATUS_TEXTS: Record<Phase, string> = {
		idle: '',
		loading: 'Texterkennung wird geladen … (beim ersten Mal einige MB)',
		reading: 'Kennzeichen wird gelesen …',
		recognized: 'Kennzeichen erkannt, bitte prüfen',
		'nothing-found': 'Kein Kennzeichen erkannt – näher heranzoomen und erneut versuchen',
		failed:
			'Die Texterkennung hat nicht funktioniert. Prüfe die Internetverbindung und versuche es noch einmal oder trage das Kennzeichen von Hand ein.'
	};

	onDestroy(() => {
		isDestroyed = true;
		void recognizer?.terminate().catch(() => {});
	});

	const readPlate = async () => {
		// Der Ausschnitt gilt für den Moment des Klicks, nicht für das Ende des Ladens.
		const region = getVisibleRegion?.() ?? WHOLE_PHOTO;
		phase = 'loading';
		try {
			recognizer ??= await createRecognizer();
			if (isDestroyed) {
				void recognizer.terminate().catch(() => {});
				return;
			}
			phase = 'reading';
			const plate = await readPlateFromPhoto(recognizer, photo, region);
			if (isDestroyed) return;
			if (plate === null) {
				phase = 'nothing-found';
				return;
			}
			licensePlate = plate;
			phase = 'recognized';
			// Fokus mit markiertem Text, damit eine Korrektur sofort möglich ist.
			await tick();
			plateInput?.focus();
			plateInput?.select();
		} catch {
			if (isDestroyed) return;
			// Ein halb gestarteter Worker wird beim nächsten Versuch neu angelegt.
			void recognizer?.terminate().catch(() => {});
			recognizer = undefined;
			phase = 'failed';
		}
	};
</script>

<div class="flex items-end gap-2">
	<div class="min-w-0 flex-1">
		<LicensePlateInput
			id={fieldId}
			bind:value={licensePlate}
			country={licensePlateCountry}
			{error}
			bind:input={plateInput}
		/>
	</div>
	<button
		type="button"
		onclick={readPlate}
		disabled={isBusy}
		aria-busy={isBusy}
		class="{buttonSecondary} inline-flex min-h-11 shrink-0 items-center gap-2 disabled:opacity-50"
	>
		<ScanText class="size-5" aria-hidden="true" />
		{isBusy ? 'Liest …' : 'Aus Foto lesen'}
	</button>
</div>

<p
	role="status"
	aria-live="polite"
	class="min-h-6 text-base text-ink {phase === 'idle' ? '' : 'mt-2'}"
>
	{STATUS_TEXTS[phase]}
</p>

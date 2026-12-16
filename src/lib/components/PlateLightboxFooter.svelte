<script lang="ts">
	/**
	 * Untere Leiste der Foto-Vorschau eines Fahrzeugs: das Kennzeichenfeld und, bei deutschen
	 * Kennzeichen, „Aus Foto lesen“.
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
	import { isGermanLicensePlateCountry } from '#lib/validation/formSchema.ts';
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
		/** Ergebnis der Live-Validierung des Kennzeichens; leer = erfüllt die Regeln. */
		liveError?: string;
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
		liveError,
		getVisibleRegion,
		createRecognizer = createPlateRecognizer
	}: Props = $props();

	type Phase =
		'idle' | 'loading' | 'reading' | 'recognized' | 'nothing-found' | 'offline' | 'failed';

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
		offline: 'Die Texterkennung braucht eine Internetverbindung.',
		failed:
			'Die Texterkennung hat nicht funktioniert. Prüfe die Internetverbindung und versuche es noch einmal oder trage das Kennzeichen von Hand ein.'
	};

	onDestroy(() => {
		isDestroyed = true;
		void recognizer?.terminate().catch(() => {});
	});

	const readPlate = async () => {
		// Statt `disabled` sperrt `aria-disabled` den Button: Der Fokus bleibt beim Laden und nach
		// einem Fehlschlag auf ihm, statt auf den Seitenanfang zu fallen.
		if (isBusy) return;
		// Die Erkennung lädt beim ersten Mal einige MB nach; ein bereits gestarteter Worker liest
		// auch offline.
		if (!recognizer && navigator.onLine === false) {
			phase = 'offline';
			return;
		}
		// Der Ausschnitt gilt für den Moment des Klicks, nicht für das Ende des Ladens. Ohne Ansicht
		// gilt das ganze Foto.
		const region = getVisibleRegion?.() ?? null;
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
		} catch (error) {
			console.error('Kennzeichen konnte nicht aus dem Foto gelesen werden', error);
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
			{liveError}
			liveValidation
			bind:input={plateInput}
		/>
	</div>
	<!-- Die Texterkennung kennt nur das deutsche Kennzeichenschema. -->
	{#if isGermanLicensePlateCountry(licensePlateCountry)}
		<button
			type="button"
			onclick={readPlate}
			aria-disabled={isBusy}
			aria-busy={isBusy}
			class="{buttonSecondary} inline-flex shrink-0 gap-2 aria-disabled:opacity-50"
		>
			<ScanText class="size-5" aria-hidden="true" />
			{isBusy ? 'Liest …' : 'Aus Foto lesen'}
		</button>
	{/if}
</div>

<p
	role="status"
	aria-live="polite"
	class="min-h-6 text-base text-ink {phase === 'idle' ? '' : 'mt-2'}"
>
	{STATUS_TEXTS[phase]}
</p>

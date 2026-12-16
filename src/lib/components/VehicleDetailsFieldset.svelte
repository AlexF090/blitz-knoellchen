<script lang="ts">
	/**
	 * Die Fahrzeugangaben einer Fahrzeug-Karte: Kennzeichen, Fahrzeugart, Marke und Farbe.
	 */
	import { VEHICLE_TYPES } from '#lib/config/vehicleTypes.ts';
	import { inputCompact, inputStatus, selectBase } from '#lib/ui/inputStyles.ts';
	import { ChevronDown, ScanText } from '@lucide/svelte';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import type { VehicleEntry, VehicleErrors } from '#lib/validation/formSchema.ts';
	import {
		isGermanLicensePlateCountry,
		normalizeLicensePlate,
		validateVehicleFields
	} from '#lib/validation/formSchema.ts';
	import { readSubmitAttempt } from '#lib/validation/submitAttempt.ts';
	import { buildVehicleDetailsSummaryRows } from '#lib/report/vehicleSummary.ts';
	import { formatPreviousReportLine, type PreviousReport } from '#lib/history/previousReport.ts';
	import Checkbox from './Checkbox.svelte';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import FieldStatusIcon from './FieldStatusIcon.svelte';
	import FormField from './FormField.svelte';
	import LicensePlateInput from './LicensePlateInput.svelte';
	import MakeCombobox from './MakeCombobox.svelte';
	import SummaryList from './SummaryList.svelte';

	interface Props {
		vehicle: VehicleEntry;
		errors?: VehicleErrors;
		/** Öffnet die Foto-Vorschau zum Lesen des Kennzeichens; ohne Fotos nicht gesetzt. */
		onReadPlateFromPhoto?: () => void;
		/** Frühere Meldungen zum Fahrzeug, älteste zuerst; leer = kein Hinweis. */
		previousReports?: PreviousReport[];
	}

	let {
		vehicle = $bindable(),
		errors,
		onReadPlateFromPhoto,
		previousReports = []
	}: Props = $props();

	/** So viele der neuesten Meldungen stehen sichtbar; ältere sind eingeklappt. */
	const VISIBLE_PREVIOUS_REPORTS = 5;
	const olderReports = $derived(previousReports.slice(0, -VISIBLE_PREVIOUS_REPORTS));
	const recentReports = $derived(previousReports.slice(-VISIBLE_PREVIOUS_REPORTS));

	const summaryRows = $derived([
		...buildVehicleDetailsSummaryRows(vehicle),
		...(previousReports.length > 0
			? [
					{
						label: 'Frühere Meldungen',
						value: `${previousReports.length} (${vehicle.mentionPreviousReports ? 'werden erwähnt' : 'nicht erwähnt'})`
					}
				]
			: [])
	]);

	// Die Regeln stehen nur in `validateVehicleFields`; die Felder lesen daraus ihren Live-Zustand.
	const liveErrors = $derived(validateVehicleFields(vehicle));

	const VEHICLE_DETAIL_ERROR_FIELDS = [
		'licensePlateCountry',
		'licensePlate',
		'vehicleType',
		'make',
		'color'
	] as const;

	// Nach dem Versuch zeigen alle Felder ihren Live-Fehler; ein zugeklappter Abschnitt öffnet sich
	// auch dann, wenn der Fehler erst nach dem Versuch entsteht (z. B. durch ein gelesenes Kennzeichen).
	const submitAttempt = readSubmitAttempt();
	const hasShownLiveError = $derived(
		Boolean(submitAttempt?.attempted) &&
			VEHICLE_DETAIL_ERROR_FIELDS.some((field) => liveErrors[field])
	);

	/** Erlaubt im Länderkennzeichen nur Buchstaben und schreibt sie live groß. */
	const onLicensePlateCountryInput = (event: Event & { currentTarget: HTMLInputElement }) => {
		const lettersOnly = event.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, '');
		event.currentTarget.value = lettersOnly;
		vehicle.licensePlateCountry = lettersOnly;
	};

	// Die Texterkennung kennt nur das deutsche Kennzeichenschema.
	const canReadPlateFromPhoto = $derived(isGermanLicensePlateCountry(vehicle.licensePlateCountry));

	/**
	 * Normalisiert das Kennzeichen für das aktuell eingetragene Land ("K AB 1234" → "K-AB1234" bei
	 * „D“, sonst nur getrimmt und großgeschrieben). Läuft beim Verlassen des Länderfeldes, weil
	 * ein anderes Land die Normalisierung ändert. Dieselbe Normalisierung läuft beim Absenden noch
	 * einmal; hier dient sie nur dem sichtbaren Feedback.
	 */
	const normalizeLicensePlateForCountry = () => {
		vehicle.licensePlate = normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry);
	};
</script>

<CollapsibleFieldset
	legend="Fahrzeug"
	required
	hasError={VEHICLE_DETAIL_ERROR_FIELDS.some((field) => errors?.[field]) || hasShownLiveError}
>
	<!-- Mobile: Land und Kennzeichen (mit Icon-Button „aus Foto lesen“) nebeneinander, Fahrzeugart
	     darunter; ab sm alles in einer Zeile. Land und Kennzeichen sind nur so breit wie ihr längster
	     gültiger Inhalt. -->
	<div
		class="mt-2 grid grid-cols-[4rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4rem_minmax(0,14rem)_minmax(0,1fr)]"
	>
		<FormField
			id="licensePlateCountry-{vehicle.id}"
			label="Land"
			error={errors?.licensePlateCountry}
			liveError={liveErrors.licensePlateCountry}
			liveValidation
			value={vehicle.licensePlateCountry}
		>
			<!-- Das Land bleibt auch gültig neutral: Der Standard „D“ bestätigt keine Eingabe, und das
			     Feld ist zu schmal für einen Haken. Der Haken am Kennzeichen bestätigt die Kombination. -->
			{#snippet control(context)}
				<input
					id="licensePlateCountry-{vehicle.id}"
					name="licensePlateCountry-{vehicle.id}"
					value={vehicle.licensePlateCountry}
					oninput={onLicensePlateCountryInput}
					onfocus={context.onfocus}
					onblur={() => {
						normalizeLicensePlateForCountry();
						context.onblur();
					}}
					maxlength="3"
					autocapitalize="characters"
					autocomplete="off"
					spellcheck="false"
					{...ariaFieldProps(`licensePlateCountry-${vehicle.id}`, context.shownError)}
					class="{inputCompact} {context.status === 'error'
						? inputStatus.error
						: inputStatus.neutral}"
				/>
			{/snippet}
		</FormField>
		<LicensePlateInput
			id="licensePlate-{vehicle.id}"
			bind:value={vehicle.licensePlate}
			country={vehicle.licensePlateCountry}
			error={errors?.licensePlate}
			liveError={liveErrors.licensePlate}
			liveValidation
		>
			{#snippet trailing()}
				{#if onReadPlateFromPhoto && canReadPlateFromPhoto}
					<button
						type="button"
						onclick={onReadPlateFromPhoto}
						aria-label="Aus Foto lesen"
						title="Kennzeichen aus Foto lesen"
						class="flex size-12 shrink-0 items-center justify-center rounded-control border-control border-border bg-surface text-primary-600 hover:bg-pressed active:bg-pressed"
					>
						<ScanText class="size-5" aria-hidden="true" />
					</button>
				{/if}
			{/snippet}
		</LicensePlateInput>
		<FormField
			id="vehicleType-{vehicle.id}"
			label="Fahrzeugart"
			required
			error={errors?.vehicleType}
			liveError={liveErrors.vehicleType}
			liveValidation
			value={vehicle.vehicleType}
			wrapperClass="col-span-2 min-w-0 sm:col-span-1"
		>
			{#snippet control(context)}
				<!-- Eigener Pfeil statt des nativen: Er liegt auf jeder Plattform an derselben Stelle, und der
				     Haken sitzt deterministisch links davon. -->
				<div class="relative">
					<select
						id="vehicleType-{vehicle.id}"
						name="vehicleType-{vehicle.id}"
						bind:value={vehicle.vehicleType}
						required
						aria-required="true"
						{...ariaFieldProps(`vehicleType-${vehicle.id}`, context.shownError)}
						onfocus={context.onfocus}
						onblur={context.onblur}
						onchange={context.commit}
						class="{selectBase} {inputStatus[context.status]}"
					>
						<option value="" disabled>Bitte wählen</option>
						{#each VEHICLE_TYPES as type (type)}<option value={type}>{type}</option>{/each}
					</select>
					<FieldStatusIcon visible={context.status === 'valid'} position="beforeChevron" />
					<span
						class="pointer-events-none absolute top-1 right-3 bottom-0 flex items-center text-ink-muted"
					>
						<ChevronDown class="size-5" aria-hidden="true" />
					</span>
				</div>
			{/snippet}
		</FormField>
	</div>

	<!-- Immer vorhanden, damit Screenreader den später erscheinenden Hinweis ansagen. -->
	<div aria-live="polite">
		{#if previousReports.length > 0}
			<div
				class="mt-2 rounded-control border border-border bg-surface-sunken p-3 text-base text-ink"
			>
				<p>Dieses Fahrzeug hast du bereits gemeldet:</p>
				<ul class="mt-1 list-disc pl-5" aria-label="Frühere Meldungen">
					{#each recentReports as report, reportIndex (reportIndex)}
						<li>{formatPreviousReportLine(report)}</li>
					{/each}
				</ul>
				{#if olderReports.length > 0}
					<details class="mt-1">
						<summary class="flex min-h-11 cursor-pointer items-center text-ink-muted underline">
							+ {olderReports.length} weitere
						</summary>
						<ul class="list-disc pl-5">
							{#each olderReports as report, reportIndex (reportIndex)}
								<li>{formatPreviousReportLine(report)}</li>
							{/each}
						</ul>
					</details>
				{/if}
				<label class="mt-1 flex min-h-11 cursor-pointer items-center gap-2 text-lg">
					<Checkbox bind:checked={vehicle.mentionPreviousReports} />
					Frühere Anzeigen in der Meldung erwähnen
				</label>
				<p class="text-base text-ink-muted">
					Bei Wiederholung kann die Behörde das Bußgeld erhöhen.
				</p>
			</div>
		{/if}
	</div>

	<!-- Ab lg stehen Marke und Farbe nebeneinander; die Marken-Chips brauchen die breitere Spalte. -->
	<div class="mt-2 grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-x-4">
		<div class="col-span-2 lg:col-span-1">
			<MakeCombobox
				id="make-{vehicle.id}"
				bind:value={vehicle.make}
				error={errors?.make}
				liveError={liveErrors.make}
				liveValidation
			/>
		</div>
		<FormField
			id="color-{vehicle.id}"
			label="Farbe"
			required
			error={errors?.color}
			liveError={liveErrors.color}
			liveValidation
			wrapperClass="col-span-2 min-w-0 lg:col-span-1"
			placeholder="z. B. Rot, hell, dunkel"
			bind:value={vehicle.color}
		/>
	</div>
	<p class="mt-1 text-base text-ink-muted">
		Genaue Farbe unbekannt? Auch Beschreibungen wie „hell" oder „dunkel" reichen aus.
	</p>

	{#snippet summary()}
		<SummaryList rows={summaryRows} class="flex flex-col gap-2 py-1 text-lg" />
	{/snippet}
</CollapsibleFieldset>

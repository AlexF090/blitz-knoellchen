<script lang="ts">
	/**
	 * Der Tatort-Block einer Fahrzeug-Karte: Art der Zeitangabe, Zeitpunkt bzw. Zeitraum und die
	 * Adresse des Verstoßes.
	 */
	import { applyAddressSuggestion } from '#lib/geocode/applyAddressSuggestion.ts';
	import { triggerHaptic } from '#lib/haptics/vibrate.ts';
	import { fieldErrorBase } from '#lib/ui/inputStyles.ts';
	import type { VehicleEntry, VehicleErrors } from '#lib/validation/formSchema.ts';
	import { validateVehicleFields } from '#lib/validation/formSchema.ts';
	import { buildLocationSummaryRows } from '#lib/report/vehicleSummary.ts';
	import AddressAutocomplete from './AddressAutocomplete.svelte';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import FormField from './FormField.svelte';
	import SegmentedControl from './SegmentedControl.svelte';
	import SummaryList from './SummaryList.svelte';

	interface Props {
		vehicle: VehicleEntry;
		errors?: VehicleErrors;
		/** Hinweis, wenn sich der Tatort nicht vollständig aus dem Foto ableiten ließ. */
		geocodeWarning?: string;
	}

	let { vehicle = $bindable(), errors, geocodeWarning }: Props = $props();

	// Die Regeln stehen nur in `validateVehicleFields`; die Felder lesen daraus ihren Live-Zustand.
	const liveErrors = $derived(validateVehicleFields(vehicle));

	const LOCATION_ERROR_FIELDS = [
		'timeMode',
		'date',
		'time',
		'endTime',
		'locationStreet',
		'locationPostcode',
		'locationCity'
	] as const;

	/** Schaltet zwischen Zeitraum (Parkverstoß) und Einzelzeitpunkt (Halteverstoß) um. */
	const selectTimeMode = (mode: VehicleEntry['timeMode']) => {
		vehicle.timeMode = mode;
		// Der Halteverstoß kennt nur einen Zeitpunkt — eine zuvor eingetragene Endzeit bliebe
		// sonst unsichtbar im Datensatz stehen und tauchte in der E-Mail auf.
		if (mode === 'halteverstoss') vehicle.endTime = '';
		triggerHaptic('selection');
	};
</script>

<CollapsibleFieldset
	legend="Tatort"
	required
	hasError={LOCATION_ERROR_FIELDS.some((field) => errors?.[field]) || Boolean(geocodeWarning)}
>
	<!-- Fokussierbar, damit ein Validierungsfehler am Zeitmodus hierher springt. -->
	<fieldset
		id="timeMode-{vehicle.id}"
		tabindex="-1"
		aria-describedby={errors?.timeMode ? `timeMode-${vehicle.id}-error` : undefined}
		class="mt-2"
	>
		<legend class="text-lg font-medium text-ink">Art der Zeitangabe</legend>
		<SegmentedControl
			name="timeMode-{vehicle.id}"
			value={vehicle.timeMode}
			onChange={selectTimeMode}
			options={[
				{
					value: 'halteverstoss',
					label: 'Halteverstoß',
					ariaLabel: 'Halteverstoß (Einzelzeitpunkt)'
				},
				{
					value: 'parkverstoss',
					label: 'Parkverstoß',
					ariaLabel: 'Parkverstoß (Zeitraum, mind. 4 Min.)'
				}
			]}
		/>
		{#if vehicle.timeMode === 'parkverstoss'}
			<p class="mt-1 text-base text-ink-muted">
				Für die Ahndung eines Parkverstoßes muss das Fahrzeug mindestens 4 Minuten durchgängig
				geparkt gewesen sein.
			</p>
		{/if}
		{#if errors?.timeMode}<p id="timeMode-{vehicle.id}-error" role="alert" class={fieldErrorBase}>
				{errors.timeMode}
			</p>{/if}
	</fieldset>

	<div
		class={`mt-2 grid grid-cols-1 gap-3 ${vehicle.timeMode === 'parkverstoss' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
	>
		<FormField
			id="date-{vehicle.id}"
			label="Datum"
			type="date"
			required
			error={errors?.date}
			liveError={liveErrors.date}
			liveValidation
			commitOnChange
			bind:value={vehicle.date}
		/>
		<FormField
			id="time-{vehicle.id}"
			label={vehicle.timeMode === 'parkverstoss' ? 'Von' : 'Uhrzeit'}
			type="time"
			required
			error={errors?.time}
			liveError={liveErrors.time}
			liveValidation
			commitOnChange
			bind:value={vehicle.time}
		/>
		{#if vehicle.timeMode === 'parkverstoss'}
			<FormField
				id="endTime-{vehicle.id}"
				label="Bis"
				type="time"
				required
				error={errors?.endTime}
				liveError={liveErrors.endTime}
				liveValidation
				commitOnChange
				bind:value={vehicle.endTime}
			/>
		{/if}
	</div>
	<div class="mt-2 grid grid-cols-[1fr_7rem] gap-3">
		<AddressAutocomplete
			id="locationStreet-{vehicle.id}"
			label="Straße"
			required
			error={errors?.locationStreet}
			liveError={liveErrors.locationStreet}
			liveValidation
			bind:value={vehicle.locationStreet}
			onSelect={(suggestion) => applyAddressSuggestion(vehicle, suggestion, true)}
		/>
		<FormField
			id="locationHouseNumber-{vehicle.id}"
			label="Hausnr."
			liveValidation
			bind:value={vehicle.locationHouseNumber}
		/>
	</div>
	{#if geocodeWarning}<p role="status" class="mt-1.5 text-base font-medium text-warning-fg">
			{geocodeWarning}
		</p>{/if}
	<div class="mt-2 grid grid-cols-[7rem_1fr] gap-3">
		<FormField
			id="locationPostcode-{vehicle.id}"
			label="PLZ"
			required
			inputmode="numeric"
			error={errors?.locationPostcode}
			liveError={liveErrors.locationPostcode}
			liveValidation
			bind:value={vehicle.locationPostcode}
		/>
		<FormField
			id="locationCity-{vehicle.id}"
			label="Ort"
			required
			error={errors?.locationCity}
			liveError={liveErrors.locationCity}
			liveValidation
			bind:value={vehicle.locationCity}
		/>
	</div>

	{#snippet summary()}
		<SummaryList
			rows={buildLocationSummaryRows(vehicle)}
			class="flex flex-col gap-2 py-1 text-lg"
		/>
	{/snippet}
</CollapsibleFieldset>

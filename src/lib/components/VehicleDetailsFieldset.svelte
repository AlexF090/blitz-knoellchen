<script lang="ts">
	/**
	 * Die Fahrzeugangaben einer Fahrzeug-Karte: Kennzeichen, Fahrzeugart, Marke und Farbe.
	 */
	import { COMMON_LICENSE_PLATE_COUNTRIES } from '#lib/config/licensePlateCountries.ts';
	import { VEHICLE_TYPES } from '#lib/config/vehicleTypes.ts';
	import { inputBase } from '#lib/ui/inputStyles.ts';
	import { ScanText } from '@lucide/svelte';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import type { VehicleEntry, VehicleErrors } from '#lib/validation/formSchema.ts';
	import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
	import { buildVehicleDetailsSummaryRows } from '#lib/report/vehicleSummary.ts';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import FormField from './FormField.svelte';
	import LicensePlateInput from './LicensePlateInput.svelte';
	import MakeCombobox from './MakeCombobox.svelte';
	import SummaryList from './SummaryList.svelte';

	interface Props {
		vehicle: VehicleEntry;
		errors?: VehicleErrors;
		/** Öffnet die Foto-Vorschau zum Lesen des Kennzeichens; ohne Fotos nicht gesetzt. */
		onReadPlateFromPhoto?: () => void;
	}

	let { vehicle = $bindable(), errors, onReadPlateFromPhoto }: Props = $props();

	const VEHICLE_DETAIL_ERROR_FIELDS = [
		'licensePlateCountry',
		'licensePlate',
		'vehicleType',
		'make',
		'color'
	] as const;

	/** Erlaubt im Länderkennzeichen nur Buchstaben und schreibt sie live groß. */
	const onLicensePlateCountryInput = (event: Event & { currentTarget: HTMLInputElement }) => {
		const lettersOnly = event.currentTarget.value.toUpperCase().replace(/[^A-Z]/g, '');
		event.currentTarget.value = lettersOnly;
		vehicle.licensePlateCountry = lettersOnly;
	};

	/**
	 * Bringt das Kennzeichen beim Verlassen des Feldes ins kanonische Format ("K AB 1234" →
	 * "K-AB1234"). Dieselbe Normalisierung läuft beim Absenden noch einmal; hier dient sie nur
	 * dem sichtbaren Feedback.
	 */
	const onLicensePlateBlur = () => {
		vehicle.licensePlate = normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry);
	};
</script>

<CollapsibleFieldset
	legend="Fahrzeug"
	required
	hasError={VEHICLE_DETAIL_ERROR_FIELDS.some((field) => errors?.[field])}
>
	<!-- Mobile: Land und Kennzeichen nebeneinander, Fahrzeugart darunter; ab sm alles in einer
	     Zeile. Land und Kennzeichen sind nur so breit wie ihr längster gültiger Inhalt. -->
	<div
		class="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[5.5rem_minmax(0,13rem)_minmax(0,1fr)]"
	>
		<FormField
			id="licensePlateCountry-{vehicle.id}"
			label="Land"
			error={errors?.licensePlateCountry}
		>
			{#snippet control()}
				<input
					id="licensePlateCountry-{vehicle.id}"
					name="licensePlateCountry-{vehicle.id}"
					value={vehicle.licensePlateCountry}
					oninput={onLicensePlateCountryInput}
					onblur={onLicensePlateBlur}
					maxlength="3"
					list="license-plate-countries-{vehicle.id}"
					autocapitalize="characters"
					autocomplete="off"
					spellcheck="false"
					{...ariaFieldProps(`licensePlateCountry-${vehicle.id}`, errors?.licensePlateCountry)}
					class={inputBase}
				/>
				<datalist id="license-plate-countries-{vehicle.id}">
					{#each COMMON_LICENSE_PLATE_COUNTRIES as country (country)}<option value={country}
						></option>{/each}
				</datalist>
			{/snippet}
		</FormField>
		<LicensePlateInput
			id="licensePlate-{vehicle.id}"
			bind:value={vehicle.licensePlate}
			country={vehicle.licensePlateCountry}
			error={errors?.licensePlate}
		/>
		<FormField
			id="vehicleType-{vehicle.id}"
			label="Fahrzeugart"
			required
			error={errors?.vehicleType}
			wrapperClass="col-span-2 min-w-0 sm:col-span-1"
		>
			{#snippet control()}
				<select
					id="vehicleType-{vehicle.id}"
					name="vehicleType-{vehicle.id}"
					bind:value={vehicle.vehicleType}
					required
					aria-required="true"
					{...ariaFieldProps(`vehicleType-${vehicle.id}`, errors?.vehicleType)}
					class="{inputBase} bg-surface text-ink"
				>
					<option value="" disabled>Bitte wählen</option>
					{#each VEHICLE_TYPES as type (type)}<option value={type}>{type}</option>{/each}
				</select>
			{/snippet}
		</FormField>
	</div>

	{#if onReadPlateFromPhoto}
		<button
			type="button"
			onclick={onReadPlateFromPhoto}
			class="{buttonSecondary} mt-2 inline-flex min-h-11 items-center gap-2"
		>
			<ScanText class="size-5" aria-hidden="true" />
			Aus Foto lesen
		</button>
	{/if}

	<div class="mt-2 grid grid-cols-2 gap-3">
		<div class="col-span-2">
			<MakeCombobox id="make-{vehicle.id}" bind:value={vehicle.make} error={errors?.make} />
		</div>
		<FormField
			id="color-{vehicle.id}"
			label="Farbe"
			required
			error={errors?.color}
			wrapperClass="col-span-2 min-w-0"
			placeholder="z. B. Rot, hell, dunkel"
			bind:value={vehicle.color}
		/>
	</div>
	<p class="mt-1 text-base text-ink-muted">
		Genaue Farbe unbekannt? Auch Beschreibungen wie „hell" oder „dunkel" reichen aus.
	</p>

	{#snippet summary()}
		<SummaryList
			rows={buildVehicleDetailsSummaryRows(vehicle)}
			class="flex flex-col gap-2 py-1 text-lg"
		/>
	{/snippet}
</CollapsibleFieldset>

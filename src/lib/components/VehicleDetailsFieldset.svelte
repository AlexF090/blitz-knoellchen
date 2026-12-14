<script lang="ts">
	/**
	 * Die Fahrzeugangaben einer Fahrzeug-Karte: Kennzeichen, Fahrzeugart, Marke und Farbe.
	 */
	import { COMMON_LICENSE_PLATE_COUNTRIES } from '#lib/config/licensePlateCountries.ts';
	import { VEHICLE_MAKES } from '#lib/config/vehicleMakes.ts';
	import { VEHICLE_TYPES } from '#lib/config/vehicleTypes.ts';
	import { inputBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import type { VehicleEntry, VehicleErrors } from '#lib/validation/formSchema.ts';
	import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
	import { buildVehicleDetailsSummaryRows } from '#lib/report/vehicleSummary.ts';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import FormField from './FormField.svelte';
	import SummaryList from './SummaryList.svelte';

	interface Props {
		vehicle: VehicleEntry;
		errors?: VehicleErrors;
	}

	let { vehicle = $bindable(), errors }: Props = $props();

	const VEHICLE_DETAIL_ERROR_FIELDS = [
		'licensePlateCountry',
		'licensePlate',
		'vehicleType',
		'make',
		'color'
	] as const;

	/** Schreibt die Eingabe live groß — Kennzeichen bestehen international nur aus Großbuchstaben. */
	const onLicensePlateInput = (event: Event & { currentTarget: HTMLInputElement }) => {
		const input = event.currentTarget;
		const { selectionStart, selectionEnd } = input;
		const uppercased = input.value.toUpperCase();
		input.value = uppercased;
		// Das manuelle Setzen von `input.value` springt mit dem Cursor ans Ende. `toUpperCase()`
		// ändert die String-Länge nicht, daher lässt sich die alte Position unverändert setzen.
		input.setSelectionRange(selectionStart, selectionEnd);
		vehicle.licensePlate = uppercased;
	};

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
		<FormField
			id="licensePlate-{vehicle.id}"
			label="Kennzeichen"
			required
			error={errors?.licensePlate}
		>
			{#snippet control()}
				<input
					id="licensePlate-{vehicle.id}"
					name="licensePlate-{vehicle.id}"
					value={vehicle.licensePlate}
					oninput={onLicensePlateInput}
					onblur={onLicensePlateBlur}
					required
					aria-required="true"
					autocapitalize="characters"
					spellcheck="false"
					{...ariaFieldProps(`licensePlate-${vehicle.id}`, errors?.licensePlate)}
					class={inputBase}
				/>
			{/snippet}
		</FormField>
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

	<div class="mt-2 grid grid-cols-2 gap-3">
		<FormField
			id="make-{vehicle.id}"
			label="Marke"
			required
			error={errors?.make}
			list="vehicle-makes-{vehicle.id}"
			bind:value={vehicle.make}
		>
			{#snippet after()}
				<datalist id="vehicle-makes-{vehicle.id}">
					{#each VEHICLE_MAKES as make (make)}<option value={make}></option>{/each}
				</datalist>
			{/snippet}
		</FormField>
		<FormField
			id="color-{vehicle.id}"
			label="Farbe"
			required
			error={errors?.color}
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

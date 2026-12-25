<script lang="ts">
	/**
	 * Der Tatort-Block einer Fahrzeug-Karte: Art der Zeitangabe, Zeitpunkt bzw. Zeitraum und die
	 * Adresse des Verstoßes. Vollständig ausgefüllt startet er zugeklappt als Kompaktzeile; stammen
	 * Zeitpunkt und Adresse aus dem Foto, steht dort „aus Foto“.
	 */
	import { Camera, ChevronDown } from '@lucide/svelte';
	import { CITIES } from '#lib/config/cities.ts';
	import { describeCityOverrideMismatch } from '#lib/config/citySelection.ts';
	import { findCityByPostcode } from '#lib/config/resolveCity.ts';
	import { applyAddressSuggestion } from '#lib/geocode/applyAddressSuggestion.ts';
	import { findPreferredCityId } from '#lib/geocode/findPreferredCityId.ts';
	import { triggerHaptic } from '#lib/haptics/vibrate.ts';
	import { citySelectMessageIds, describeCitySelect } from '#lib/ui/citySelectDescription.ts';
	import { fieldErrorBase, inputStatus, selectBase } from '#lib/ui/inputStyles.ts';
	import type { PhotoEntry, VehicleEntry, VehicleErrors } from '#lib/validation/formSchema.ts';
	import { decideLocationAutoCollapse, deriveLocationOrigin } from '#lib/report/locationOrigin.ts';
	import { resolveShownError } from '#lib/validation/fieldStatus.ts';
	import { validateVehicleFields } from '#lib/validation/formSchema.ts';
	import { readSubmitAttempt } from '#lib/validation/submitAttempt.ts';
	import { buildLocationSummary } from '#lib/report/vehicleSummary.ts';
	import AddressAutocomplete from './AddressAutocomplete.svelte';
	import CityStatusNotice from './CityStatusNotice.svelte';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import FieldStatusIcon from './FieldStatusIcon.svelte';
	import FormField from './FormField.svelte';
	import SegmentedControl from './SegmentedControl.svelte';

	interface Props {
		vehicle: VehicleEntry;
		errors?: VehicleErrors;
		/** Hinweis, wenn sich der Tatort nicht vollständig aus dem Foto ableiten ließ. */
		geocodeWarning?: string;
		/** Erstes zugeordnetes Foto; daraus leitet sich die Herkunft „aus Foto“ ab. */
		photo?: PhotoEntry;
		/**
		 * Hinweis auf den Wechsel zur Stadt der PLZ. Den Wechsel führt der Aufrufer aus, weil er auch
		 * bei geschlossenem Tatort-Block und zugeklappter Karte gilt.
		 */
		citySwitchNotice?: string | null;
		/**
		 * Hinweis, wenn die Bußgeldstelle keinen Empfänger hat und die Anzeige nicht gesendet werden
		 * kann; `null`, wenn sie einen hat oder die Stadt noch offen ist.
		 */
		missingRecipientNotice?: string | null;
		/** PLZ aus „Deine Angaben“; gewichtet die Adresssuche, solange der Tatort offen ist. */
		profilePostcode?: string;
		/** Der Melder hat eine Bußgeldstelle gewählt (oder „Automatisch“). */
		onCitySelected?: () => void;
	}

	let {
		vehicle = $bindable(),
		errors,
		geocodeWarning,
		photo,
		citySwitchNotice = null,
		missingRecipientNotice = null,
		profilePostcode = '',
		onCitySelected
	}: Props = $props();

	// Die Regeln stehen nur in `validateVehicleFields`; die Felder lesen daraus ihren Live-Zustand.
	const liveErrors = $derived(validateVehicleFields(vehicle));

	// Wie bei FormField: Nach dem Absende-Versuch zeigt der Zeitmodus seinen Fehler live.
	const submitAttempt = readSubmitAttempt();
	const shownTimeModeError = $derived(
		resolveShownError({
			attempted: Boolean(submitAttempt?.attempted),
			liveError: liveErrors.timeMode,
			revealedOnBlur: false
		})
	);

	const LOCATION_ERROR_FIELDS = [
		'timeMode',
		'date',
		'time',
		'endTime',
		'locationStreet',
		'locationPostcode',
		'locationCity',
		'cityId'
	] as const;

	const isLocationComplete = $derived(LOCATION_ERROR_FIELDS.every((field) => !liveErrors[field]));
	// Nach dem Versuch zeigen alle Felder ihren Live-Fehler; ein zugeklappter Abschnitt öffnet sich
	// auch dann, wenn der Fehler erst nach dem Versuch entsteht (z. B. Zeitart nach Wechsel der Art).
	const hasShownLiveError = $derived(Boolean(submitAttempt?.attempted) && !isLocationComplete);
	const origin = $derived(deriveLocationOrigin(vehicle, photo));
	const isFromPhoto = $derived(origin.dateTimeFromPhoto && origin.addressFromPhoto);
	const isCompleteFromPhoto = $derived(isFromPhoto && isLocationComplete && !geocodeWarning);

	// svelte-ignore state_referenced_locally
	let open = $state(!isLocationComplete);
	// svelte-ignore state_referenced_locally
	let wasCompleteFromPhoto = isCompleteFromPhoto;
	// svelte-ignore state_referenced_locally
	let mayAutoCollapse = open;

	// Übernimmt das Foto die Angaben erst nach dem Einblenden (EXIF und Geocoding laufen
	// asynchron), klappt der Block zu — die Kompaktzeile zeigt dann, was übernommen wurde. Nur
	// einmal: Hat der Nutzer ihn danach geöffnet, klappt er beim Bearbeiten nicht unter der Eingabe
	// weg, auch wenn die Angaben wieder vollständig sind. Steht der Fokus gerade in einem Feld des
	// Blocks, bleibt er offen, sonst verschwände das Feld unter der Eingabe.
	$effect(() => {
		const now = isCompleteFromPhoto;
		const decision = decideLocationAutoCollapse({
			isCompleteFromPhotoNow: now,
			wasCompleteFromPhoto,
			mayAutoCollapse,
			hasFocusInside:
				document.getElementById(`location-${vehicle.id}`)?.contains(document.activeElement) ?? false
		});
		if (decision.collapse) open = false;
		if (decision.consumeOpportunity) mayAutoCollapse = false;
		wasCompleteFromPhoto = now;
	});

	const locationSummary = $derived(buildLocationSummary(vehicle));

	const postcodeCity = $derived(findCityByPostcode(vehicle.locationPostcode));
	const cityOverrideMismatch = $derived(describeCityOverrideMismatch(vehicle));
	const cityMessageIds = $derived(citySelectMessageIds(vehicle.id));

	/** Leere Auswahl heißt „automatisch“: Dann gilt die Stadt der PLZ, und `cityId` fehlt. */
	const selectCity = (cityId: string) => {
		vehicle.cityId = cityId === '' ? undefined : cityId;
		onCitySelected?.();
	};

	/** Schaltet zwischen Zeitraum (Parkverstoß) und Einzelzeitpunkt (Halteverstoß) um. */
	const selectTimeMode = (mode: VehicleEntry['timeMode']) => {
		vehicle.timeMode = mode;
		// Der Halteverstoß kennt nur einen Zeitpunkt — eine zuvor eingetragene Endzeit bliebe
		// sonst unsichtbar im Datensatz stehen und tauchte in der E-Mail auf.
		if (mode === 'halteverstoss') vehicle.endTime = '';
		triggerHaptic('selection');
	};
</script>

{#snippet missingRecipientText()}
	{#if missingRecipientNotice}<p
			id={cityMessageIds.missingRecipient}
			class="mt-1.5 text-base font-medium text-error-fg"
		>
			{missingRecipientNotice}
		</p>{/if}
{/snippet}

<CollapsibleFieldset
	id="location-{vehicle.id}"
	legend="Tatort"
	required
	bind:open
	hasError={LOCATION_ERROR_FIELDS.some((field) => errors?.[field]) ||
		hasShownLiveError ||
		Boolean(geocodeWarning)}
>
	<!-- Fokussierbar, damit ein Validierungsfehler am Zeitmodus hierher springt. -->
	<fieldset
		id="timeMode-{vehicle.id}"
		tabindex="-1"
		aria-describedby={shownTimeModeError ? `timeMode-${vehicle.id}-error` : undefined}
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
		{#if shownTimeModeError}<p id="timeMode-{vehicle.id}-error" role="alert" class={fieldErrorBase}>
				{shownTimeModeError}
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
	<!-- Ab lg stehen Straße mit Hausnummer und PLZ mit Ort in einer Zeile; der Adress-Hinweis
	     rückt dann unter beide, mobil steht er wie die Felder dazwischen. -->
	<div class="lg:grid lg:grid-cols-2 lg:gap-x-4">
		<div class="mt-2 grid grid-cols-[1fr_7rem] gap-3">
			<AddressAutocomplete
				id="locationStreet-{vehicle.id}"
				label="Straße"
				required
				error={errors?.locationStreet}
				liveError={liveErrors.locationStreet}
				liveValidation
				preferredCityId={findPreferredCityId({ profilePostcode, vehicle })}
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
		{#if geocodeWarning}<p
				role="status"
				class="mt-1.5 text-base font-medium text-warning-fg lg:order-last lg:col-span-2"
			>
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
	</div>
	<FormField
		id={cityMessageIds.select}
		label="Bußgeldstelle"
		error={errors?.cityId}
		liveError={liveErrors.cityId}
		liveValidation
		value={vehicle.cityId ?? ''}
		wrapperClass="mt-2 min-w-0"
	>
		{#snippet control(context)}
			<div class="relative">
				<select
					id={cityMessageIds.select}
					name={cityMessageIds.select}
					value={vehicle.cityId ?? ''}
					aria-invalid={Boolean(context.shownError)}
					aria-describedby={describeCitySelect(vehicle.id, {
						hasError: Boolean(context.shownError),
						hasMismatchHint: Boolean(cityOverrideMismatch),
						hasSwitchNotice: Boolean(citySwitchNotice),
						hasMissingRecipientNotice: Boolean(missingRecipientNotice)
					})}
					onfocus={context.onfocus}
					onblur={context.onblur}
					onchange={(event) => {
						selectCity(event.currentTarget.value);
						context.commit();
					}}
					class="{selectBase} {inputStatus[context.status]}"
				>
					<option value="">
						{postcodeCity ? `Automatisch: ${postcodeCity.label}` : 'Automatisch (aus der PLZ)'}
					</option>
					{#each Object.values(CITIES) as city (city.id)}
						<option value={city.id}>{city.label}</option>
					{/each}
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
	<CityStatusNotice id={cityMessageIds.hint} message={cityOverrideMismatch} class="mt-1.5" />
	{@render missingRecipientText()}
	<CityStatusNotice id={cityMessageIds.switched} message={citySwitchNotice} class="mt-1.5" />

	{#snippet summary()}
		<!-- Der Block klappt nach der Foto-Übernahme von selbst zu; der Hinweis bliebe sonst unsichtbar.
		     Nur die sichtbare Ansicht (Rumpf oder Zusammenfassung) trägt die Live-Region und die id. -->
		{@render missingRecipientText()}
		<CityStatusNotice id={cityMessageIds.switched} message={citySwitchNotice} class="mt-1.5" />
		<div class="flex items-start gap-3">
			<dl class="min-w-0 flex-1">
				<dt class="sr-only">{locationSummary.address.label}</dt>
				<dd class="text-lg text-ink">{locationSummary.address.value}</dd>
				<dt class="sr-only">{locationSummary.dateTime.label}</dt>
				<dd class="text-base text-ink-muted">{locationSummary.dateTime.value}</dd>
			</dl>
			{#if isFromPhoto}
				<span
					class="mt-1 inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink-muted"
				>
					<Camera class="size-3.5 text-primary-600" aria-hidden="true" />
					aus Foto
				</span>
			{/if}
		</div>
	{/snippet}
</CollapsibleFieldset>

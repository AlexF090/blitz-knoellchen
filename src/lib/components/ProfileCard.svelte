<script lang="ts">
	/**
	 * Die Karte „Deine Angaben“ — Name, Anschrift und Kontaktdaten des Anzeigenden, wahlweise im
	 * Bearbeiten- oder im Lese-Modus.
	 */
	import { Pencil } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { findPreferredCityId } from '#lib/geocode/findPreferredCityId.ts';
	import { buttonPrimary, rowActionCentered } from '#lib/ui/buttonStyles.ts';
	import { onEnterKey } from '#lib/ui/onEnterKey.ts';
	import type { FormErrors, ReportFormData } from '#lib/validation/formSchema.ts';
	import { validateProfileFields } from '#lib/validation/formSchema.ts';
	import AddressAutocomplete from './AddressAutocomplete.svelte';
	import FormField from './FormField.svelte';

	interface Props {
		form: ReportFormData;
		errors: FormErrors;
		/** Umschalter zwischen Bearbeiten- und Lese-Modus. */
		isEditing: boolean;
		/**
		 * Schreibt die Felder ins dauerhafte Profil (IndexedDB) — liegt beim Aufrufer, weil das
		 * Absenden dieselbe Persistenz ohne den Umweg über diese Karte braucht.
		 */
		onPersist: () => Promise<void>;
	}

	let {
		form = $bindable(),
		errors = $bindable(),
		isEditing = $bindable(),
		onPersist
	}: Props = $props();

	const EDIT_BUTTON_ID = 'profile-edit-button';

	// Die Regeln stehen nur in `validateProfileFields`; die Felder lesen daraus ihren Live-Zustand.
	const liveErrors = $derived(validateProfileFields(form));

	/** Validiert die Profilfelder und wechselt nur bei fehlerfreier Eingabe in den Lese-Modus. */
	const onSave = async () => {
		const profileErrors = validateProfileFields(form);
		errors = { ...errors, ...profileErrors };
		if (Object.keys(profileErrors).length > 0) return;

		await onPersist();
		isEditing = false;
		// Der Speichern-Button verschwindet; der Fokus geht auf „Bearbeiten“. Auf Desktop steht die
		// Karte danach in der Zusammenfassung, darum per id statt per Referenz.
		await tick();
		document.getElementById(EDIT_BUTTON_ID)?.focus();
	};

	/** Öffnet die Felder und setzt den Fokus in das erste, wo die Karte auch gerade steht. */
	const onEdit = async () => {
		isEditing = true;
		await tick();
		document.getElementById('firstName')?.focus();
	};

	/**
	 * Speichert das Profil bei Enter. Ohne diesen Handler würde Enter die gesamte Anzeige
	 * abschicken — die Felder liegen im selben `form`-Element wie der Absenden-Button der Seite.
	 */
	const onFieldKeydown = onEnterKey(() => void onSave());
</script>

<section aria-labelledby="profile-heading">
	<h2 id="profile-heading" class="section-header">Deine Angaben</h2>

	<div class="group-inset">
		{#if isEditing}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div onkeydown={onFieldKeydown} class="p-4">
				<!-- Visuelle Legende: Jede Beschriftung nennt Screenreadern selbst „Pflichtfeld“. -->
				<p aria-hidden="true" class="text-base text-ink-muted">
					Mit <span class="text-error-fg">*</span> markierte Felder sind Pflichtfelder.
				</p>

				<!-- Ab xl zwei Spalten: links Name und Anschrift, rechts die Kontaktdaten. Die
				     Tab-Reihenfolge läuft spaltenweise und bleibt so zusammenhängend. -->
				<div class="xl:grid xl:grid-cols-6 xl:gap-x-4">
					<div class="xl:col-span-4">
						<div class="mt-3 grid grid-cols-2 gap-3">
							<FormField
								id="firstName"
								label="Vorname"
								required
								autocompleteAttr="given-name"
								error={errors.firstName}
								liveError={liveErrors.firstName}
								liveValidation
								bind:value={form.firstName}
								onblur={onPersist}
							/>
							<FormField
								id="lastName"
								label="Nachname"
								required
								autocompleteAttr="family-name"
								error={errors.lastName}
								liveError={liveErrors.lastName}
								liveValidation
								bind:value={form.lastName}
								onblur={onPersist}
							/>
						</div>

						<div class="mt-3">
							<AddressAutocomplete
								id="addressStreet"
								label="Straße und Hausnr."
								required
								autocompleteAttr="address-line1"
								placeholder="z. B. Musterstraße 12"
								error={errors.addressStreet}
								liveError={liveErrors.addressStreet}
								liveValidation
								preferredCityId={findPreferredCityId({ profilePostcode: form.addressPostcode })}
								bind:value={form.addressStreet}
								onBlur={onPersist}
								onSelect={(suggestion) => {
									form.addressStreet = [suggestion.street, suggestion.houseNumber]
										.filter(Boolean)
										.join(' ');
									if (suggestion.postcode) form.addressPostcode = suggestion.postcode;
									if (suggestion.city) form.addressCity = suggestion.city;
								}}
							/>
						</div>

						<div class="mt-3 grid grid-cols-[7rem_1fr] gap-3">
							<FormField
								id="addressPostcode"
								label="PLZ"
								required
								inputmode="numeric"
								autocompleteAttr="postal-code"
								error={errors.addressPostcode}
								liveError={liveErrors.addressPostcode}
								liveValidation
								bind:value={form.addressPostcode}
								onblur={onPersist}
							/>
							<FormField
								id="addressCity"
								label="Ort"
								required
								autocompleteAttr="address-level2"
								error={errors.addressCity}
								liveError={liveErrors.addressCity}
								liveValidation
								bind:value={form.addressCity}
								onblur={onPersist}
							/>
						</div>
					</div>

					<div class="xl:col-span-2">
						<div class="mt-3">
							<FormField
								id="email"
								label="Deine E-Mail-Adresse"
								type="email"
								required
								autocompleteAttr="email"
								spellcheck={false}
								error={errors.email}
								liveError={liveErrors.email}
								liveValidation
								bind:value={form.email}
								onblur={onPersist}
							/>
						</div>

						<div class="mt-3">
							<FormField
								id="phone"
								label="Telefonnummer"
								type="tel"
								autocompleteAttr="tel"
								placeholder="z. B. 0221 12345678"
								liveValidation
								bind:value={form.phone}
								onblur={onPersist}
							/>
						</div>
					</div>
				</div>

				<button type="button" onclick={onSave} class="mt-4 ml-auto block {buttonPrimary}">
					Speichern
				</button>
			</div>
		{:else}
			<div class="group-row flex-col items-stretch gap-0 text-lg text-ink">
				<p>{form.firstName} {form.lastName}</p>
				<p>{form.addressStreet}</p>
				<p>{form.addressPostcode} {form.addressCity}</p>
				<p>{form.email}</p>
				{#if form.phone}<p>{form.phone}</p>{/if}
			</div>

			<button type="button" id={EDIT_BUTTON_ID} onclick={onEdit} class={rowActionCentered}>
				<Pencil class="size-5 shrink-0" aria-hidden="true" />
				Bearbeiten
			</button>
		{/if}
	</div>
</section>

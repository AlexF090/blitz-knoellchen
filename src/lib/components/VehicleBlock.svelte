<script lang="ts">
	/**
	 * Eine auf- und zuklappbare Karte pro gemeldetem Fahrzeug: Fotoauswahl, Tatort, Fahrzeugdaten
	 * und Verstöße. Zugeklappt zeigt sie nur noch die Zusammenfassung.
	 */
	import type { City, IncidentType } from '#lib/config/cities.ts';
	import { ENDANGERED_PERSON_OPTIONS, IMPAIRMENT_OPTIONS } from '#lib/config/impactOptions.ts';
	import { ENDANGERED_PERSON_ICONS, IMPAIRMENT_ICONS } from '#lib/config/impactOptionIcons.ts';
	import { INCIDENT_TYPE_ICONS } from '#lib/config/incidentTypeIcons.ts';
	import { getVehicleAccentClass } from '#lib/config/vehicleColors.ts';
	import { triggerHaptic } from '#lib/haptics/vibrate.ts';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { estimateVehicleFine } from '#lib/fines/estimateVehicleFine.ts';
	import { buildFineHints } from '#lib/fines/fineHints.ts';
	import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
	import { blobSrc } from '#lib/photo/blobSrc.ts';
	import { buildVehicleSummaryRows } from '#lib/report/vehicleSummary.ts';
	import { buttonDestructive, buttonPrimary, buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import { onEnterKey } from '#lib/ui/onEnterKey.ts';
	import type {
		PhotoEntry,
		ProfileFields,
		VehicleEntry,
		VehicleErrors
	} from '#lib/validation/formSchema.ts';
	import { MAX_FREE_TEXT_LENGTH, validateVehicle } from '#lib/validation/formSchema.ts';
	import { Check, Eye, RotateCcw, Trash2 } from '@lucide/svelte';
	import { fade } from 'svelte/transition';
	import CheckboxGroupFieldset from './CheckboxGroupFieldset.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import FineEstimateNote from './FineEstimateNote.svelte';
	import FreeTextDisclosure from './FreeTextDisclosure.svelte';
	import IncidentLocationFieldset from './IncidentLocationFieldset.svelte';
	import PhotoLightbox, { type LightboxPhoto } from './PhotoLightbox.svelte';
	import PlateLightboxFooter from './PlateLightboxFooter.svelte';
	import SummaryList from './SummaryList.svelte';
	import VehicleDetailsFieldset from './VehicleDetailsFieldset.svelte';
	import VehiclePreviewDialog from './VehiclePreviewDialog.svelte';

	interface Props {
		vehicle: VehicleEntry;
		index: number;
		total: number;
		errors?: VehicleErrors;
		pool: PhotoEntry[];
		incidentTypes: IncidentType[];
		maxPhotos: number;
		/** Hinweis, wenn sich der Tatort nicht vollständig aus dem Foto ableiten ließ. */
		geocodeWarning?: string;
		/** „Deine Angaben“ — nur für die E-Mail-Vorschau, wird hier nicht bearbeitet. */
		profile: ProfileFields;
		city: City;
		recipientEmail: string;
		onRemove: () => void;
		onReset: () => void;
		/** Meldet jede Änderung der Fotoauswahl, damit der Aufrufer EXIF-Daten übernehmen kann. */
		onPhotoToggled?: (photoId: string, selected: boolean) => void;
		/** Ob die Karte aufgeklappt ist; der Aufrufer kann den Zustand mitführen. */
		open?: boolean;
	}

	let {
		vehicle = $bindable(),
		index,
		total,
		errors,
		pool,
		incidentTypes,
		maxPhotos,
		geocodeWarning,
		profile,
		city,
		recipientEmail,
		onRemove,
		onReset,
		onPhotoToggled,
		open = $bindable(true)
	}: Props = $props();

	let resetDialog = $state<HTMLDialogElement | undefined>(undefined);
	let previewDialog = $state<HTMLDialogElement | undefined>(undefined);

	/** Öffnet die Rückfrage vor dem Entfernen bzw. Zurücksetzen dieser Karte. */
	const openResetDialog = () => resetDialog?.showModal();

	/** Öffnet die E-Mail-Vorschau, sobald alle Pflichtfelder ausgefüllt sind. */
	const openPreviewDialog = () => isComplete && previewDialog?.showModal();

	/** Entfernt die Karte, solange es weitere gibt — sonst wird die letzte nur geleert. */
	const confirmReset = () => {
		resetDialog?.close();
		triggerHaptic('warning');
		if (total > 1) onRemove();
		else onReset();
	};

	const fineHints = $derived(buildFineHints(incidentTypes));
	const fineEstimate = $derived(estimateVehicleFine(vehicle, incidentTypes));

	const missingFieldMessages = $derived(Object.values(validateVehicle(vehicle, pool)));

	const isPhotoSelectionFull = $derived(vehicle.photoIds.length >= maxPhotos);

	/** Sobald das Limit erreicht ist und es noch abwählbare Alternativen gibt, sind Fotos gesperrt. */
	const hasBlockedPhotos = $derived(
		isPhotoSelectionFull && pool.some((photo) => !vehicle.photoIds.includes(photo.id))
	);
	const photoLimitHintId = $derived(`photo-limit-hint-${vehicle.id}`);

	const isComplete = $derived(missingFieldMessages.length === 0);

	// Werden Angaben nachträglich unvollständig (z.B. ein Foto wird andernorts aus dem Pool
	// entfernt), klappt die Karte wieder auf — sonst bliebe der Mangel unsichtbar.
	$effect(() => {
		if (!isComplete && !open) open = true;
	});

	let lightboxPhoto = $state<LightboxPhoto | null>(null);
	let lightboxVisibleRegion = $state<() => VisibleRegion | null>();

	const firstPhoto = $derived(pool.find((photo) => photo.id === vehicle.photoIds[0]));

	/** Zeigt ein Foto vergrößert in der Lightbox. */
	const openLightbox = (blob: Blob, alt: string) => {
		lightboxPhoto = { blob, alt };
	};

	/** Nimmt ein Foto in die Auswahl dieses Fahrzeugs auf oder entfernt es wieder. */
	const togglePhoto = (photoId: string) => {
		if (vehicle.photoIds.includes(photoId)) {
			vehicle.photoIds = vehicle.photoIds.filter((id) => id !== photoId);
			onPhotoToggled?.(photoId, false);
		} else if (vehicle.photoIds.length < maxPhotos) {
			vehicle.photoIds = [...vehicle.photoIds, photoId];
			onPhotoToggled?.(photoId, true);
		}
	};

	/**
	 * Klappt die Karte bei Enter in den Lese-Modus (analog zu „Fertig“). Ohne diesen Handler
	 * würde Enter die gesamte Anzeige abschicken — die Felder liegen im selben `form`-Element wie
	 * der Absenden-Button.
	 */
	const onVehicleFieldKeydown = onEnterKey(() => {
		if (isComplete) open = false;
	});
</script>

<div
	class="rounded-card border-2 border-l-8 {getVehicleAccentClass(
		index
	)} bg-surface p-4 shadow-card sm:p-6"
>
	<div class="flex items-center justify-between gap-2">
		<div>
			<h3 class="text-lg font-semibold text-ink md:text-xl">
				{total > 1 ? `Vorfall ${index + 1}` : 'Vorfall'}
			</h3>
			<p class="text-base text-ink-muted">Betrifft ein Fahrzeug</p>
		</div>
		<button
			type="button"
			onclick={openResetDialog}
			aria-label={total > 1 ? 'Vorfall entfernen' : 'Vorfall zurücksetzen'}
			title={total > 1 ? 'Entfernen' : 'Zurücksetzen'}
			class="flex size-11 items-center justify-center rounded-full text-error-fg hover:bg-error-fg/10"
		>
			{#if total > 1}
				<Trash2 class="size-5" aria-hidden="true" />
			{:else}
				<RotateCcw class="size-5" aria-hidden="true" />
			{/if}
		</button>
	</div>

	{#if !open}
		<div transition:fade={{ duration: transitionDuration(150) }}>
			<SummaryList rows={buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: true })}>
				{#snippet leading()}
					<div>
						<dt class="text-base font-medium text-ink-muted">Fotos</dt>
						{#if vehicle.photoIds.length > 0}
							<dd class="mt-1 flex flex-wrap gap-2">
								{#each vehicle.photoIds as photoId, photoIndex (photoId)}
									{@const photo = pool.find((p) => p.id === photoId)}
									{#if photo}
										{@const alt = `Beweisfoto ${photoIndex + 1} von ${vehicle.photoIds.length}`}
										<button
											type="button"
											onclick={() => openLightbox(photo.blob, alt)}
											aria-label="{alt} vergrößern"
											class="size-14 overflow-hidden rounded-control border border-border focus-visible:outline-offset-[-3px]"
										>
											<img
												{@attach blobSrc(photo.blob)}
												alt=""
												width="56"
												height="56"
												class="size-full object-cover"
											/>
										</button>
									{/if}
								{/each}
							</dd>
						{:else}
							<dd class="text-ink">—</dd>
						{/if}
					</div>
				{/snippet}
			</SummaryList>
		</div>
		{#if errors}
			<p role="alert" class="mt-1 text-lg text-error-fg">Angaben unvollständig</p>
		{/if}
	{/if}

	{#if open}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div onkeydown={onVehicleFieldKeydown}>
			<div class="mt-3">
				<p class="text-lg font-medium text-ink">
					Fotos mit diesem Fahrzeug
					<span class="whitespace-nowrap">
						(max. {maxPhotos}) <span class="text-error-fg">*</span>
					</span>
				</p>
				{#if pool.length === 0}
					<p class="mt-1 text-lg text-ink-muted">Zuerst oben ein Foto hinzufügen.</p>
				{:else}
					<p class="mt-1 text-base text-ink-muted">
						Haken setzen zum Auswählen, Foto antippen zum Vergrößern.
					</p>
					<div class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
						{#each pool as photo (photo.id)}
							{@const selected = vehicle.photoIds.includes(photo.id)}
							{@const blocked = isPhotoSelectionFull && !selected}
							<div
								class="relative aspect-square overflow-hidden rounded-control border border-border"
								class:ring-3={selected}
								class:ring-primary-button={selected}
							>
								<button
									type="button"
									onclick={() => openLightbox(photo.blob, `Foto ${photo.fileName}`)}
									aria-label="Foto {photo.fileName} vergrößern"
									class="block size-full focus-visible:outline-offset-[-3px]"
									class:opacity-40={blocked}
								>
									<img
										{@attach blobSrc(photo.blob)}
										alt=""
										width="120"
										height="120"
										class="size-full object-cover"
									/>
								</button>
								<!-- Eigene 44-px-Trefferfläche in der Ecke: Das Bild selbst öffnet die Vorschau. -->
								<button
									type="button"
									onclick={() => togglePhoto(photo.id)}
									aria-label="Foto {photo.fileName} auswählen"
									aria-pressed={selected}
									aria-disabled={blocked ? 'true' : undefined}
									aria-describedby={blocked ? photoLimitHintId : undefined}
									class="absolute top-0 right-0 flex size-11 items-start justify-end p-1.5 focus-visible:outline-offset-[-3px]"
									class:cursor-not-allowed={blocked}
								>
									<span
										aria-hidden="true"
										class="flex size-7 items-center justify-center rounded-full border-2 border-on-primary backdrop-blur-sm transition-colors motion-reduce:transition-none {selected
											? 'bg-primary-button text-on-primary'
											: 'bg-photo-scrim text-transparent'}"
										class:opacity-40={blocked}
									>
										<Check class="size-4" strokeWidth={3} />
									</span>
								</button>
							</div>
						{/each}
					</div>
				{/if}
				{#if hasBlockedPhotos}
					<p id={photoLimitHintId} class="mt-1 text-lg text-ink-muted">
						Maximal {maxPhotos} Fotos pro Fahrzeug – zum Tauschen zuerst eins abwählen.
					</p>
				{/if}
				{#if errors?.photoIds}<p role="alert" class="mt-1 text-lg text-error-fg">
						{errors.photoIds}
					</p>{/if}
			</div>

			<IncidentLocationFieldset bind:vehicle {errors} {geocodeWarning} />

			<VehicleDetailsFieldset
				bind:vehicle
				{errors}
				onReadPlateFromPhoto={firstPhoto
					? () => openLightbox(firstPhoto.blob, `Beweisfoto 1 von ${vehicle.photoIds.length}`)
					: undefined}
			/>

			<CheckboxGroupFieldset
				legend="Verstöße"
				hint="Art des Verstoßes (Mehrfachauswahl möglich)"
				required
				options={incidentTypes}
				icons={INCIDENT_TYPE_ICONS}
				bind:selectedIds={vehicle.incidentTypeIds}
				idPrefix="incidentTypeIds-{vehicle.id}"
				error={errors?.incidentTypeIds}
				optionHints={fineHints.incidentTypes}
			/>

			<CheckboxGroupFieldset
				legend="Ausmaß der Behinderung"
				hint="Optional (Mehrfachauswahl möglich)"
				options={IMPAIRMENT_OPTIONS}
				icons={IMPAIRMENT_ICONS}
				bind:selectedIds={vehicle.impairmentIds}
				idPrefix="impairmentIds-{vehicle.id}"
				error={errors?.impairmentIds}
				optionHints={fineHints.impairments}
			/>

			<CheckboxGroupFieldset
				legend="Gefährdete Personen"
				hint="Optional (Mehrfachauswahl möglich)"
				options={ENDANGERED_PERSON_OPTIONS}
				icons={ENDANGERED_PERSON_ICONS}
				bind:selectedIds={vehicle.endangeredPersonIds}
				idPrefix="endangeredPersonIds-{vehicle.id}"
				error={errors?.endangeredPersonIds}
				optionHints={fineHints.endangeredPersons}
			/>

			<FreeTextDisclosure
				id="endangeredPersonsNote-{vehicle.id}"
				label="Weitere Angaben zu gefährdeten Personen (optional)"
				maxlength={MAX_FREE_TEXT_LENGTH}
				bind:value={vehicle.endangeredPersonsNote}
				error={errors?.endangeredPersonsNote}
			/>

			<FreeTextDisclosure
				id="notes-{vehicle.id}"
				label="Weitere Angaben zum Vorfall (optional)"
				maxlength={MAX_FREE_TEXT_LENGTH}
				bind:value={vehicle.notes}
				error={errors?.notes}
			/>
		</div>
	{/if}

	<FineEstimateNote estimate={fineEstimate} />

	<div class="mt-4">
		<div class="flex items-center gap-6">
			<button
				type="button"
				onclick={openPreviewDialog}
				disabled={!isComplete}
				title={isComplete ? undefined : 'Erst verfügbar, wenn alle Pflichtfelder ausgefüllt sind.'}
				class="flex flex-1 items-center justify-center gap-1 {buttonSecondary} disabled:cursor-not-allowed disabled:opacity-50"
			>
				<Eye class="size-4" aria-hidden="true" />
				Vorschau
			</button>
			{#if open}
				<button
					type="button"
					onclick={() => isComplete && (open = false)}
					disabled={!isComplete}
					class="flex flex-1 items-center justify-center gap-1 {buttonPrimary} disabled:cursor-not-allowed disabled:bg-border disabled:text-ink-muted"
					aria-expanded={open}
				>
					Fertig
				</button>
			{:else}
				<button
					type="button"
					onclick={() => (open = true)}
					class="flex flex-1 items-center justify-center gap-1 {buttonSecondary}"
					aria-expanded={open}
				>
					Bearbeiten
				</button>
			{/if}
		</div>
		{#if open && !isComplete}
			<div
				role="status"
				transition:fade={{ duration: transitionDuration(150) }}
				class="mt-1 text-lg text-ink-muted"
			>
				<p>Noch nicht einklappbar, bitte prüfen:</p>
				<ul class="mt-1 list-disc pl-5">
					{#each missingFieldMessages as message (message)}
						<li>{message}</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</div>

<ConfirmDialog
	bind:dialog={resetDialog}
	titleId="reset-dialog-title-{vehicle.id}"
	title={total > 1 ? 'Fahrzeug/Vorgang entfernen?' : 'Fahrzeug/Vorgang zurücksetzen?'}
>
	<p class="mt-1 text-lg text-ink-muted">
		{total > 1
			? 'Dieser Datensatz wird unwiderruflich aus der Anzeige entfernt.'
			: 'Die bereits eingetragenen Daten werden unwiderruflich gelöscht.'}
	</p>

	<SummaryList rows={buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false })}>
		{#snippet leading()}
			{#if vehicle.photoIds.length > 0}
				<div>
					<dt class="text-base font-medium text-ink-muted">Foto Auswahl</dt>
					<dd class="text-ink">{vehicle.photoIds.length}</dd>
				</div>
			{/if}
		{/snippet}
	</SummaryList>
	{#snippet actions()}
		<button type="button" onclick={() => resetDialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirmReset} class="flex-1 {buttonDestructive}">
			Entfernen
		</button>
	{/snippet}
</ConfirmDialog>

<VehiclePreviewDialog
	bind:dialog={previewDialog}
	{vehicle}
	{index}
	{total}
	{pool}
	{city}
	{profile}
	{recipientEmail}
	{missingFieldMessages}
/>

<PhotoLightbox
	photo={lightboxPhoto}
	onClose={() => (lightboxPhoto = null)}
	bind:getVisibleRegion={lightboxVisibleRegion}
>
	{#snippet footer(photo)}
		<PlateLightboxFooter
			photo={photo.blob}
			fieldId="licensePlate-lightbox-{vehicle.id}"
			bind:licensePlate={vehicle.licensePlate}
			licensePlateCountry={vehicle.licensePlateCountry}
			error={errors?.licensePlate}
			getVisibleRegion={lightboxVisibleRegion}
		/>
	{/snippet}
</PhotoLightbox>

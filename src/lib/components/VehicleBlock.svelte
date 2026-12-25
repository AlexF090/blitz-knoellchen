<script lang="ts">
	/**
	 * Eine auf- und zuklappbare Karte pro gemeldetem Fahrzeug: Fotoauswahl, Tatort, Fahrzeugdaten
	 * und Verstöße. Zugeklappt zeigt sie nur noch die Zusammenfassung.
	 */
	import { untrack } from 'svelte';
	import type { CityId, IncidentType } from '#lib/config/cities.ts';
	import { applyPostcodeChange, type CitySwitchState } from '#lib/config/citySelection.ts';
	import {
		describeMissingRecipient,
		resolveVehicleRecipient
	} from '#lib/report/resolveVehicleRecipient.ts';
	import {
		ENDANGERED_PERSON_OPTIONS,
		ENDANGERMENT_NOTICE,
		IMPAIRMENT_OPTIONS
	} from '#lib/config/impactOptions.ts';
	import { ENDANGERED_PERSON_ICONS, IMPAIRMENT_ICONS } from '#lib/config/impactOptionIcons.ts';
	import { INCIDENT_TYPE_ICONS } from '#lib/config/incidentTypeIcons.ts';
	import { triggerHaptic } from '#lib/haptics/vibrate.ts';
	import { scrollBehavior, transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { listVehicleFieldIssues, vehicleBlockElementId } from '#lib/validation/fieldOrder.ts';
	import { estimateVehicleFine } from '#lib/fines/estimateVehicleFine.ts';
	import { buildFineHints } from '#lib/fines/fineHints.ts';
	import {
		findCoveredObstructionFallbackIds,
		OBSTRUCTION_FALLBACK_COVERED_REASON,
		withoutCoveredObstructionFallbacks
	} from '#lib/fines/obstructionFallback.ts';
	import type { PixelRectangle } from '#lib/image/rasterImages.ts';
	import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
	import { blobSrc } from '#lib/photo/blobSrc.ts';
	import { pixelatePhoto } from '#lib/photo/pixelatePhoto.ts';
	import {
		appendPixelateStep,
		findUndoStep,
		removePixelateStep,
		type PixelateStep
	} from '#lib/photo/pixelateSteps.ts';
	import { restorePhotoOriginal, toPixelatedPhoto } from '#lib/photo/photoOriginal.ts';
	import { buildVehicleSummaryRows } from '#lib/report/vehicleSummary.ts';
	import RequiredMark from './RequiredMark.svelte';
	import { buttonDestructive, buttonSecondary, rowActionCentered } from '#lib/ui/buttonStyles.ts';
	import { onEnterKey } from '#lib/ui/onEnterKey.ts';
	import type {
		PhotoEntry,
		ProfileFields,
		VehicleEntry,
		VehicleErrors
	} from '#lib/validation/formSchema.ts';
	import { MAX_FREE_TEXT_LENGTH, validateVehicle } from '#lib/validation/formSchema.ts';
	import { resolveShownError } from '#lib/validation/fieldStatus.ts';
	import { Check, Eye, Pencil, Trash2 } from '@lucide/svelte';
	import { fade } from 'svelte/transition';
	import CheckboxGroupFieldset from './CheckboxGroupFieldset.svelte';
	import CityStatusNotice from './CityStatusNotice.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import FieldError from './FieldError.svelte';
	import FineEstimateNote from './FineEstimateNote.svelte';
	import FreeTextDisclosure from './FreeTextDisclosure.svelte';
	import IncidentLocationFieldset from './IncidentLocationFieldset.svelte';
	import PhotoLightbox, { type LightboxPhoto } from './PhotoLightbox.svelte';
	import PlateLightboxFooter from './PlateLightboxFooter.svelte';
	import SummaryList from './SummaryList.svelte';
	import type { HistoryEntry } from '#lib/history/db.ts';
	import { plateIdentityKey } from '#lib/history/plateIdentity.ts';
	import type { PreviousReportFinder } from '#lib/history/findPreviousReports.ts';
	import type { PreviousReport } from '#lib/history/previousReport.ts';
	import { provideSubmitAttempt } from '#lib/validation/submitAttempt.ts';
	import VehicleDetailsFieldset from './VehicleDetailsFieldset.svelte';
	import type { VehicleMailNumbering } from '#lib/report/vehicleMailNumbering.ts';
	import VehiclePreviewDialog from './VehiclePreviewDialog.svelte';

	/**
	 * Auswahlen aus festen Listen melden nur unbekannte Einträge und bleiben beim Stand des Versuchs
	 * (Snapshot `errors`); sie zählen nicht für die Live-Anzeige „Angaben unvollständig“.
	 */
	const SNAPSHOT_ONLY_ERROR_FIELDS = [
		'impairmentIds',
		'endangeredPersonIds'
	] as const satisfies readonly (keyof VehicleErrors)[];

	interface Props {
		vehicle: VehicleEntry;
		index: number;
		total: number;
		/** Nummer der Mail unter den Mails an dieselbe Bußgeldstelle, für die Vorschau. */
		mailNumbering?: VehicleMailNumbering;
		errors?: VehicleErrors;
		/** Der Vorfall bestand beim letzten Absende-Versuch; seine Felder zeigen Fehler live. */
		checked?: boolean;
		pool: PhotoEntry[];
		incidentTypes: IncidentType[];
		maxPhotos: number;
		/** Hinweis, wenn sich der Tatort nicht vollständig aus dem Foto ableiten ließ. */
		geocodeWarning?: string;
		/** „Deine Angaben“ — nur für die E-Mail-Vorschau, wird hier nicht bearbeitet. */
		profile: ProfileFields;
		/** Empfänger einer Stadt im aktuellen Modus, oder `null`, wenn sie keinen hat. */
		recipientEmailFor: (cityId: CityId) => string | null;
		/** Bisher gesendete Anzeigen; daraus ergeben sich frühere Meldungen zum Fahrzeug. */
		historyEntries?: HistoryEntry[];
		previousReportFinder?: PreviousReportFinder;
		onRemove: () => void;
		/** Meldet jede Änderung der Fotoauswahl, damit der Aufrufer EXIF-Daten übernehmen kann. */
		onPhotoToggled?: (photoId: string, selected: boolean) => void;
		/**
		 * Ersetzt ein Foto im Pool und in allen Fahrzeugen durch eine bearbeitete Fassung (z. B.
		 * verpixelt); ohne Angabe bietet die Lightbox kein Verpixeln an.
		 */
		onPhotoReplaced?: (previousPhotoId: string, replacement: PhotoEntry) => void;
		/** Ob die Karte aufgeklappt ist; der Aufrufer kann den Zustand mitführen. */
		open?: boolean;
		/** Der Melder hat die Bußgeldstelle dieses Fahrzeugs gewählt (auch „Automatisch“). */
		onCitySelected?: () => void;
		/**
		 * PLZ-Stand und Wechsel-Hinweis der Bußgeldstelle. Der Aufrufer hält ihn, weil er einen
		 * Neuaufbau der Karte (Wechsel zwischen Desktop- und Mobilansicht) überstehen muss.
		 */
		citySwitch?: CitySwitchState;
	}

	let {
		vehicle = $bindable(),
		index,
		total,
		mailNumbering,
		errors,
		checked = false,
		pool,
		incidentTypes,
		maxPhotos,
		geocodeWarning,
		profile,
		recipientEmailFor,
		historyEntries = [],
		previousReportFinder,
		onRemove,
		onPhotoToggled,
		onPhotoReplaced,
		open = $bindable(true),
		onCitySelected,
		citySwitch = $bindable()
	}: Props = $props();

	/** Stadt, an deren Bußgeldstelle die Anzeige geht; `null` außerhalb aller Städte. */
	const recipient = $derived(resolveVehicleRecipient(vehicle, recipientEmailFor));
	const city = $derived(recipient.city);
	const recipientEmail = $derived(recipient.email);

	const missingRecipientNotice = $derived(describeMissingRecipient(recipient));

	// Hinweis auf den Wechsel zur Stadt der PLZ. Er lebt hier statt im Tatort-Block, weil die PLZ
	// auch bei zugeklappter Karte wechselt (z. B. verspätete Foto-Adresse) und der Hinweis das
	// Zuklappen überstehen muss. Er endet mit der nächsten PLZ-Änderung oder wenn der Melder die
	// Bußgeldstelle selbst wählt.
	const citySwitchNotice = $derived(citySwitch?.notice ?? null);

	// Die PLZ ändert sich per Eingabe, Adressvorschlag oder Foto-Standort; ein Effekt am Wert deckt
	// alle Wege ab. Die Regeln stehen in `applyPostcodeChange`.
	$effect(() => {
		const state = untrack(() => citySwitch);
		const outcome = applyPostcodeChange(
			vehicle,
			state?.postcode ?? vehicle.locationPostcode,
			state?.notice ?? null
		);
		if (state?.postcode !== outcome.postcode || state.notice !== outcome.notice) {
			citySwitch = { postcode: outcome.postcode, notice: outcome.notice };
		}
		if (vehicle.cityId !== outcome.cityId) vehicle.cityId = outcome.cityId;
	});

	provideSubmitAttempt({
		get attempted() {
			return checked;
		}
	});

	let previousReports = $state<PreviousReport[]>([]);
	// Läuft bei geänderter Historie oder geändertem Kennzeichen/Land neu; die Historie ist klein
	// und liegt im Speicher, EXIF wird nur für Treffer gelesen und vom Finder gemerkt.
	$effect(() => {
		const finder = previousReportFinder;
		if (!finder) return;
		let superseded = false;
		finder
			.find(historyEntries, vehicle.licensePlate, vehicle.licensePlateCountry)
			.then((reports) => {
				if (!superseded) previousReports = reports;
			})
			.catch((error) => {
				console.error('Frühere Meldungen konnten nicht ermittelt werden', error);
				if (!superseded) previousReports = [];
			});
		return () => {
			superseded = true;
		};
	});

	// Das Einverständnis, frühere Meldungen zu erwähnen, gilt für ein bestimmtes Fahrzeug. Wechselt
	// das Kennzeichen oder Land zu einem anderen Fahrzeug, fällt es zurück. Der erste Lauf (auch nach
	// dem Wiederherstellen eines Entwurfs) merkt sich nur den Schlüssel.
	let previousPlateKey: string | undefined;
	$effect(() => {
		const key = plateIdentityKey(vehicle.licensePlate, vehicle.licensePlateCountry);
		const isOtherVehicle = previousPlateKey !== undefined && previousPlateKey !== key;
		previousPlateKey = key;
		if (isOtherVehicle) vehicle.mentionPreviousReports = false;
	});

	let removeDialog = $state<HTMLDialogElement | undefined>(undefined);
	let previewDialog = $state<HTMLDialogElement | undefined>(undefined);

	/** Öffnet die Rückfrage vor dem Entfernen dieser Karte. */
	const openRemoveDialog = () => removeDialog?.showModal();

	/** Öffnet die E-Mail-Vorschau, sobald alle Pflichtfelder ausgefüllt sind. */
	const openPreviewDialog = () => isComplete && previewDialog?.showModal();

	/** Entfernt die Karte nach bestätigter Rückfrage. */
	const confirmRemove = () => {
		removeDialog?.close();
		triggerHaptic('warning');
		onRemove();
	};

	const fineHints = $derived(buildFineHints(incidentTypes));
	const incidentTypeDisabledReasons = $derived(
		Object.fromEntries(
			findCoveredObstructionFallbackIds(vehicle.incidentTypeIds, incidentTypes).map((id) => [
				id,
				OBSTRUCTION_FALLBACK_COVERED_REASON
			])
		)
	);
	let incidentTypeAnnouncement = $state('');

	/**
	 * Übernimmt eine neue Verstoß-Auswahl und wählt dabei den Auffangtatbestand für Behinderung ab,
	 * sobald ihn ein anderer Verstoß abdeckt. Die Abwahl wird angesagt, weil der Fokus auf einer
	 * anderen Checkbox liegt.
	 */
	const setIncidentTypeIds = (ids: string[]) => {
		const normalizedIds = withoutCoveredObstructionFallbacks(ids, incidentTypes);
		const removedLabels = incidentTypes
			.filter((type) => ids.includes(type.id) && !normalizedIds.includes(type.id))
			.map((type) => type.label);
		incidentTypeAnnouncement =
			removedLabels.length > 0
				? `„${removedLabels.join('“, „')}“ abgewählt. ${OBSTRUCTION_FALLBACK_COVERED_REASON}`
				: '';
		vehicle.incidentTypeIds = normalizedIds;
	};
	const hasEndangeredPersons = $derived(vehicle.endangeredPersonIds.length > 0);
	const fineEstimate = $derived(estimateVehicleFine(vehicle, incidentTypes));

	const liveVehicleErrors = $derived(validateVehicle(vehicle, pool));
	const missingFields = $derived(listVehicleFieldIssues(liveVehicleErrors, vehicle.id));
	// Wie bei FormField: Nach dem Absende-Versuch zeigt jedes Feld seinen Fehler live, solange der
	// aktuelle Wert die Regel verletzt.
	const shownError = (liveError: string | undefined) =>
		resolveShownError({ attempted: checked, liveError, revealedOnBlur: false });
	const shownEndangeredPersonsNoteError = $derived(
		shownError(liveVehicleErrors.endangeredPersonsNote)
	);
	const shownPhotoIdsError = $derived(shownError(liveVehicleErrors.photoIds));
	const hasShownFieldError = $derived(
		Object.entries(liveVehicleErrors).some(
			([field, message]) =>
				Boolean(shownError(message)) &&
				!SNAPSHOT_ONLY_ERROR_FIELDS.some((snapshotField) => snapshotField === field)
		)
	);
	const shownIncidentTypeIdsError = $derived(shownError(liveVehicleErrors.incidentTypeIds));
	const shownNotesError = $derived(shownError(liveVehicleErrors.notes));
	const missingFieldMessages = $derived(missingFields.map((issue) => issue.message));

	/**
	 * Springt aus der Liste „Noch nicht einklappbar“ zum betroffenen Feld. Ohne eigenes Element
	 * (Fotoauswahl) dient der Fahrzeugblock als Ziel.
	 */
	const jumpToField = (elementId: string) => {
		const target =
			document.getElementById(elementId) ??
			document.getElementById(vehicleBlockElementId(vehicle.id));
		target?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
		target?.focus({ preventScroll: true });
	};

	const isPhotoSelectionFull = $derived(vehicle.photoIds.length >= maxPhotos);

	/** Sobald das Limit erreicht ist und es noch abwählbare Alternativen gibt, sind Fotos gesperrt. */
	const hasBlockedPhotos = $derived(
		isPhotoSelectionFull && pool.some((photo) => !vehicle.photoIds.includes(photo.id))
	);
	const photoLimitHintId = $derived(`photo-limit-hint-${vehicle.id}`);

	const isComplete = $derived(missingFieldMessages.length === 0);
	const showMissingFields = $derived(open && !isComplete);
	const missingFieldsElementId = $derived(`missing-fields-${vehicle.id}`);

	// Werden Angaben nachträglich unvollständig (z.B. ein Foto wird andernorts aus dem Pool
	// entfernt), klappt die Karte wieder auf — sonst bliebe der Mangel unsichtbar.
	$effect(() => {
		if (!isComplete && !open) open = true;
	});

	let lightboxPhoto = $state<LightboxPhoto | null>(null);
	let lightboxVisibleRegion = $state<() => VisibleRegion | null>();

	const firstPhoto = $derived(pool.find((photo) => photo.id === vehicle.photoIds[0]));

	/**
	 * Die Fotos dieses Fahrzeugs für das Blättern in der Lightbox. Ein nur im Pool angetipptes,
	 * nicht ausgewähltes Foto wird einzeln gezeigt.
	 */
	const lightboxPhotos = $derived.by(() => {
		if (!lightboxPhoto) return [];
		const selected = vehicle.photoIds.flatMap((photoId) => {
			const entry = pool.find((photo) => photo.id === photoId);
			return entry ? [entry.blob] : [];
		});
		if (!selected.includes(lightboxPhoto.blob)) return [];
		return selected.map((blob, position) => ({
			blob,
			alt: `Beweisfoto ${position + 1} von ${selected.length}`
		}));
	});

	/** Zeigt ein Foto vergrößert in der Lightbox. */
	const openLightbox = (blob: Blob, alt: string) => {
		lightboxPhoto = { blob, alt };
	};

	// Schrittweise Rücknahme nur, solange die Lightbox offen ist; danach bleibt nur „Verpixelung
	// entfernen“, das auf das gespeicherte Original zurückgeht.
	let pixelateSteps = $state.raw<PixelateStep[]>([]);

	/** Das gezeigte Foto im Pool; `undefined`, solange die Lightbox geschlossen ist. */
	const lightboxPoolPhoto = $derived(
		lightboxPhoto ? pool.find((entry) => entry.blob === lightboxPhoto?.blob) : undefined
	);

	/** Der Schritt, den „Rückgängig“ für das gezeigte Foto zurücknimmt. */
	const undoStep = $derived(findUndoStep(pixelateSteps, lightboxPoolPhoto?.id));

	/** Schließt die Lightbox und verwirft die Verpixelungsschritte. */
	const closeLightbox = () => {
		lightboxPhoto = null;
		pixelateSteps = [];
	};

	/** Ersetzt das gezeigte Foto überall und merkt sich den Schritt für „Rückgängig“. */
	const replaceLightboxPhoto = (before: PhotoEntry, after: PhotoEntry) => {
		onPhotoReplaced?.(before.id, after);
		pixelateSteps = appendPixelateStep(pixelateSteps, { before, after });
		lightboxPhoto = { blob: after.blob, alt: lightboxPhoto?.alt };
	};

	/** Verpixelt den Bereich des gezeigten Fotos und ersetzt das Foto überall durch das Ergebnis. */
	const pixelateLightboxPhoto = async (photo: LightboxPhoto, rectangle: PixelRectangle) => {
		const before = pool.find((entry) => entry.blob === photo.blob);
		if (!before || !onPhotoReplaced) return;
		const blob = await pixelatePhoto(before.blob, rectangle);
		const after = toPixelatedPhoto(before, blob, crypto.randomUUID());
		// Wurde die Lightbox währenddessen geschlossen oder zeigt ein anderes Foto, bleibt sie
		// unverändert; nur das Foto im Formular wird ersetzt.
		if (lightboxPhoto?.blob !== photo.blob) {
			onPhotoReplaced(before.id, after);
			return;
		}
		replaceLightboxPhoto(before, after);
	};

	/** Stellt das gezeigte Foto vor seinem letzten Schritt wieder her und zeigt es. */
	const undoLastPixelate = (): boolean => {
		const step = undoStep;
		if (!step || !onPhotoReplaced) return false;
		onPhotoReplaced(step.after.id, step.before);
		pixelateSteps = removePixelateStep(pixelateSteps, step);
		lightboxPhoto = { blob: step.before.blob, alt: lightboxPhoto?.alt };
		return true;
	};

	/** Ersetzt das gezeigte Foto überall durch sein unverpixeltes Original. */
	const restoreLightboxOriginal = (): boolean => {
		const before = lightboxPoolPhoto;
		const restored = before && restorePhotoOriginal(before);
		if (!before || !restored) return false;
		// Als Schritt gemerkt: „Rückgängig“ kann auch das Wiederherstellen zurücknehmen.
		replaceLightboxPhoto(before, restored);
		return true;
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

<div>
	<div class="flex items-center justify-between gap-2 pl-4">
		<div>
			<h3 class="text-xl font-semibold tracking-tight text-ink">
				{total > 1 ? `Vorfall ${index + 1}` : 'Vorfall'}
			</h3>
			<p class="text-base text-ink-muted">Betrifft ein Fahrzeug</p>
		</div>
		<button
			type="button"
			onclick={openRemoveDialog}
			aria-label="Vorfall entfernen"
			title="Entfernen"
			class="-mr-1 flex size-11 items-center justify-center rounded-full text-error-fg hover:bg-pressed active:bg-pressed"
		>
			<Trash2 class="size-5" aria-hidden="true" />
		</button>
	</div>

	{#if !open}
		<div transition:fade={{ duration: transitionDuration(150) }} class="mt-3 group-inset px-4 pb-4">
			<SummaryList
				rows={buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: true })}
				class="mt-3 flex flex-col gap-3 text-lg lg:grid lg:grid-cols-2 lg:gap-x-8"
			>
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
		<CityStatusNotice message={citySwitchNotice} class="mt-2 px-4" />
		<CityStatusNotice message={missingRecipientNotice} class="mt-2 px-4" />
		{#if hasShownFieldError}
			<p role="alert" class="mt-2 px-4 text-base font-medium text-error-fg">
				Angaben unvollständig
			</p>
		{/if}
	{/if}

	{#if open}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div onkeydown={onVehicleFieldKeydown}>
			<div class="mt-4">
				<p class="section-header">
					Fotos mit diesem Fahrzeug
					<span class="whitespace-nowrap">
						(max. {maxPhotos}) <RequiredMark />
					</span>
				</p>
				<div class="group-inset p-4">
					{#if pool.length === 0}
						<p class="text-lg text-ink-muted">Zuerst oben ein Foto hinzufügen.</p>
					{:else}
						<p class="text-base text-ink-muted">
							Haken setzen zum Auswählen, Foto antippen zum Vergrößern.
						</p>
						<div class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5 sm:gap-3">
							{#each pool as photo (photo.id)}
								{@const selected = vehicle.photoIds.includes(photo.id)}
								{@const blocked = isPhotoSelectionFull && !selected}
								<div
									class="relative aspect-square overflow-hidden rounded-control border border-border"
									class:ring-3={selected}
									class:ring-primary-600={selected}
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
											class="flex size-7 items-center justify-center rounded-full border-2 border-on-photo backdrop-blur-sm transition-colors motion-reduce:transition-none {selected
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
						<p id={photoLimitHintId} class="mt-2 text-base text-ink-muted">
							Maximal {maxPhotos} Fotos pro Fahrzeug – zum Tauschen zuerst eins abwählen.
						</p>
					{/if}
					{#if shownPhotoIdsError}<FieldError
							message={shownPhotoIdsError}
							class="mt-2 text-base font-medium text-error-fg"
						/>{/if}
				</div>
			</div>

			<IncidentLocationFieldset
				bind:vehicle
				{errors}
				{geocodeWarning}
				photo={firstPhoto}
				{citySwitchNotice}
				{missingRecipientNotice}
				profilePostcode={profile.addressPostcode}
				onCitySelected={() => {
					if (citySwitch) citySwitch = { ...citySwitch, notice: null };
					onCitySelected?.();
				}}
			/>

			<VehicleDetailsFieldset
				bind:vehicle
				{errors}
				{previousReports}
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
				bind:selectedIds={() => vehicle.incidentTypeIds, setIncidentTypeIds}
				idPrefix="incidentTypeIds-{vehicle.id}"
				error={shownIncidentTypeIdsError}
				optionHints={fineHints.incidentTypes}
				disabledReasons={incidentTypeDisabledReasons}
			/>
			<p role="status" class="sr-only">{incidentTypeAnnouncement}</p>

			<!-- Ab lg stehen die beiden optionalen Gruppen zugeklappt nebeneinander; sobald eine aufgeht,
			     bekommt sie wieder die volle Breite. -->
			<div
				class="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-4 lg:has-[[aria-expanded=true]]:grid-cols-1"
			>
				<CheckboxGroupFieldset
					legend="Ausmaß der Behinderung"
					hint="Optional (Mehrfachauswahl möglich)"
					initiallyCollapsed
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
					notice={ENDANGERMENT_NOTICE}
					initiallyCollapsed
					options={ENDANGERED_PERSON_OPTIONS}
					icons={ENDANGERED_PERSON_ICONS}
					bind:selectedIds={vehicle.endangeredPersonIds}
					idPrefix="endangeredPersonIds-{vehicle.id}"
					error={errors?.endangeredPersonIds}
					optionHints={fineHints.endangeredPersons}
					hasFooterError={Boolean(shownEndangeredPersonsNoteError)}
				>
					{#snippet footer()}
						<!-- Pflicht, sobald eine Personengruppe gewählt ist; ohne Auswahl gesperrt. Der Text
						     bleibt beim Abwählen stehen, geht aber nicht in die Anzeige
						     (effectiveEndangeredPersonsNote). -->
						<FreeTextDisclosure
							id="endangeredPersonsNote-{vehicle.id}"
							label={hasEndangeredPersons
								? 'Weitere Angaben zu gefährdeten Personen'
								: 'Weitere Angaben zu gefährdeten Personen (optional)'}
							maxlength={MAX_FREE_TEXT_LENGTH}
							bind:value={vehicle.endangeredPersonsNote}
							error={shownEndangeredPersonsNoteError}
							required={hasEndangeredPersons}
							disabled={!hasEndangeredPersons}
							hint={hasEndangeredPersons
								? 'Beschreibe kurz, wer gefährdet wurde und wie.'
								: 'Erst eine Personengruppe auswählen'}
							embedded
						/>
					{/snippet}
				</CheckboxGroupFieldset>
			</div>

			<FreeTextDisclosure
				id="notes-{vehicle.id}"
				label="Weitere Angaben zum Vorfall (optional)"
				maxlength={MAX_FREE_TEXT_LENGTH}
				bind:value={vehicle.notes}
				error={shownNotesError}
				hint={city?.notesHint}
			/>
		</div>
	{/if}

	<FineEstimateNote estimate={fineEstimate} />

	<div class="mt-4">
		<!-- „Vorschau“ prüft, „Fertig“ schließt ab: Die Abschlussaktion steht zuletzt in einer eigenen
		     Gruppe, beide zentriert wie iOS-Abschlussaktionen. Reicht die Breite für zwei Gruppen von je
		     mindestens 14 rem, stehen sie nebeneinander, sonst bricht „Fertig“ unter „Vorschau“ um.
		     Gesperrt tragen beide aria-disabled statt disabled: Sie bleiben fokussierbar und verweisen
		     auf die Liste der fehlenden Angaben. -->
		<div class="flex flex-wrap gap-4">
			<div class="grow basis-56 group-inset">
				<button
					type="button"
					onclick={openPreviewDialog}
					aria-disabled={!isComplete}
					aria-describedby={showMissingFields ? missingFieldsElementId : undefined}
					class={rowActionCentered}
				>
					<Eye class="size-5 shrink-0" aria-hidden="true" />
					Vorschau
				</button>
			</div>
			<div class="grow basis-56 group-inset">
				{#if open}
					<button
						type="button"
						onclick={() => isComplete && (open = false)}
						aria-disabled={!isComplete}
						aria-describedby={showMissingFields ? missingFieldsElementId : undefined}
						class={rowActionCentered}
						aria-expanded={open}
					>
						<Check class="size-5 shrink-0" aria-hidden="true" />
						Fertig
					</button>
				{:else}
					<button
						type="button"
						onclick={() => (open = true)}
						class={rowActionCentered}
						aria-expanded={open}
					>
						<Pencil class="size-5 shrink-0" aria-hidden="true" />
						Bearbeiten
					</button>
				{/if}
			</div>
		</div>
		{#if showMissingFields}
			<div
				id={missingFieldsElementId}
				role="status"
				transition:fade={{ duration: transitionDuration(150) }}
				class="mt-3 rounded-group bg-warning-bg px-4 py-3 text-base font-medium text-warning-fg"
			>
				<p>Noch nicht einklappbar, bitte prüfen:</p>
				<ul class="mt-1">
					{#each missingFields as issue (issue.elementId)}
						<li>
							<button
								type="button"
								onclick={() => jumpToField(issue.elementId)}
								class="min-h-11 text-left underline underline-offset-3"
							>
								{issue.message}
							</button>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
</div>

<ConfirmDialog
	bind:dialog={removeDialog}
	titleId="remove-dialog-title-{vehicle.id}"
	title="Fahrzeug/Vorgang entfernen?"
>
	<p class="mt-1 text-lg text-ink-muted">
		{total > 1
			? 'Dieser Datensatz wird unwiderruflich aus der Anzeige entfernt.'
			: 'Dieser Datensatz und alle Fotos werden unwiderruflich entfernt.'}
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
		<button type="button" onclick={() => removeDialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirmRemove} class="flex-1 {buttonDestructive}">
			Entfernen
		</button>
	{/snippet}
</ConfirmDialog>

<VehiclePreviewDialog
	bind:dialog={previewDialog}
	{vehicle}
	{index}
	{total}
	{mailNumbering}
	{pool}
	{city}
	{profile}
	{recipientEmail}
	{previousReports}
	{missingFieldMessages}
/>

<PhotoLightbox
	photo={lightboxPhoto}
	photos={lightboxPhotos}
	onSelect={(photo) => (lightboxPhoto = photo)}
	onClose={closeLightbox}
	bind:getVisibleRegion={lightboxVisibleRegion}
	onPixelate={onPhotoReplaced ? pixelateLightboxPhoto : undefined}
	onUndoPixelate={undoLastPixelate}
	canUndoPixelate={undoStep !== undefined}
	onRestoreOriginal={onPhotoReplaced ? restoreLightboxOriginal : undefined}
	hasOriginal={lightboxPoolPhoto?.original !== undefined}
>
	{#snippet footer(photo)}
		<PlateLightboxFooter
			photo={photo.blob}
			fieldId="licensePlate-lightbox-{vehicle.id}"
			bind:licensePlate={vehicle.licensePlate}
			licensePlateCountry={vehicle.licensePlateCountry}
			error={errors?.licensePlate}
			liveError={liveVehicleErrors.licensePlate}
			getVisibleRegion={lightboxVisibleRegion}
		/>
	{/snippet}
</PhotoLightbox>

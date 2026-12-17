<script lang="ts">
	/**
	 * Das gesamte Anzeige-Formular: „Deine Angaben“, Foto-Pool und beliebig viele Fahrzeug-Karten.
	 * Hält Entwurf (IndexedDB-Autosave), Validierung und Versand zusammen.
	 */
	import { resolve } from '$app/paths';
	import { appMode } from '#lib/appMode.svelte.ts';
	import { estimateFees, sumFineEstimatesWithFees } from '#lib/fines/estimateFees.ts';
	import { estimateVehicleFine } from '#lib/fines/estimateVehicleFine.ts';
	import { INCIDENT_TYPES, type CityId } from '#lib/config/cities.ts';
	import type { CitySwitchState } from '#lib/config/citySelection.ts';
	import { findRecipientEmail, type RecipientEmails } from '#lib/config/recipientEmails.ts';
	import {
		listCitiesWithoutRecipient,
		listReportRecipients
	} from '#lib/report/reportRecipients.ts';
	import { appendCoordinatesNote } from '#lib/geocode/appendCoordinatesNote.ts';
	import { applyAddressSuggestion } from '#lib/geocode/applyAddressSuggestion.ts';
	import { fetchAddress } from '#lib/geocode/client.ts';
	import { triggerHaptic } from '#lib/haptics/vibrate.ts';
	import {
		addEntry,
		clearDraft,
		getDraft,
		listEntries,
		saveDraft,
		type DraftFormData,
		type HistoryEntry,
		type LoadedDraft
	} from '#lib/history/db.ts';
	import { createPreviousReportFinder } from '#lib/history/findPreviousReports.ts';
	import { createDraftAutosave, DRAFT_AUTOSAVE_DELAY_MS } from '#lib/history/draftAutosave.ts';
	import { scrollBehavior, transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { INSTALL_BANNER_TRANSITION_MS } from '#lib/pwa/installBannerSpace.ts';
	import { decideAutoAssignment } from '#lib/photo/autoAssign.ts';
	import { discardPhotoOriginals, photoIdsToDiscardAfterSend } from '#lib/photo/photoOriginal.ts';
	import { createPhotoEntry } from '#lib/photo/createPhotoEntry.ts';
	import { processPhotoQueue, type PhotoQueueProgress } from '#lib/photo/processPhotoQueue.ts';
	import { createProfileStore } from '#lib/profile/profileStore.svelte.ts';
	import { PHOTO_WARNINGS, pruneWarnings } from '#lib/report/photoWarnings.ts';
	import { sendVehicleReport } from '#lib/report/sendClient.ts';
	import {
		describeResumeNotice,
		dismissResumeNotices,
		findPendingResumeNotices,
		prepareVehiclesForResume,
		type ResumeNotice
	} from '#lib/history/draftResume.ts';
	import {
		describeNothingSent,
		describePartialSend,
		type VehicleSendResult
	} from '#lib/report/sendResults.ts';
	import { submitVehicleReports } from '#lib/report/submitVehicleReports.ts';
	import { numberVehicleMailsPerRecipient } from '#lib/report/vehicleMailNumbering.ts';
	import {
		buttonDestructive,
		buttonPrimary,
		buttonSecondary,
		buttonTextDestructive,
		rowAction
	} from '#lib/ui/buttonStyles.ts';
	import { createEmptyForm, createEmptyVehicle } from '#lib/validation/emptyForm.ts';
	import {
		findFirstErrorTarget,
		LEGAL_DECLARATION_ELEMENT_ID,
		vehicleBlockElementId,
		type ErrorTarget
	} from '#lib/validation/fieldOrder.ts';
	import {
		formatMissingCount,
		keepCheckedVehicleErrors,
		listFormIssues,
		listVehicleOverview,
		isLegalDeclarationChecked,
		selectCheckedIssues,
		type VehicleOverviewEntry
	} from '#lib/validation/missingFields.ts';
	import { ChevronRight, TriangleAlert } from '@lucide/svelte';
	import {
		findRequiredLegalDeclarations,
		keepLegalDeclarationConfirmation
	} from '#lib/config/resolveCity.ts';
	import Checkbox from './Checkbox.svelte';
	import FieldError from './FieldError.svelte';
	import {
		isFormValid,
		MAX_PHOTOS_PER_VEHICLE,
		validateProfileFields,
		validateReportForm,
		type FormErrors,
		type PhotoEntry,
		type ReportFormData,
		type VehicleEntry
	} from '#lib/validation/formSchema.ts';
	import { tick } from 'svelte';
	import { provideErrorReveal } from '#lib/validation/errorReveal.ts';
	import { provideSubmitAttempt } from '#lib/validation/submitAttempt.ts';
	import { MediaQuery } from 'svelte/reactivity';
	import { fly } from 'svelte/transition';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import FineBreakdown from './FineBreakdown.svelte';
	import SubmitConfirmDialog from './SubmitConfirmDialog.svelte';
	import DraftResumeBanner from './DraftResumeBanner.svelte';
	import PhotoPool from './PhotoPool.svelte';
	import ProfileCard from './ProfileCard.svelte';
	import VehicleBlock from './VehicleBlock.svelte';
	import VehicleOverview from './VehicleOverview.svelte';

	interface Props {
		/** Empfänger je Stadt und Modus; jedes Fahrzeug geht an die Stadt seines Tatorts. */
		recipientEmails: RecipientEmails;
		senderEmail: string;
	}

	let { recipientEmails, senderEmail }: Props = $props();

	/** Empfänger einer Stadt im aktuellen Modus; liest den Modus reaktiv mit. */
	const recipientEmailFor = (cityId: CityId) =>
		findRecipientEmail(recipientEmails, cityId, appMode.current);

	const profileStore = createProfileStore();

	let form = $state<ReportFormData>(createEmptyForm());
	// Jedes Fahrzeug ist eine eigene Anzeige: Hier werden die Schätzungen addiert.
	const vehicleFineEstimates = $derived(
		form.vehicles.map((vehicle) => estimateFees(estimateVehicleFine(vehicle, INCIDENT_TYPES)))
	);
	const vehicleIds = $derived(form.vehicles.map((vehicle) => vehicle.id));
	/** Nummer der Mail je Fahrzeug unter den Mails an dieselbe Bußgeldstelle, wie sie der Versand vergibt. */
	const mailNumbering = $derived(numberVehicleMailsPerRecipient(form.vehicles, recipientEmailFor));
	// Die Bestätigung gehört zur Belehrung einer Stadt: Geht kein Fahrzeug mehr dorthin, entfällt sie.
	$effect(() => {
		const stillConfirmed = keepLegalDeclarationConfirmation(
			form.legalDeclarationConfirmed,
			form.vehicles
		);
		if (stillConfirmed !== form.legalDeclarationConfirmed) {
			form.legalDeclarationConfirmed = stillConfirmed;
		}
	});
	let errors = $state<FormErrors>({});
	let photosCardElement = $state<HTMLDivElement | undefined>(undefined);
	let photoProgress = $state<PhotoQueueProgress | null>(null);
	const photoProcessing = $derived(photoProgress !== null);
	let photoProcessingError = $state<string | null>(null);
	/** Bricht die laufende Foto-Verarbeitung ab, sobald das Formular zurückgesetzt wird. */
	let photoQueueAbort: AbortController | undefined;
	/**
	 * Gilt für die aktuelle Meldung: Eine neue Meldung (`startNewReport`: Zurücksetzen, Entfernen des
	 * letzten Vorfalls, vollständiger Versand) und das Verlassen der Seite brechen ihn ab, damit eine
	 * noch laufende Adresssuche nichts mehr in das Formular schreibt.
	 */
	let formSessionAbort = new AbortController();
	/**
	 * Zählt neu begonnene Meldungen (`startNewReport`: Zurücksetzen, Entfernen des letzten
	 * Vorfalls, vollständiger Versand). Der Foto-Bereich wird damit neu aufgebaut und vergisst
	 * Hinweise der vorigen Meldung.
	 */
	let formSessionCount = $state(0);
	/** Fahrzeug-ids mit laufender Adresssuche; verhindert parallele Suchen für dieselbe Karte. */
	// Bewusst nicht reaktiv: Nur die Suche selbst liest den Wert, keine Anzeige hängt daran.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const vehiclesResolvingAddress = new Set<string>();
	let vehicleGeocodeWarnings = $state<Record<string, string>>({});
	/** Fahrzeug-id -> `true`, wenn die Karte zugeklappt ist; fehlende Einträge gelten als offen. */
	let collapsedVehicles = $state<Record<string, boolean>>({});
	/** Fahrzeug-id -> PLZ-Stand und Wechsel-Hinweis der Bußgeldstelle; überlebt den Neuaufbau der Karten. */
	let citySwitches = $state<Record<string, CitySwitchState>>({});
	/** Angaben, die beim Fortsetzen des Entwurfs entfernt wurden und neu gewählt werden müssen. */
	let resumeNotices = $state<ResumeNotice[]>([]);
	// Ein Hinweis entfällt, sobald der Melder die betroffene Angabe neu gesetzt hat, und bleibt
	// dann weg, auch wenn die Angabe später wieder den alten Stand hat.
	$effect(() => {
		const pending = findPendingResumeNotices(resumeNotices, form.vehicles);
		if (pending.length !== resumeNotices.length) resumeNotices = pending;
	});
	let sendError = $state<string | null>(null);
	let sendResults = $state<VehicleSendResult[]>([]);
	let submitting = $state(false);
	let isEditingProfile = $state(true);
	let formReady = $state(false);
	/**
	 * `pending`: Ein gespeicherter Entwurf wartet auf die Entscheidung des Nutzers und bleibt bis
	 * dahin unangetastet; `active`: Formular in Benutzung, Autosave aktiv.
	 */
	let draftStatus = $state<'loading' | 'pending' | 'active'>('loading');
	let pendingDraft = $state.raw<LoadedDraft | undefined>(undefined);
	let discardDialog = $state<HTMLDialogElement | undefined>(undefined);
	let resetDialog = $state<HTMLDialogElement | undefined>(undefined);
	let removePhotoDialog = $state<HTMLDialogElement | undefined>(undefined);
	/** Foto, dessen Entfernen gerade bestätigt werden soll. */
	let photoToRemove = $state.raw<PhotoEntry | null>(null);
	let successDialog = $state<HTMLDialogElement | undefined>(undefined);
	let submitConfirmDialog = $state<HTMLDialogElement | undefined>(undefined);
	let successCount = $state(0);

	/** Kurzer Grund, warum „Absenden“ und „Zurücksetzen“ gerade gesperrt sind; sonst `null`. */
	const actionsDisabledReason = $derived.by(() => {
		if (draftStatus === 'pending') {
			return 'Bitte zuerst entscheiden, ob du den Entwurf fortsetzen oder verwerfen möchtest.';
		}
		if (photoProcessing) return 'Fotos werden noch verarbeitet …';
		return null;
	});

	/** Absenden löst gerade nichts aus: Formular lädt, Entwurf offen, Versand oder Fotos laufen. */
	const isSubmitBlocked = $derived(
		!formReady || draftStatus === 'pending' || submitting || photoProcessing
	);

	/** Live-Prüfung des Formulars; Grundlage für Statuszeile und Vorfall-Übersicht. */
	const liveErrors = $derived(formReady ? validateReportForm(form) : undefined);
	/** Alle fehlenden Angaben, live; Grundlage für die Statuszeile. */
	const formIssues = $derived(liveErrors ? listFormIssues(liveErrors, vehicleIds) : []);
	/**
	 * Vorfälle, die beim letzten Absende-Versuch schon bestanden; `null`, solange es keinen Versuch
	 * gab. Erst danach erscheint die Statuszeile.
	 */
	let checkedVehicleIds = $state<ReadonlySet<string> | null>(null);
	/**
	 * Fehlende Angaben, wie sie Statuszeile und Absende-Knopf zeigen: Vor dem ersten
	 * Absende-Versuch keine, damit ein frisches Formular nicht schon mit Warnungen startet; danach
	 * live, außer für Vorfälle, die erst nach dem Versuch entstanden sind.
	 */
	const shownIssues = $derived(
		checkedVehicleIds ? selectCheckedIssues(formIssues, form.vehicles, checkedVehicleIds) : []
	);

	// Profilfelder zeigen ihre Fehler nach dem ersten Absende-Versuch live; Vorfälle überschreiben
	// das für ihre eigenen Felder mit ihrem Stand.
	provideSubmitAttempt({
		get attempted() {
			return checkedVehicleIds !== null;
		}
	});

	let errorRevealCount = $state(0);
	provideErrorReveal({
		get requestCount() {
			return errorRevealCount;
		}
	});

	/** Belehrungen der Städte, an die die Vorfälle gehen; leer, wenn keine Stadt eine verlangt. */
	const requiredLegalDeclarations = $derived(findRequiredLegalDeclarations(form.vehicles));
	// Wie die übrigen Felder erst nach dem Absende-Versuch, dann live.
	// Und nur, wenn ein geprüfter Vorfall die Belehrung verlangt: Ein später hinzugekommener
	// Vorfall startet ohne Warnungen.
	const shownLegalDeclarationError = $derived(
		checkedVehicleIds && isLegalDeclarationChecked(form.vehicles, checkedVehicleIds)
			? liveErrors?.legalDeclarationConfirmed
			: undefined
	);

	/** Stand je Vorfall für die Übersicht in der Desktop-Zusammenfassung. */
	const vehicleOverview = $derived(
		liveErrors ? listVehicleOverview(liveErrors, form.vehicles, checkedVehicleIds ?? new Set()) : []
	);

	// Entspricht dem Tailwind-Breakpoint `lg`: Ab dort steht neben der Arbeitsspalte eine
	// Zusammenfassung mit Absender, Übersicht und Aktionen. Es wird immer nur eine Anordnung
	// gerendert, damit jedes Element einmal im DOM steht und die Tab-Reihenfolge der sichtbaren folgt.
	const isDesktop = new MediaQuery('min-width: 64rem');

	// Die fixierte Aktionsleiste meldet ihre Höhe an die Seite: body-Padding hält Inhalt und Footer
	// darüber frei, scroll-padding-bottom hält fokussierte Felder sichtbar (beides layout.css). In
	// der Zusammenfassung brauchen die Aktionen keinen Platz am Seitenende.
	let actionBarHeight = $state(0);
	// In der Zusammenfassung kleben die Aktionen an deren unterem Rand, damit „Absenden“ auch bei
	// vielen Vorfällen sichtbar bleibt; scroll-padding in gleicher Höhe hält fokussierte Zeilen der
	// Zusammenfassung darüber sichtbar.
	let summaryActionsHeight = $state(0);
	$effect(() => {
		const height = isDesktop.current ? 0 : actionBarHeight;
		document.documentElement.style.setProperty('--bar-height', `${height}px`);
		return () => document.documentElement.style.removeProperty('--bar-height');
	});

	/** Bisher gesendete Anzeigen, einmal geladen, um frühere Meldungen zum Fahrzeug zu finden. */
	let historyEntries = $state<HistoryEntry[]>([]);
	const previousReportFinder = createPreviousReportFinder();

	const loadHistoryEntries = async () => {
		try {
			historyEntries = await listEntries();
		} catch (error) {
			// Ohne Historie entfällt nur der Hinweis auf frühere Meldungen.
			console.error('Historie konnte nicht für den Wiederholungshinweis geladen werden', error);
		}
	};
	$effect(() => void loadHistoryEntries());

	// Profil und Entwurf laden gemeinsam, bevor irgendetwas vom Formular gerendert wird (s.
	// formReady-Gate im Markup) — sonst blitzt „Deine Angaben“ erst leer im Bearbeiten-Modus auf
	// und schaltet dann auf den Lese-Modus um.
	$effect(() => {
		(async () => {
			try {
				const [, draft] = await Promise.all([profileStore.load(), getDraft()]);
				const profile = profileStore.value;
				if (!form.firstName) form.firstName = profile.firstName;
				if (!form.lastName) form.lastName = profile.lastName;
				if (!form.addressStreet) form.addressStreet = profile.addressStreet;
				if (!form.addressPostcode) form.addressPostcode = profile.addressPostcode;
				if (!form.addressCity) form.addressCity = profile.addressCity;
				if (!form.email) form.email = profile.email;
				if (!form.phone) form.phone = profile.phone;

				const profileErrors = validateProfileFields(form);
				if (Object.keys(profileErrors).length === 0) isEditingProfile = false;

				pendingDraft = draft;
			} catch (error) {
				// Ein defekter/inkompatibler Alt-Entwurf darf das Formular nie dauerhaft im
				// Lade-Skeleton hängen lassen — im Fehlerfall startet die App leer statt gar nicht.
				console.error('Fehler beim Laden von Profil/Entwurf:', error);
			} finally {
				draftStatus = pendingDraft ? 'pending' : 'active';
				formReady = true;
			}
		})();
	});

	/**
	 * Setzt den Fokus nach der Entscheidung über den Entwurf auf die Überschrift der Fotos: Der
	 * Hinweis samt fokussiertem Button ist dann entfernt, der Fokus fiele sonst auf `body`.
	 */
	const focusPhotoHeading = async () => {
		await tick();
		document.getElementById('photo-pool-heading')?.focus({ preventScroll: true });
	};

	/** Übernimmt den wartenden Entwurf ins Formular und stellt die Ansicht wieder her. */
	const resumeDraft = async (draft: LoadedDraft) => {
		const resumed = prepareVehiclesForResume(draft.vehicles);
		form.vehicles = resumed.vehicles;
		resumeNotices = resumed.notices;
		form.photos = draft.photos;
		collapsedVehicles = Object.fromEntries(
			draft.ui.collapsedVehicleIds.map((vehicleId) => [vehicleId, true])
		);
		citySwitches = {};
		vehicleGeocodeWarnings = draft.ui.geocodeWarnings;
		pendingDraft = undefined;
		draftStatus = 'active';
		// Erst nach dem Rendern der Karten ist die Seite wieder so hoch wie beim Speichern.
		await focusPhotoHeading();
		if (draft.ui.scrollY > 0) window.scrollTo({ top: draft.ui.scrollY, behavior: 'instant' });
	};

	/** Öffnet die Rückfrage vor dem Verwerfen des Entwurfs, weil dabei die Fotos gelöscht werden. */
	const openDiscardDialog = () => discardDialog?.showModal();

	/** Löscht den wartenden Entwurf und startet mit leerem Formular. */
	const confirmDiscard = async () => {
		discardDialog?.close();
		triggerHaptic('warning');
		try {
			await clearDraft();
		} catch (error) {
			console.error('Fehler beim Löschen des Entwurfs:', error);
		}
		pendingDraft = undefined;
		draftStatus = 'active';
		await focusPhotoHeading();
	};

	/**
	 * Baut den zu speichernden Entwurf aus dem aktuellen Formularstand; `null`, wenn das Formular
	 * leer ist und der Entwurf damit entfällt.
	 */
	const buildDraftSnapshot = (): DraftFormData | null => {
		if (form.vehicles.length === 0 && form.photos.length === 0) return null;
		// $state-Proxys sind nicht structured-clone-fähig (IndexedDB wirft sonst "could not be
		// cloned") — daher als reine Snapshots speichern.
		return {
			vehicles: $state.snapshot(form.vehicles),
			photos: $state.snapshot(form.photos),
			ui: {
				collapsedVehicleIds: form.vehicles
					.map((vehicle) => vehicle.id)
					.filter((vehicleId) => collapsedVehicles[vehicleId]),
				// Beim Speichern gelesen statt per Scroll-Listener mitgeführt: Der Wert ist nur beim
				// Schreiben nötig.
				scrollY: window.scrollY,
				geocodeWarnings: $state.snapshot(vehicleGeocodeWarnings)
			}
		};
	};

	const autosave = createDraftAutosave({
		delayMs: DRAFT_AUTOSAVE_DELAY_MS,
		write: async (snapshot) => {
			if (snapshot) await saveDraft(snapshot);
			else await clearDraft();
		}
	});

	// Solange der Entwurf nicht geladen ist oder auf die Entscheidung des Nutzers wartet, darf nichts
	// geschrieben oder gelöscht werden, sonst überschriebe der leere Ausgangszustand ihn.
	$effect(() => autosave.setEnabled(formReady && draftStatus === 'active'));

	// Debounced Autosave des Entwurfs in die IndexedDB — überlebt ein Schließen von Tab/PWA
	// mitten im Ausfüllen.
	$effect(() => {
		if (!formReady || draftStatus !== 'active') return;
		// Erzwingt das Tracking aller verschachtelten Felder; der Snapshot selbst entsteht erst
		// beim Schreiben und enthält damit den jüngsten Stand.
		JSON.stringify(form.vehicles);
		JSON.stringify(collapsedVehicles);
		JSON.stringify(vehicleGeocodeWarnings);
		void form.photos.length;

		autosave.schedule(buildDraftSnapshot);
	});

	/** Hat der Nutzer „Deine Angaben“ geändert, ohne dass sie schon im Profil gespeichert sind? */
	const hasUnsavedProfileChanges = () => {
		const stored = profileStore.value;
		return (
			form.firstName !== stored.firstName ||
			form.lastName !== stored.lastName ||
			form.addressStreet !== stored.addressStreet ||
			form.addressPostcode !== stored.addressPostcode ||
			form.addressCity !== stored.addressCity ||
			form.email !== stored.email ||
			form.phone !== stored.phone
		);
	};

	/** Sichert Entwurf und angefangene Profileingaben, bevor die Seite in den Hintergrund geht. */
	const persistBeforeLeaving = () => {
		void autosave.flush();
		// Profilfelder speichern sonst erst beim Verlassen eines Feldes; ein Tab-Wechsel mitten in
		// der Eingabe löst kein Blur aus.
		if (isEditingProfile && hasUnsavedProfileChanges()) {
			saveProfileFields().catch((error) =>
				console.error('Fehler beim Speichern des Profils:', error)
			);
		}
	};

	$effect(() => {
		if (!formReady) return;
		const onVisibilityChange = () => {
			if (document.visibilityState === 'hidden') persistBeforeLeaving();
		};
		window.addEventListener('pagehide', persistBeforeLeaving);
		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			window.removeEventListener('pagehide', persistBeforeLeaving);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});

	// Beim Verlassen der Seite (z.B. Wechsel zur Historie) bleibt die letzte Eingabe erhalten.
	$effect(() => () => void autosave.flush());

	// Beim Verlassen der Seite endet auch die Foto-Verarbeitung, damit keine Einträge in ein
	// nicht mehr vorhandenes Formular fallen.
	$effect(() => () => {
		photoQueueAbort?.abort();
		formSessionAbort.abort();
	});

	/** Übernimmt die aktuellen „Deine Angaben“-Felder in das dauerhaft gespeicherte Profil. */
	const saveProfileFields = async () => {
		await profileStore.save({
			firstName: form.firstName,
			lastName: form.lastName,
			addressStreet: form.addressStreet,
			addressPostcode: form.addressPostcode,
			addressCity: form.addressCity,
			email: form.email,
			phone: form.phone
		});
	};

	let usageCounts = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const vehicle of form.vehicles) {
			for (const photoId of vehicle.photoIds) counts[photoId] = (counts[photoId] ?? 0) + 1;
		}
		return counts;
	});

	/** Löst das GPS eines Fotos per Reverse-Geocoding in eine Adresse auf. */
	const resolvePhotoAddress = async (photo: PhotoEntry) => {
		// Ergebnis liegt am Pool-Eintrag, damit eine Mehrfachzuordnung zu Fahrzeugen keinen
		// erneuten Netzwerkaufruf auslöst.
		if (photo.resolvedAddress !== undefined) return photo.resolvedAddress;
		if (!photo.gps) return null;
		const address = await fetchAddress(photo.gps.lat, photo.gps.lon);
		photo.resolvedAddress = address;
		return address;
	};

	/**
	 * Befüllt Datum/Uhrzeit/Tatort eines Fahrzeugs aus dem EXIF eines ihm zugeordneten Fotos —
	 * überschreibt nie bereits vorhandene (auch manuell eingegebene) Werte.
	 */
	const applyPhotoExifToVehicle = async (vehicle: VehicleEntry, photoId: string) => {
		const photo = form.photos.find((p) => p.id === photoId);
		if (!photo) return;

		if (photo.date) vehicle.date ||= photo.date;
		if (photo.time) vehicle.time ||= photo.time;

		if (vehicle.locationStreet.trim() && vehicle.locationCity.trim()) return;
		if (vehiclesResolvingAddress.has(vehicle.id)) return;
		if (!photo.gps) {
			vehicleGeocodeWarnings = {
				...vehicleGeocodeWarnings,
				[vehicle.id]: PHOTO_WARNINGS.noGps
			};
			return;
		}

		// Beim Start gelesen: Ein Zurücksetzen während der Suche ersetzt den Controller.
		const signal = formSessionAbort.signal;
		vehiclesResolvingAddress.add(vehicle.id);
		let address: Awaited<ReturnType<typeof resolvePhotoAddress>>;
		try {
			address = await resolvePhotoAddress(photo);
		} finally {
			vehiclesResolvingAddress.delete(vehicle.id);
		}
		if (signal.aborted) return;
		applyAddressSuggestion(vehicle, address ?? {}, false);

		if (!address?.street || !address?.city) {
			vehicleGeocodeWarnings = {
				...vehicleGeocodeWarnings,
				[vehicle.id]: PHOTO_WARNINGS.incompleteAddress
			};
			vehicle.notes = appendCoordinatesNote(vehicle.notes, photo.gps);
		}
	};

	/** Startet die EXIF-Übernahme, ohne auf die Adresssuche zu warten. */
	// Die Adresssuche geht übers Netzwerk; abgewartet hielte sie die Foto-Warteschlange und deren
	// Fortschrittsanzeige an, bis die Antwort da ist.
	const startPhotoExifApplication = (vehicle: VehicleEntry, photoId: string) => {
		applyPhotoExifToVehicle(vehicle, photoId).catch((error: unknown) =>
			console.error('Fehler beim Übernehmen der Fotodaten:', error)
		);
	};

	/** Nimmt einen verarbeiteten Eintrag in den Pool auf und ordnet ihn — soweit eindeutig — zu. */
	const addPhotoEntry = (entry: PhotoEntry) => {
		form.photos = [...form.photos, entry];
		errors = { ...errors, photos: undefined };

		const assignment = decideAutoAssignment({
			vehicleCount: form.vehicles.length,
			firstVehiclePhotoCount: form.vehicles[0]?.photoIds.length ?? 0,
			maxPhotosPerVehicle: MAX_PHOTOS_PER_VEHICLE
		});

		if (assignment === 'create-vehicle') {
			// Erstes Foto: legt die erste Fahrzeug-Karte an, die bis dahin nicht existiert.
			const vehicle = createEmptyVehicle();
			vehicle.photoIds = [entry.id];
			form.vehicles = [vehicle];
			// Nach der Zuweisung ist form.vehicles[0] die reaktive Proxy-Version — die lokale
			// `vehicle`-Referenz bleibt roh, Mutationen darauf würden vom UI nicht bemerkt.
			startPhotoExifApplication(form.vehicles[0], entry.id);
		} else if (assignment === 'append-first') {
			form.vehicles[0].photoIds = [...form.vehicles[0].photoIds, entry.id];
			startPhotoExifApplication(form.vehicles[0], entry.id);
		}
	};

	/**
	 * Verarbeitet alle ausgewählten Dateien nacheinander, legt sie im Pool ab und meldet
	 * gescheiterte Dateien gesammelt.
	 */
	const onAddFiles = async (files: File[]) => {
		photoProcessingError = null;
		const abort = new AbortController();
		photoQueueAbort = abort;
		try {
			const { failed } = await processPhotoQueue(files, {
				process: createPhotoEntry,
				onEntry: addPhotoEntry,
				onProgress: (progress) => (photoProgress = progress),
				signal: abort.signal
			});
			// Nach einem Abbruch gehören die Fehlschläge zu einem verworfenen Formularstand.
			if (abort.signal.aborted) return;
			if (failed.length > 0) {
				// Bei genau einer Datei ist deren konkrete Meldung (z.B. HEIC-Hinweis) hilfreicher.
				photoProcessingError =
					files.length === 1
						? failed[0].message
						: `${failed.length} von ${files.length} Fotos konnten nicht verarbeitet werden: ${failed
								.map((failure) => failure.fileName)
								.join(', ')}`;
			}
		} finally {
			photoProgress = null;
		}
	};

	/**
	 * Entfernt ein Foto aus dem Pool. Ist es einem Fahrzeug zugeordnet, fragt zuerst ein Dialog
	 * nach: Das Foto wäre sonst samt Zuordnung verloren. Nicht zugeordnete Fotos lassen sich
	 * jederzeit erneut hinzufügen und gehen deshalb ohne Rückfrage.
	 */
	const onRemovePhoto = (photoId: string) => {
		if (!usageCounts[photoId]) {
			removePhoto(photoId);
			return;
		}
		photoToRemove = form.photos.find((photo) => photo.id === photoId) ?? null;
		removePhotoDialog?.showModal();
	};

	/** Führt das bestätigte Entfernen des Fotos aus. */
	const confirmRemovePhoto = () => {
		const photo = photoToRemove;
		removePhotoDialog?.close();
		if (photo) removePhoto(photo.id);
	};

	/** Entfernt ein Foto aus dem Pool und aus der Auswahl aller Fahrzeuge. */
	const removePhoto = (photoId: string) => {
		form.photos = form.photos.filter((photo) => photo.id !== photoId);
		for (const vehicle of form.vehicles) {
			vehicle.photoIds = vehicle.photoIds.filter((id) => id !== photoId);
		}
	};

	/**
	 * Ersetzt ein Foto im Pool durch eine bearbeitete Fassung mit eigener id und übernimmt sie in
	 * die Auswahl aller Fahrzeuge, die das alte Foto enthielten.
	 */
	const replacePhoto = (previousPhotoId: string, replacement: PhotoEntry) => {
		form.photos = form.photos.map((photo) => (photo.id === previousPhotoId ? replacement : photo));
		for (const vehicle of form.vehicles) {
			vehicle.photoIds = vehicle.photoIds.map((id) =>
				id === previousPhotoId ? replacement.id : id
			);
		}
	};

	/** Hängt eine leere Fahrzeug-Karte an und scrollt sie in den sichtbaren Bereich. */
	const addVehicle = async () => {
		const entry = createEmptyVehicle();
		form.vehicles = [...form.vehicles, entry];
		await tick();
		document
			.getElementById(vehicleBlockElementId(entry.id))
			?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
	};

	/** Verwirft Zuklapp- und Hinweis-Zustände von Karten, die es nicht mehr gibt. */
	const pruneVehicleViewState = () => {
		const keepKnownVehicles = <Value,>(states: Record<string, Value>) =>
			Object.fromEntries(
				Object.entries(states).filter(([vehicleId]) => vehicleIds.includes(vehicleId))
			);
		collapsedVehicles = keepKnownVehicles(collapsedVehicles);
		citySwitches = keepKnownVehicles(citySwitches);
	};

	/**
	 * Beginnt eine neue Meldung: Laufende Foto-Verarbeitung und Adresssuchen enden, Fehler und
	 * Absende-Versuch sind vergessen, die Bestätigung der Belehrung gilt nur für eine Meldung und
	 * der Foto-Bereich wird neu aufgebaut. Übrige Formularfelder, Profil und Entwurf bleiben Sache
	 * des Aufrufers.
	 */
	const startNewReport = () => {
		photoQueueAbort?.abort();
		formSessionAbort.abort();
		formSessionAbort = new AbortController();
		formSessionCount += 1;
		vehiclesResolvingAddress.clear();
		errors = {};
		checkedVehicleIds = null;
		photoProcessingError = null;
		photoProgress = null;
		resumeNotices = [];
		form.legalDeclarationConfirmed = false;
	};

	/**
	 * Entfernt eine Fahrzeug-Karte. Mit der letzten verschwinden auch die Fotos und ein
	 * Versandfehler: Vorfälle entstehen aus Fotos, und ohne Vorfall hätten beide kein Ziel mehr.
	 * Der Fokus geht danach auf die Fotos (letzter Vorfall) oder auf den Nachbarn der Karte.
	 */
	const removeVehicle = async (id: string) => {
		const removedIndex = form.vehicles.findIndex((vehicle) => vehicle.id === id);
		form.vehicles = form.vehicles.filter((vehicle) => vehicle.id !== id);
		vehicleGeocodeWarnings = pruneWarnings(vehicleGeocodeWarnings, form.vehicles);
		const isLastVehicle = form.vehicles.length === 0;
		if (isLastVehicle) {
			startNewReport();
			form.photos = [];
			sendError = null;
			sendResults = [];
		}
		pruneVehicleViewState();
		// errors.vehicles hängt an der Fahrzeug-POSITION, nicht an der id (s. VehicleBlock
		// errors={errors.vehicles?.[index]}) — ohne Neuindizierung verschieben sich die Fehler
		// auf die verbleibenden Fahrzeuge.
		if (removedIndex !== -1 && errors.vehicles) {
			errors = {
				...errors,
				vehicles: errors.vehicles.filter((_, index) => index !== removedIndex)
			};
		}
		// Der Fokus lag auf dem entfernten Knopf; ohne neues Ziel fiele er auf `body`.
		if (isLastVehicle) {
			await focusPhotoHeading();
			return;
		}
		const neighbor = form.vehicles[Math.min(Math.max(removedIndex, 0), form.vehicles.length - 1)];
		await tick();
		document.getElementById(vehicleBlockElementId(neighbor.id))?.focus({ preventScroll: true });
	};

	/**
	 * Setzt das komplette Formular inkl. „Deine Angaben“ zurück, lässt das gespeicherte Profil
	 * aber unangetastet (bleibt für die nächste Anzeige als Autofill erhalten).
	 */
	const resetAll = async () => {
		startNewReport();
		form = createEmptyForm();
		vehicleGeocodeWarnings = {};
		collapsedVehicles = {};
		citySwitches = {};
		sendError = null;
		sendResults = [];
		submitting = false;
		isEditingProfile = true;
		try {
			// Ein ausstehender Autosave würde den gelöschten Entwurf sonst wieder anlegen.
			autosave.cancel();
			await autosave.whenIdle();
			await clearDraft();
		} catch (error) {
			console.error('Fehler beim Löschen des Entwurfs:', error);
		}
	};

	/** Öffnet die Rückfrage vor dem Zurücksetzen des gesamten Formulars. */
	const openResetDialog = () => resetDialog?.showModal();

	/** Führt das bestätigte Zurücksetzen aus. */
	const confirmReset = async () => {
		resetDialog?.close();
		triggerHaptic('warning');
		await resetAll();
	};

	/** Schließt die Erfolgsmeldung nach einem Versand. */
	const closeSuccessDialog = () => successDialog?.close();

	/**
	 * Fokussiert nach einem gescheiterten Absenden das erste fehlerhafte Feld — Bildschirmleser
	 * erfahren so direkt, welches Feld zu korrigieren ist, statt nur einen visuellen Scroll zu
	 * bekommen. Bei mehreren Fehlern gewinnt das visuell oberste Feld.
	 */
	const focusFirstError = async (formErrors: FormErrors) => {
		await tick();
		const target = findFirstErrorTarget(formErrors, vehicleIds);
		if (target) await focusErrorTarget(target);
	};

	/** Scrollt zu einem fehlerhaften Feld und fokussiert es, auch aus Statuszeile und Übersicht. */
	const focusErrorTarget = async (target: ErrorTarget) => {
		if (target.type === 'photos') {
			photosCardElement?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
		} else if (target.type === 'formField') {
			document.getElementById(target.elementId)?.focus();
		} else if (target.type === 'profileField') {
			// Im Lesemodus gibt es die Profilfelder nicht; erst aufklappen, dann fokussieren.
			if (!isEditingProfile) {
				isEditingProfile = true;
				await tick();
			}
			document.getElementById(target.elementId)?.focus();
		} else {
			let field = document.getElementById(target.fieldElementId);
			// Ein zugeklappter Abschnitt hängt seine Felder aus; die eingeblendeten Fehler und die
			// Aufklapp-Aufforderung öffnen ihn.
			if (!field) {
				errors = keepCheckedVehicleErrors(
					validateReportForm(form),
					vehicleIds,
					checkedVehicleIds ?? new Set()
				);
				errorRevealCount += 1;
				await tick();
				field = document.getElementById(target.fieldElementId);
			}
			if (field) {
				field.focus();
			} else {
				document
					.getElementById(target.blockElementId)
					?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
			}
		}
	};

	const preventFileNavigation = (event: DragEvent) => {
		if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
	};

	/** Springt aus der Übersicht zur ersten fehlenden Angabe eines Vorfalls oder zum Vorfall selbst. */
	const jumpToVehicle = (entry: VehicleOverviewEntry) => {
		// Vor dem Absende-Versuch führt die Übersicht nur zum Vorfall, nicht zu seinen Lücken.
		if (entry.isChecked && entry.firstIssue) {
			return focusErrorTarget(entry.firstIssue);
		}
		const block = document.getElementById(vehicleBlockElementId(entry.vehicleId));
		block?.focus({ preventScroll: true });
		block?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
	};

	/**
	 * Validiert das Formular und öffnet die Rückfrage vor dem Versand. Erfolgreiche Fahrzeuge
	 * fallen nach dem Versand aus dem Formular, fehlgeschlagene bleiben für einen erneuten
	 * Versuch stehen.
	 */
	const onSubmit = async (event: SubmitEvent) => {
		event.preventDefault();
		if (isSubmitBlocked) return;
		errors = validateReportForm(form);
		// Bleibt auch bei gültigem Formular gesetzt: Wer die Rückfrage abbricht und weiter
		// bearbeitet, sieht neue Lücken sofort.
		checkedVehicleIds = new Set(vehicleIds);
		if (!isFormValid(errors)) {
			await focusFirstError(errors);
			return;
		}
		submitConfirmDialog?.showModal();
	};

	/** Versendet nach bestätigter Rückfrage eine eigene Anzeige pro Fahrzeug. */
	const sendReports = async () => {
		submitting = true;
		sendError = null;
		sendResults = [];

		// Der Modus gilt für den ganzen Versand: Wechselt er währenddessen, gehen alle Fahrzeuge
		// weiter an Empfänger und Modus vom Start.
		const mode = appMode.current;

		try {
			await saveProfileFields();

			const results = await submitVehicleReports({
				form,
				mode,
				send: sendVehicleReport,
				saveHistoryEntry: addEntry,
				createId: () => crypto.randomUUID(),
				now: Date.now,
				recipientEmailFor: (cityId) => findRecipientEmail(recipientEmails, cityId, mode),
				// Die beim Öffnen geladene Historie: Meldungen dieses Versands zählen nicht mit.
				findPreviousReports: (plate, country) =>
					previousReportFinder.find(historyEntries, plate, country)
			});

			sendResults = results;
			await loadHistoryEntries();

			const failedCount = results.filter((r) => !r.ok).length;
			if (failedCount === results.length) {
				sendError = describeNothingSent(results);
				return;
			}

			triggerHaptic('success');
			if (failedCount === 0) {
				successCount = results.length;
				successDialog?.showModal();
			}
			const succeededIds = new Set(results.filter((r) => r.ok).map((r) => r.vehicleId));
			// Verpixelt versendete Fotos lassen sich nicht mehr zurücknehmen; ihre Originale sollen
			// nicht länger als nötig auf dem Gerät liegen.
			form.photos = discardPhotoOriginals(
				form.photos,
				photoIdsToDiscardAfterSend(form.vehicles, succeededIds)
			);
			form.vehicles = form.vehicles.filter((vehicle) => !succeededIds.has(vehicle.id));

			if (form.vehicles.length === 0) {
				startNewReport();
				form = { ...form, photos: [], vehicles: [] };
			}
			pruneVehicleViewState();
			vehicleGeocodeWarnings = pruneWarnings(vehicleGeocodeWarnings, form.vehicles);
			// Ersetzt einen ausstehenden Autosave und schreibt sofort: Ein leeres Formular löscht
			// den Entwurf, sonst bleibt der Rest für den erneuten Versuch gespeichert.
			autosave.schedule(buildDraftSnapshot);
			await autosave.flush();
		} finally {
			submitting = false;
		}
	};
</script>

{#snippet alerts()}
	<!-- Die Live-Region steht dauerhaft im DOM, nur ihr Inhalt wechselt; leer belegt sie keinen Platz. -->
	<div role="status" class="empty:sr-only">
		{#if resumeNotices.length > 0}
			<ul
				class="flex list-none flex-col gap-1 rounded-group bg-warning-bg px-4 py-3 font-medium text-warning-fg"
			>
				{#each resumeNotices as notice (`${notice.vehicleId}-${notice.field}-${notice.message}`)}
					<li>{describeResumeNotice(notice, form.vehicles)}</li>
				{/each}
			</ul>
		{/if}
	</div>
	{#if sendError}
		<p
			role="alert"
			transition:fly={{ y: -8, duration: transitionDuration(200) }}
			class="rounded-group border-control border-error-fg bg-error-bg px-4 py-3 font-medium text-error-fg"
		>
			{sendError}
		</p>
	{:else if sendResults.length > 0 && !sendResults.every((r) => r.ok)}
		<p
			role="alert"
			transition:fly={{ y: -8, duration: transitionDuration(200) }}
			class="rounded-group bg-warning-bg px-4 py-3 font-medium text-warning-fg"
		>
			{describePartialSend(sendResults)}
		</p>
	{/if}
{/snippet}

{#snippet profileSection()}
	{#if !formReady}
		<div class="mt-7 group-inset p-4">
			<p role="status" class="sr-only">Formular wird geladen…</p>
			<div aria-hidden="true">
				<div class="h-4 w-32 animate-pulse rounded bg-border motion-reduce:animate-none"></div>
				<div
					class="mt-4 h-4 w-full animate-pulse rounded bg-border motion-reduce:animate-none"
				></div>
				<div
					class="mt-2 h-4 w-2/3 animate-pulse rounded bg-border motion-reduce:animate-none"
				></div>
			</div>
		</div>
	{:else}
		<ProfileCard
			bind:form
			bind:errors
			bind:isEditing={isEditingProfile}
			onPersist={saveProfileFields}
		/>
	{/if}
{/snippet}

{#snippet draftBanner(draft: LoadedDraft)}
	<DraftResumeBanner
		savedAt={draft.savedAt}
		vehicleCount={draft.vehicles.length}
		photoCount={draft.photos.length}
		onResume={() => resumeDraft(draft)}
		onDiscard={openDiscardDialog}
	/>
{/snippet}

{#snippet photosSection()}
	<div bind:this={photosCardElement}>
		{#key formSessionCount}
			<PhotoPool
				photos={form.photos}
				{usageCounts}
				error={errors.photos}
				processingError={photoProcessingError}
				progress={photoProgress}
				maxPhotosPerVehicle={MAX_PHOTOS_PER_VEHICLE}
				{onAddFiles}
				onRemove={onRemovePhoto}
			/>
		{/key}
	</div>
{/snippet}

{#snippet vehicleList()}
	<div class="flex flex-col gap-10">
		{#each form.vehicles as vehicle, index (vehicle.id)}
			<div
				id={vehicleBlockElementId(vehicle.id)}
				tabindex="-1"
				class="rounded-group outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary-600"
			>
				<VehicleBlock
					bind:vehicle={form.vehicles[index]}
					{index}
					total={form.vehicles.length}
					mailNumbering={mailNumbering.get(vehicle.id)}
					errors={errors.vehicles?.[index]}
					checked={checkedVehicleIds?.has(vehicle.id) ?? false}
					pool={form.photos}
					incidentTypes={INCIDENT_TYPES}
					maxPhotos={MAX_PHOTOS_PER_VEHICLE}
					geocodeWarning={vehicleGeocodeWarnings[vehicle.id]}
					profile={{
						firstName: form.firstName,
						lastName: form.lastName,
						addressStreet: form.addressStreet,
						addressPostcode: form.addressPostcode,
						addressCity: form.addressCity,
						email: form.email,
						phone: form.phone
					}}
					{recipientEmailFor}
					bind:citySwitch={citySwitches[vehicle.id]}
					onCitySelected={() =>
						(resumeNotices = dismissResumeNotices(resumeNotices, vehicle.id, 'cityId'))}
					{historyEntries}
					{previousReportFinder}
					bind:open={
						() => !collapsedVehicles[vehicle.id],
						(isOpen) => (collapsedVehicles[vehicle.id] = !isOpen)
					}
					onRemove={() => removeVehicle(vehicle.id)}
					onPhotoToggled={(photoId, selected) => {
						if (selected) startPhotoExifApplication(vehicle, photoId);
					}}
					onPhotoReplaced={replacePhoto}
				/>
			</div>
		{/each}
	</div>
{/snippet}

{#snippet addVehicleButton()}
	<div class="group-inset">
		<button type="button" onclick={addVehicle} class={rowAction}>
			+ Weiteres Fahrzeug hinzufügen
		</button>
	</div>
{/snippet}

{#snippet legalDeclarationSection()}
	{#if requiredLegalDeclarations.length > 0}
		<section aria-labelledby="legal-declaration-heading">
			<h2 id="legal-declaration-heading" class="section-header">Belehrung</h2>
			<div class="group-inset p-4">
				<div id="legal-declaration-text" class="flex flex-col gap-3 text-lg text-ink">
					{#each requiredLegalDeclarations as declaration (declaration.cityLabel)}
						<p>
							<span class="font-semibold">Bußgeldstelle {declaration.cityLabel}:</span>
							{declaration.text}
						</p>
					{/each}
				</div>
				<label class="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-lg text-ink">
					<Checkbox
						id={LEGAL_DECLARATION_ELEMENT_ID}
						name={LEGAL_DECLARATION_ELEMENT_ID}
						required
						aria-required="true"
						aria-invalid={Boolean(shownLegalDeclarationError)}
						aria-describedby={shownLegalDeclarationError
							? `legal-declaration-text ${LEGAL_DECLARATION_ELEMENT_ID}-error`
							: 'legal-declaration-text'}
						bind:checked={form.legalDeclarationConfirmed}
					/>
					Ich habe die Belehrung gelesen und bestätige sie.
				</label>
				{#if shownLegalDeclarationError}
					<FieldError
						id="{LEGAL_DECLARATION_ELEMENT_ID}-error"
						message={shownLegalDeclarationError}
					/>
				{/if}
			</div>
		</section>
	{/if}
{/snippet}

{#snippet totalCost()}
	{#if form.vehicles.length > 1 && vehicleFineEstimates.some(Boolean)}
		<section aria-labelledby="total-fine-heading" class="mb-4">
			<h2 id="total-fine-heading" class="section-header">Geschätzte Kosten aller Vorfälle</h2>
			<FineBreakdown
				class="group-inset px-4 py-3"
				estimate={sumFineEstimatesWithFees(vehicleFineEstimates)}
				fineLabel="Bußgelder"
			>
				{#snippet disclaimer()}
					<a href="{resolve('/faq')}#bussgeld" class="text-base text-ink-muted underline">
						(ohne Gewähr)
					</a>
				{/snippet}
			</FineBreakdown>
		</section>
	{/if}
{/snippet}

<!-- Statuszeile (Sperrgrund oder fehlende Angaben) über den Aktionen. -->
{#snippet actions()}
	{#if actionsDisabledReason}
		<p id="form-actions-disabled-reason" class="mb-2 px-1 text-base text-warning-fg">
			{actionsDisabledReason}
		</p>
	{:else if shownIssues.length > 0}
		<button
			type="button"
			id="form-missing-fields"
			onclick={() => focusErrorTarget(shownIssues[0].target)}
			class="mb-1 flex min-h-11 w-full items-center gap-2 px-1 text-left text-base font-medium text-warning-fg"
		>
			<TriangleAlert class="size-4.5 shrink-0" aria-hidden="true" />
			<span class="flex-1">{formatMissingCount(shownIssues.length)}</span>
			<span class="font-semibold">Anzeigen</span>
			<ChevronRight class="size-4 shrink-0" aria-hidden="true" />
			<span class="sr-only">. Zuerst: {shownIssues[0].message}</span>
		</button>
	{/if}
	<div class="flex items-center gap-3">
		<button
			type="button"
			onclick={openResetDialog}
			disabled={!formReady || draftStatus === 'pending' || photoProcessing}
			aria-describedby={actionsDisabledReason ? 'form-actions-disabled-reason' : undefined}
			class="flex {buttonTextDestructive} disabled:cursor-not-allowed disabled:opacity-50"
		>
			Zurücksetzen
		</button>
		<!-- aria-disabled statt disabled: Der Button bleibt fokussierbar und erklärt per
		     aria-describedby, was fehlt; ein Klick löst die Fehlerführung aus. -->
		<button
			type="submit"
			aria-disabled={isSubmitBlocked || shownIssues.length > 0}
			aria-describedby={actionsDisabledReason
				? 'form-actions-disabled-reason'
				: shownIssues.length > 0
					? 'form-missing-fields'
					: undefined}
			class="flex flex-1 {buttonPrimary}"
		>
			{submitting ? 'Wird gesendet…' : 'Absenden'}
		</button>
	</div>
{/snippet}

<!-- Daneben abgelegte Dateien öffnete der Browser sonst selbst und verließe damit das Formular;
     das gilt auch, solange der Foto-Bereich noch nicht da ist (Entwurfs-Hinweis, Laden). -->
<svelte:window ondragover={preventFileNavigation} ondrop={preventFileNavigation} />

<!-- novalidate: Die Prüfung übernimmt validateReportForm mit eigenen Meldungen und Sprungzielen;
     die Browser-Blasen würden sonst vor der eigenen Fehlerführung erscheinen. -->
{#if isDesktop.current}
	<form
		onsubmit={onSubmit}
		novalidate
		class="grid grid-cols-[minmax(0,1fr)_18rem] items-start gap-8 xl:grid-cols-[minmax(0,1fr)_21rem] xl:gap-10"
	>
		<!-- Arbeitsspalte zuerst im DOM, damit die Tab-Reihenfolge der sichtbaren folgt. -->
		<div class="flex min-w-0 flex-col gap-9">
			{@render alerts()}
			{#if !formReady || isEditingProfile}
				{@render profileSection()}
			{/if}
			{#if pendingDraft}
				{@render draftBanner(pendingDraft)}
			{:else if formReady}
				{@render photosSection()}
				<!-- Ohne Vorfall führt die Ablagefläche weiter; ein „Weiteres Fahrzeug“ gibt es erst danach. -->
				{#if form.vehicles.length > 0}
					{@render vehicleList()}
					{@render addVehicleButton()}
					{@render legalDeclarationSection()}
				{/if}
			{/if}
		</div>

		<!-- Zusammenfassung: bleibt beim Scrollen stehen und scrollt nur in sich, wenn sie höher
		     als der sichtbare Bereich wird; das Padding hält Fokusringe sichtbar. -->
		<aside
			aria-label="Zusammenfassung"
			style:scroll-padding-bottom="{summaryActionsHeight}px"
			class="sticky top-header -mx-0.5 flex max-h-[calc(100dvh-var(--spacing-header)-1rem-var(--install-banner-height))] flex-col gap-6 overflow-y-auto px-0.5 pt-0.5 *:shrink-0"
		>
			{#if formReady && !isEditingProfile}
				{@render profileSection()}
			{/if}
			{#if formReady && !pendingDraft}
				<VehicleOverview entries={vehicleOverview} onSelect={jumpToVehicle} />
			{/if}
			{@render totalCost()}
			<div
				bind:clientHeight={summaryActionsHeight}
				class="sticky bottom-0 mt-auto bg-grouped-background pt-3 pb-4"
			>
				{@render actions()}
				{#if appMode.current === 'demo'}
					<p class="mt-3 px-1 text-sm text-ink-muted">
						Im Demo-Modus geht die Anzeige nur an eine Test-Adresse, nicht an die Bußgeldstelle.
					</p>
				{/if}
			</div>
		</aside>
	</form>
{:else}
	<form onsubmit={onSubmit} novalidate class="flex flex-col gap-7">
		{@render alerts()}
		{@render profileSection()}
		{#if pendingDraft}
			{@render draftBanner(pendingDraft)}
		{:else if formReady}
			{@render photosSection()}
			<div class="flex flex-col gap-7">
				{@render vehicleList()}
				{@render addVehicleButton()}
			</div>
			{@render legalDeclarationSection()}
		{/if}
		{@render totalCost()}

		<!-- Fixierte Aktionsleiste am unteren Rand, bei sichtbarem Installationshinweis direkt darüber.
		     Sie gleitet so lange wie der Hinweis; Bewegungsreduktion greift per CSS, weil der Wert schon
		     serverseitig gerendert wird. -->
		<div
			bind:clientHeight={actionBarHeight}
			style:transition-duration="{INSTALL_BANNER_TRANSITION_MS}ms"
			class="fixed inset-x-0 bottom-(--install-banner-height) z-30 border-t-hairline border-bar-hairline bar-material pt-3 pb-bar-bottom transition-[bottom,padding-bottom] ease-out motion-reduce:transition-none"
		>
			<div class="page-container">
				{@render actions()}
			</div>
		</div>
	</form>
{/if}

<SubmitConfirmDialog
	bind:dialog={submitConfirmDialog}
	vehicles={form.vehicles}
	incidentTypes={INCIDENT_TYPES}
	recipients={listReportRecipients(form.vehicles, recipientEmailFor)}
	citiesWithoutRecipient={listCitiesWithoutRecipient(form.vehicles, recipientEmailFor)}
	mode={appMode.current}
	onConfirm={sendReports}
/>

<ConfirmDialog
	bind:dialog={resetDialog}
	titleId="reset-form-dialog-title"
	title="Formular komplett zurücksetzen?"
>
	<p class="mt-1 text-lg text-ink-muted">
		„Deine Angaben“, alle Fotos und Fahrzeuge/Vorgänge werden unwiderruflich gelöscht. Dein
		gespeichertes Profil bleibt für die nächste Anzeige erhalten.
	</p>
	{#snippet actions()}
		<button type="button" onclick={() => resetDialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirmReset} class="flex-1 {buttonDestructive}">
			Zurücksetzen
		</button>
	{/snippet}
</ConfirmDialog>

<ConfirmDialog
	bind:dialog={removePhotoDialog}
	titleId="remove-photo-dialog-title"
	title="Foto entfernen?"
	onclose={() => (photoToRemove = null)}
>
	<p class="mt-1 text-lg text-ink-muted">
		{photoToRemove?.fileName ?? 'Das Foto'} wird aus der Auswahl aller Fahrzeuge/Vorgänge und aus der
		Anzeige entfernt.
	</p>
	{#snippet actions()}
		<button
			type="button"
			onclick={() => removePhotoDialog?.close()}
			class="flex-1 {buttonSecondary}"
		>
			Abbrechen
		</button>
		<button type="button" onclick={confirmRemovePhoto} class="flex-1 {buttonDestructive}">
			Entfernen
		</button>
	{/snippet}
</ConfirmDialog>

<ConfirmDialog
	bind:dialog={discardDialog}
	titleId="discard-draft-dialog-title"
	title="Entwurf verwerfen?"
>
	<p class="mt-1 text-lg text-ink-muted">
		Alle Fotos und Fahrzeuge/Vorgänge dieses Entwurfs werden unwiderruflich gelöscht.
	</p>
	{#snippet actions()}
		<button type="button" onclick={() => discardDialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirmDiscard} class="flex-1 {buttonDestructive}">
			Verwerfen
		</button>
	{/snippet}
</ConfirmDialog>

<ConfirmDialog
	bind:dialog={successDialog}
	titleId="success-dialog-title"
	title={successCount > 1
		? `Alle ${successCount} Anzeigen erfolgreich versendet`
		: 'Anzeige erfolgreich versendet'}
	desktopMaxWidthClass="sm:max-w-lg"
>
	<p class="mt-1 text-lg text-ink-muted">
		Du erhältst eine Kopie per E-Mail von <strong class="font-semibold text-ink">
			{senderEmail}
		</strong>. Falls sie nicht im Posteingang ankommt, prüfe bei Bedarf auch deinen Spam-Ordner. Die
		Anzeige liegt außerdem in deiner Historie.
	</p>
	{#snippet actions()}
		<button type="button" onclick={closeSuccessDialog} class="flex-1 {buttonSecondary}">
			Schließen
		</button>
		<a href={resolve('/historie')} class="flex-1 text-center {buttonPrimary}">Zur Historie</a>
	{/snippet}
</ConfirmDialog>

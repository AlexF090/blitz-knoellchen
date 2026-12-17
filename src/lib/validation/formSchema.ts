import type { GeocodeAddress } from '#lib/geocode/geocodeAddress.ts';
import { findParkingOnlyIncidentTypes, INCIDENT_TYPES } from '#lib/config/cities.ts';
import {
	findCityById,
	findCityByPostcode,
	findRequiredLegalDeclarations,
	SUPPORTED_CITY_NAMES
} from '#lib/config/resolveCity.ts';
import { ENDANGERED_PERSON_OPTIONS, IMPAIRMENT_OPTIONS } from '#lib/config/impactOptions.ts';
import { VEHICLE_TYPES } from '#lib/config/vehicleTypes.ts';
import { UNKNOWN_VEHICLE_MAKE } from '#lib/config/vehicleMakes.ts';
import { ISO_DATE_PATTERN, TIME_OF_DAY_PATTERN } from '#lib/validation/dateTimePatterns.ts';
import { joinGermanList } from '#lib/format/joinGermanList.ts';
import { LICENSE_PLATE_COUNTRY_PATTERN } from '#lib/config/licensePlateCountries.ts';

/**
 * Meldungen für leere Pflichtangaben. Am Feld steht davon nur „erforderlich“; die volle Meldung
 * lesen Screenreader vor, und Statuszeile und Sprunglisten nennen sie.
 */
export const REQUIRED_MESSAGES = {
	photos: 'Mindestens ein Foto ist erforderlich.',
	vehiclePhotos: 'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.',
	firstName: 'Vorname ist erforderlich.',
	lastName: 'Nachname ist erforderlich.',
	street: 'Straße ist erforderlich.',
	postcode: 'Postleitzahl ist erforderlich.',
	city: 'Ort ist erforderlich.',
	email: 'E-Mail-Adresse ist erforderlich.',
	date: 'Datum ist erforderlich.',
	time: 'Uhrzeit ist erforderlich.',
	endTime: 'Bis-Uhrzeit ist erforderlich (Mindestparkzeit 4 Minuten).',
	licensePlate: 'Bitte Kennzeichen angeben.',
	vehicleType: 'Bitte Fahrzeugart auswählen.',
	make: `Bitte Marke wählen (oder „${UNKNOWN_VEHICLE_MAKE}“).`,
	color: 'Farbe ist erforderlich (z. B. „hell"/„dunkel", falls unbekannt).',
	incidentTypes: 'Mindestens eine Verstoßart ist erforderlich.',
	endangeredPersonsNote: 'Bitte beschreibe kurz, wer gefährdet wurde.',
	legalDeclarationConfirmed: 'Bitte bestätige die Belehrung.'
} as const;

/** Meldung für einen Tatort außerhalb aller Städte, an deren Bußgeldstelle die App meldet. */
export const UNSUPPORTED_LOCATION_MESSAGE = `Anzeigen sind nur für ${SUPPORTED_CITY_NAMES} möglich. Liegt der Tatort am Stadtrand, wähle unten die Bußgeldstelle aus.`;

const REQUIRED_MESSAGE_SET = new Set<string>(Object.values(REQUIRED_MESSAGES));

/** Meldet die Meldung eine leere Pflichtangabe (statt eines ungültigen Werts)? */
export const isRequiredMessage = (message: string): boolean => REQUIRED_MESSAGE_SET.has(message);

/** Ein verarbeitetes Beweisfoto samt der aus ihm gelesenen Aufnahmedaten. */
export interface PhotoEntry {
	id: string;
	blob: Blob;
	fileName: string;
	gps: { lat: number; lon: number } | null;
	date: string | null;
	time: string | null;
	// Cache des Reverse-Geocoding-Ergebnisses: undefined = noch nicht versucht,
	// null = versucht, aber fehlgeschlagen/unvollständig.
	resolvedAddress?: GeocodeAddress | null;
	/**
	 * Unverpixelte Fassung eines verpixelten Fotos. Sie bleibt nur lokal im Entwurf, bis die
	 * Anzeige abgesendet ist, und wird nie versendet.
	 */
	original?: PhotoOriginal;
}

/** Ein Foto vor dem ersten Verpixeln, mit seiner damaligen id. */
export interface PhotoOriginal {
	id: string;
	blob: Blob;
}

/** Höchstzahl Fotos, die einem einzelnen Fahrzeug zugeordnet werden dürfen. */
export const MAX_PHOTOS_PER_VEHICLE = 3;

/** Höchstlänge eines Freitextfelds pro Fahrzeug (Notizen, Angaben zu gefährdeten Personen). */
export const MAX_FREE_TEXT_LENGTH = 2000;

/** Ein angezeigtes Fahrzeug mit Tatzeit, Tatort und gewählten Verstoßarten. */
export interface VehicleEntry {
	id: string;
	photoIds: string[];
	licensePlate: string;
	// Nationalitätszeichen des Kennzeichens (z. B. "D"), im Original-Formular ein eigenes Feld
	// neben dem Kennzeichen — Textfeld mit 1 bis 3 Buchstaben, leer bedeutet Deutschland.
	licensePlateCountry: string;
	// Leer = noch nicht gewählt, wie bei incidentTypeIds ein Pflichtfeld ohne Default (das
	// Original-Formular hat hier ebenfalls keine Vorauswahl).
	vehicleType: string;
	make: string;
	color: string;
	incidentTypeIds: string[];
	notes?: string;
	// Optionale Angaben, die die Anzeige stützen; ids stammen aus IMPAIRMENT_OPTIONS bzw.
	// ENDANGERED_PERSON_OPTIONS, die Notiz ergänzt die Personengruppen als Freitext.
	impairmentIds: string[];
	endangeredPersonIds: string[];
	endangeredPersonsNote?: string;
	date: string;
	time: string;
	// 'parkverstoss' erfordert endTime mit Mindestparkzeit 4 Min., 'halteverstoss' nur `time`.
	timeMode: 'halteverstoss' | 'parkverstoss';
	endTime?: string;
	locationStreet: string;
	locationHouseNumber?: string;
	locationPostcode: string;
	locationCity: string;
	/**
	 * Manuell gewählte Stadt, an deren Bußgeldstelle die Anzeige geht. Fehlt sie (Auswahl
	 * „Automatisch“), gilt die Stadt der Tatort-PLZ (s. `resolveVehicleCity`).
	 */
	cityId?: string;
	/**
	 * Opt-in: frühere Anzeigen gegen dasselbe Fahrzeug in der Meldung nennen. Fehlt in älteren
	 * Entwürfen (= false). Die genannten Meldungen werden nicht hier gespeichert, sondern beim
	 * Erzeugen von Vorschau und E-Mail aus der Historie ermittelt.
	 */
	mentionPreviousReports?: boolean;
}

/**
 * Die Beschreibung gefährdeter Personen, die tatsächlich zählt: nur solange mindestens eine
 * Personengruppe gewählt ist. Beim Abwählen bleibt der Text im Entwurf stehen, damit er beim
 * erneuten Anhaken nicht verloren ist, geht aber in keine Anzeige, Vorschau oder Historie ein.
 */
export const effectiveEndangeredPersonsNote = (
	vehicle: Pick<VehicleEntry, 'endangeredPersonIds' | 'endangeredPersonsNote'>
): string | undefined =>
	vehicle.endangeredPersonIds.length > 0 ? vehicle.endangeredPersonsNote : undefined;

/** Fehlermeldungen je Feld eines Fahrzeugs; fehlende Schlüssel bedeuten „gültig". */
export type VehicleErrors = Partial<
	Record<
		| 'licensePlateCountry'
		| 'licensePlate'
		| 'vehicleType'
		| 'make'
		| 'color'
		| 'incidentTypeIds'
		| 'impairmentIds'
		| 'endangeredPersonIds'
		| 'endangeredPersonsNote'
		| 'notes'
		| 'timeMode'
		| 'date'
		| 'time'
		| 'endTime'
		| 'locationStreet'
		| 'locationPostcode'
		| 'locationCity'
		| 'cityId',
		string
	>
> & {
	photoIds?: string;
};

/** Der vollständige Stand des Anzeigen-Formulars: Melderprofil, Foto-Pool und Fahrzeuge. */
export interface ReportFormData {
	firstName: string;
	lastName: string;
	addressStreet: string;
	addressPostcode: string;
	addressCity: string;
	email: string;
	phone?: string;
	photos: PhotoEntry[];
	vehicles: VehicleEntry[];
	/**
	 * Bestätigung der Belehrung, die eine Stadt verlangt (s. `City.legalDeclaration`). Sie wird nicht im Entwurf gespeichert, jede
	 * Anzeige wird neu bestätigt.
	 */
	legalDeclarationConfirmed: boolean;
}

/** Fehlermeldungen des gesamten Formulars; `vehicles` ist positionsgleich zu ReportFormData. */
export type FormErrors = Partial<
	Record<keyof Omit<ReportFormData, 'photos' | 'vehicles'>, string>
> & {
	photos?: string;
	vehicles?: VehicleErrors[];
};

/** Nur die Melderfelder des Formulars, ohne Fotos und Fahrzeuge. */
export type ProfileFields = Pick<
	ReportFormData,
	'firstName' | 'lastName' | 'addressStreet' | 'addressPostcode' | 'addressCity' | 'email' | 'phone'
>;

/** Fehlermeldungen je Melderfeld. */
export type ProfileErrors = Partial<Record<keyof ProfileFields, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POSTCODE_PATTERN = /^\d{5}$/;
/** Prüft, ob ein Straßen-Freitextfeld auf eine Hausnummer endet („Musterstraße 12a"). */
// Straße + Hausnummer sind ein einziges Feld; die Hausnummer ist eine Zahl, optional gefolgt
// von einem einzelnen Buchstaben.
export const HOUSE_NUMBER_SUFFIX_PATTERN = /\d+\s?[a-zA-ZäöüÄÖÜ]?$/;
// Deutsches Kennzeichenschema: 1-3 Buchstaben (Kreis/Stadt), 1-2 Buchstaben
// (Erkennungsnummer), 1-4 Ziffern, optional "E"/"H". Capture-Gruppen füttern
// normalizeLicensePlate() (kanonisches Stadt-Köln-Format, s. dort). Kreis-Kürzel ist "lazy",
// damit bei fehlendem Trennzeichen (z. B. "KAB1234") die Buchstabenkombination korrekt lang
// statt das Kürzel gierig lang gelesen wird.
const LICENSE_PLATE_PATTERN = /^([A-ZÄÖÜ]{1,3}?)[\s-]?([A-ZÄÖÜ]{1,2})[\s-]?(\d{1,4})\s?(E|H)?$/i;

const isValidCalendarDate = (value: string): boolean => {
	if (!ISO_DATE_PATTERN.test(value)) return false;
	const [year, month, day] = value.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
};

const toMinutes = (time: string): number => {
	const [hours, minutes] = time.split(':').map(Number);
	return hours * 60 + minutes;
};

/**
 * Gilt das Land als Deutschland? Das sind das Nationalitätszeichen „D“, der ISO-Code „DE“ (ohne
 * Beachtung von Groß-/Kleinschreibung) und ein leeres Feld.
 */
// Leer bedeutet Deutschland (Fallback „D“ in der E-Mail); Prüfung und kanonisches Format gelten
// deshalb auch dann.
export const isGermanLicensePlateCountry = (country: string): boolean =>
	['', 'D', 'DE'].includes(country.trim().toUpperCase());

/**
 * Formt eine flexibel getippte Eingabe („K AB 1234", „KAB1234") in das von der Stadt Köln
 * geforderte kanonische Format („K-AB1234"). Nicht-parsbare oder ausländische Eingaben werden
 * fail-safe nur getrimmt und großgeschrieben zurückgegeben.
 */
export const normalizeLicensePlate = (value: string, country: string): string => {
	const trimmed = value.trim();
	if (!isGermanLicensePlateCountry(country)) return trimmed.toUpperCase();
	const match = LICENSE_PLATE_PATTERN.exec(trimmed);
	if (!match) return trimmed.toUpperCase();
	const [, district, letters, digits, suffix] = match;
	return `${district.toUpperCase()}-${letters.toUpperCase()}${digits}${(suffix ?? '').toUpperCase()}`;
};

/** Prüft die Foto-Zuordnung eines Fahrzeugs gegen den Foto-Pool der Anzeige. */
const validatePhotoAssignment = (
	vehicle: VehicleEntry,
	photos: PhotoEntry[]
): Pick<VehicleErrors, 'photoIds'> => {
	if (vehicle.photoIds.length === 0) {
		return { photoIds: REQUIRED_MESSAGES.vehiclePhotos };
	}
	if (vehicle.photoIds.length > MAX_PHOTOS_PER_VEHICLE) {
		return { photoIds: `Maximal ${MAX_PHOTOS_PER_VEHICLE} Fotos pro Fahrzeug.` };
	}
	if (vehicle.photoIds.some((id) => !photos.some((photo) => photo.id === id))) {
		return { photoIds: 'Ungültige Foto-Zuordnung.' };
	}
	return {};
};

/** Prüft die Eingabefelder eines Fahrzeugs, ohne Foto-Zuordnung (dafür braucht es den Foto-Pool). */
export const validateVehicleFields = (vehicle: VehicleEntry): VehicleErrors => {
	const errors: VehicleErrors = {};

	const country = vehicle.licensePlateCountry.trim().toUpperCase();
	// Leer bedeutet Deutschland (Fallback „D“ in der E-Mail).
	if (country && !LICENSE_PLATE_COUNTRY_PATTERN.test(country)) {
		errors.licensePlateCountry = 'Länderkennzeichen: 1 bis 3 Buchstaben (z. B. D, NL, CH).';
	}
	if (!vehicle.licensePlate.trim()) {
		errors.licensePlate = REQUIRED_MESSAGES.licensePlate;
	} else if (
		isGermanLicensePlateCountry(vehicle.licensePlateCountry) &&
		!LICENSE_PLATE_PATTERN.test(vehicle.licensePlate.trim())
	) {
		errors.licensePlate = 'Kennzeichen wirkt ungültig (z.B. K-AB 1234).';
	}
	if (
		!vehicle.vehicleType.trim() ||
		!VEHICLE_TYPES.includes(vehicle.vehicleType.trim() as (typeof VEHICLE_TYPES)[number])
	) {
		errors.vehicleType = REQUIRED_MESSAGES.vehicleType;
	}
	if (!vehicle.make.trim()) errors.make = REQUIRED_MESSAGES.make;
	if (!vehicle.color.trim()) errors.color = REQUIRED_MESSAGES.color;
	if (vehicle.incidentTypeIds.length === 0) {
		errors.incidentTypeIds = REQUIRED_MESSAGES.incidentTypes;
	} else if (vehicle.incidentTypeIds.some((id) => !INCIDENT_TYPES.some((type) => type.id === id))) {
		// Gültig sind nur auswählbare Verstoßarten; auch veraltete Ids gehören nicht dazu.
		errors.incidentTypeIds = 'Unbekannte Verstoßart.';
	}
	if (vehicle.impairmentIds.some((id) => !IMPAIRMENT_OPTIONS.some((option) => option.id === id)))
		errors.impairmentIds = 'Unbekannte Angabe zur Behinderung.';
	if (
		vehicle.endangeredPersonIds.some(
			(id) => !ENDANGERED_PERSON_OPTIONS.some((option) => option.id === id)
		)
	)
		errors.endangeredPersonIds = 'Unbekannte Personengruppe.';
	// Ohne gewählte Personengruppe ist das Feld deaktiviert: Der Text bleibt stehen, wird aber
	// weder geprüft noch gesendet (effectiveEndangeredPersonsNote).
	if (vehicle.endangeredPersonIds.length > 0) {
		const note = vehicle.endangeredPersonsNote ?? '';
		if (!note.trim()) errors.endangeredPersonsNote = REQUIRED_MESSAGES.endangeredPersonsNote;
		else if (note.length > MAX_FREE_TEXT_LENGTH)
			errors.endangeredPersonsNote = `Höchstens ${MAX_FREE_TEXT_LENGTH} Zeichen.`;
	}
	if ((vehicle.notes?.length ?? 0) > MAX_FREE_TEXT_LENGTH)
		errors.notes = `Höchstens ${MAX_FREE_TEXT_LENGTH} Zeichen.`;

	// Wo nur das Parken verboten ist, ist kurzes Halten erlaubt: Ohne Zeitraum gäbe es nichts
	// anzuzeigen.
	const parkingOnlyTypes = findParkingOnlyIncidentTypes(vehicle.incidentTypeIds);
	if (vehicle.timeMode === 'halteverstoss' && parkingOnlyTypes.length > 0) {
		const labels = joinGermanList(parkingOnlyTypes.map((type) => `„${type.label}“`));
		errors.timeMode = `${labels} ${parkingOnlyTypes.length === 1 ? 'ist' : 'sind'} nur als Parkverstoß anzeigbar: Bitte „Parkverstoß“ mit Zeitraum wählen.`;
	}

	if (!vehicle.date.trim()) {
		errors.date = REQUIRED_MESSAGES.date;
	} else if (!isValidCalendarDate(vehicle.date.trim())) {
		errors.date = 'Datum ist ungültig.';
	} else if (vehicle.date.trim() > new Date().toISOString().slice(0, 10)) {
		errors.date = 'Datum darf nicht in der Zukunft liegen.';
	}
	if (!vehicle.time.trim()) {
		errors.time = REQUIRED_MESSAGES.time;
	} else if (!TIME_OF_DAY_PATTERN.test(vehicle.time.trim())) {
		errors.time = 'Uhrzeit ist ungültig.';
	}

	if (vehicle.timeMode === 'parkverstoss') {
		const endTime = vehicle.endTime?.trim();
		if (!endTime) {
			errors.endTime = REQUIRED_MESSAGES.endTime;
		} else if (!TIME_OF_DAY_PATTERN.test(endTime)) {
			errors.endTime = 'Bis-Uhrzeit ist ungültig.';
		} else if (!errors.time) {
			const diff = toMinutes(endTime) - toMinutes(vehicle.time.trim());
			if (diff <= 0) {
				errors.endTime = 'Bis-Uhrzeit muss nach der Von-Uhrzeit liegen.';
			} else if (diff < 4) {
				errors.endTime =
					'Für einen Parkverstoß ist eine Mindestparkzeit von 4 Minuten erforderlich.';
			}
		}
	}

	if (!vehicle.locationStreet.trim()) errors.locationStreet = REQUIRED_MESSAGES.street;
	if (!vehicle.locationPostcode.trim()) {
		errors.locationPostcode = REQUIRED_MESSAGES.postcode;
	} else if (!POSTCODE_PATTERN.test(vehicle.locationPostcode.trim())) {
		errors.locationPostcode = 'Postleitzahl muss aus 5 Ziffern bestehen.';
	}
	if (!vehicle.locationCity.trim()) errors.locationCity = REQUIRED_MESSAGES.city;

	if (vehicle.cityId) {
		if (!findCityById(vehicle.cityId)) errors.cityId = 'Diese Bußgeldstelle gibt es nicht.';
	} else if (!errors.locationPostcode && !findCityByPostcode(vehicle.locationPostcode)) {
		errors.locationPostcode = UNSUPPORTED_LOCATION_MESSAGE;
	}

	return errors;
};

/** Prüft ein einzelnes Fahrzeug samt Foto-Zuordnung gegen den Foto-Pool der Anzeige. */
export const validateVehicle = (vehicle: VehicleEntry, photos: PhotoEntry[]): VehicleErrors => ({
	...validateVehicleFields(vehicle),
	...validatePhotoAssignment(vehicle, photos)
});

/** Prüft die Melderfelder — auch einzeln aufrufbar, etwa beim Speichern des Profils. */
export const validateProfileFields = (data: ProfileFields): ProfileErrors => {
	const errors: ProfileErrors = {};

	if (!data.firstName.trim()) errors.firstName = REQUIRED_MESSAGES.firstName;
	if (!data.lastName.trim()) errors.lastName = REQUIRED_MESSAGES.lastName;
	if (!data.addressStreet.trim()) {
		errors.addressStreet = REQUIRED_MESSAGES.street;
	} else if (!HOUSE_NUMBER_SUFFIX_PATTERN.test(data.addressStreet.trim())) {
		errors.addressStreet = 'Bitte Straße mit Hausnummer angeben (z. B. „Musterstraße 12").';
	}
	if (!data.addressPostcode.trim()) {
		errors.addressPostcode = REQUIRED_MESSAGES.postcode;
	} else if (!POSTCODE_PATTERN.test(data.addressPostcode.trim())) {
		errors.addressPostcode = 'Postleitzahl muss aus 5 Ziffern bestehen.';
	}
	if (!data.addressCity.trim()) errors.addressCity = REQUIRED_MESSAGES.city;
	if (!data.email.trim()) {
		errors.email = REQUIRED_MESSAGES.email;
	} else if (!EMAIL_PATTERN.test(data.email.trim())) {
		errors.email = 'E-Mail-Adresse ist ungültig.';
	}

	return errors;
};

/** Prüft das gesamte Formular: Melderfelder, Foto-Pool, Belehrung und jedes Fahrzeug. */
export const validateReportForm = (data: ReportFormData): FormErrors => {
	const errors: FormErrors = { ...validateProfileFields(data) };

	if (data.photos.length === 0) errors.photos = REQUIRED_MESSAGES.photos;
	if (!data.legalDeclarationConfirmed && findRequiredLegalDeclarations(data.vehicles).length > 0) {
		errors.legalDeclarationConfirmed = REQUIRED_MESSAGES.legalDeclarationConfirmed;
	}

	const vehicleErrors = data.vehicles.map((vehicle) => validateVehicle(vehicle, data.photos));
	if (vehicleErrors.some((v) => Object.keys(v).length > 0)) errors.vehicles = vehicleErrors;

	return errors;
};

/** Meldet, ob ein Validierungsergebnis fehlerfrei ist. */
export const isFormValid = (errors: FormErrors): boolean => {
	return Object.keys(errors).length === 0;
};

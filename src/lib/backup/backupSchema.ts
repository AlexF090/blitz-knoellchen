import type { FineRange } from '#lib/fines/estimateFine.ts';
import type {
	HistoryEntry,
	HistoryIncident,
	HistorySentEmail,
	UserProfile
} from '#lib/history/db.ts';
import { CITY_ID_OF_ENTRIES_WITHOUT_CITY } from '#lib/config/cities.ts';
import { blobToDataUrl, dataUrlToBlob, isBase64DataUrl } from '#lib/backup/blobBase64.ts';
import { ISO_DATE_PATTERN, TIME_OF_DAY_PATTERN } from '#lib/validation/dateTimePatterns.ts';

/** Kennung, an der eine Sicherungsdatei erkannt wird. */
export const BACKUP_FORMAT = 'blitz-knoellchen-backup';
/** Aktuelle Version des Dateiformats; höhere Versionen kennt diese App-Version nicht. */
export const BACKUP_VERSION = 1;

/**
 * Ein Vorfall in der Sicherungsdatei. Die Stadt ist beim Lesen optional: Fehlt sie oder ist sie leer, gilt
 * `CITY_ID_OF_ENTRIES_WITHOUT_CITY`. Der Export schreibt sie immer.
 */
export interface SerializedHistoryIncident extends Omit<HistoryIncident, 'cityId'> {
	cityId?: string;
}

/** Ein Historie-Eintrag in der Sicherungsdatei: Vorschaubilder als Data-URLs statt Blobs. */
export interface SerializedHistoryEntry extends Omit<HistoryEntry, 'thumbnails' | 'incident'> {
	incident?: SerializedHistoryIncident;
	thumbnails: string[];
}

/** Inhalt der Sicherungsdatei. */
export interface BackupFile {
	format: typeof BACKUP_FORMAT;
	version: typeof BACKUP_VERSION;
	exportedAt: string;
	profile?: UserProfile;
	history: SerializedHistoryEntry[];
}

/** Gelesene Sicherung mit wieder zu Blobs dekodierten Vorschaubildern. */
export interface ParsedBackup {
	exportedAt: string;
	profile?: UserProfile;
	history: HistoryEntry[];
}

export type ParseBackupResult = ({ ok: true } & ParsedBackup) | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isString = (value: unknown): value is string => typeof value === 'string';

const isStringArray = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every(isString);

const isOptional = (value: unknown, check: (candidate: unknown) => boolean): boolean =>
	value === undefined || check(value);

const isFineRange = (value: unknown): value is FineRange =>
	isRecord(value) &&
	typeof value.min === 'number' &&
	typeof value.max === 'number' &&
	Number.isFinite(value.min) &&
	Number.isFinite(value.max) &&
	value.min <= value.max;

// Vorschaubilder sind Fotos; andere Medientypen würden später als Bild gerendert und kämen nie
// aus einer App-Sicherung.
const isImageDataUrl = (value: unknown): value is string =>
	isBase64DataUrl(value) && value.startsWith('data:image/');

const isUserProfile = (value: unknown): value is UserProfile =>
	isRecord(value) &&
	isString(value.firstName) &&
	isString(value.lastName) &&
	isString(value.addressStreet) &&
	isString(value.addressPostcode) &&
	isString(value.addressCity) &&
	isString(value.email) &&
	isOptional(value.phone, isString);

const isGps = (value: unknown): boolean =>
	isRecord(value) && Number.isFinite(value.lat) && Number.isFinite(value.lon);

const isIncidentLocation = (value: unknown): boolean =>
	isRecord(value) &&
	isString(value.street) &&
	isOptional(value.houseNumber, isString) &&
	isString(value.postcode) &&
	isString(value.city) &&
	isOptional(value.gps, isGps);

const isSentEmail = (value: unknown): value is HistorySentEmail =>
	isRecord(value) &&
	isString(value.recipient) &&
	(value.mode === 'demo' || value.mode === 'live') &&
	isString(value.subject) &&
	isString(value.body);

const isHistoryIncident = (value: unknown): value is SerializedHistoryIncident =>
	isRecord(value) &&
	// Eine unbekannte Stadt (z. B. aus einer neueren App-Version) bleibt erhalten: Die Historie zeigt
	// sie mit festem Text (`describeHistoryCity`), und der Rest der Sicherung bleibt nutzbar.
	isOptional(value.cityId, isString) &&
	(value.timeMode === 'halteverstoss' || value.timeMode === 'parkverstoss') &&
	isString(value.date) &&
	ISO_DATE_PATTERN.test(value.date) &&
	isString(value.time) &&
	TIME_OF_DAY_PATTERN.test(value.time) &&
	isOptional(value.endTime, (endTime) => isString(endTime) && TIME_OF_DAY_PATTERN.test(endTime)) &&
	isIncidentLocation(value.location) &&
	isString(value.licensePlateCountry) &&
	isString(value.licensePlate) &&
	isString(value.vehicleType) &&
	isString(value.make) &&
	isString(value.color) &&
	isStringArray(value.incidentTypeIds) &&
	isStringArray(value.incidentTypeLabels) &&
	isStringArray(value.impairmentIds) &&
	isStringArray(value.impairmentLabels) &&
	isStringArray(value.endangeredPersonIds) &&
	isStringArray(value.endangeredPersonLabels) &&
	isOptional(value.notes, isString) &&
	isOptional(value.endangeredPersonsNote, isString) &&
	typeof value.mentionPreviousReports === 'boolean' &&
	isSentEmail(value.email);

const isSerializedEntry = (value: unknown): value is SerializedHistoryEntry =>
	isRecord(value) &&
	isString(value.id) &&
	value.id !== '' &&
	typeof value.timestamp === 'number' &&
	Number.isFinite(value.timestamp) &&
	isString(value.firstName) &&
	isString(value.lastName) &&
	isString(value.locationAddress) &&
	isStringArray(value.incidentTypeLabels) &&
	isOptional(value.licensePlate, isString) &&
	isOptional(value.licensePlateCountry, isString) &&
	isOptional(value.vehicleType, isString) &&
	isOptional(value.make, isString) &&
	isOptional(value.color, isString) &&
	isOptional(value.notes, isString) &&
	isOptional(value.impairmentLabels, isStringArray) &&
	isOptional(value.endangeredPersonLabels, isStringArray) &&
	isOptional(value.endangeredPersonsNote, isString) &&
	isOptional(value.fineEstimate, isFineRange) &&
	isOptional(value.incident, isHistoryIncident) &&
	Array.isArray(value.thumbnails) &&
	value.thumbnails.every(isImageDataUrl);

// Jeder Vorfall im Speicher hat eine Stadt; fehlt sie in der Datei oder ist sie leer, gilt wie in
// der Datenbank-Migration die Standardstadt.
const deserializeEntry = ({ incident, ...entry }: SerializedHistoryEntry): HistoryEntry => ({
	...entry,
	...(incident
		? { incident: { ...incident, cityId: incident.cityId || CITY_ID_OF_ENTRIES_WITHOUT_CITY } }
		: {}),
	thumbnails: entry.thumbnails.map(dataUrlToBlob)
});

/** Baut den Dateiinhalt: Historie samt Vorschaubildern als Base64 und, falls vorhanden, das Profil. */
export const serializeBackup = async (
	history: HistoryEntry[],
	profile: UserProfile | undefined,
	exportedAt: Date = new Date()
): Promise<string> => {
	const serializedHistory = await Promise.all(
		history.map(async (entry) => ({
			...entry,
			thumbnails: await Promise.all(entry.thumbnails.map(blobToDataUrl))
		}))
	);
	const backup: BackupFile = {
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		exportedAt: exportedAt.toISOString(),
		...(profile ? { profile } : {}),
		history: serializedHistory
	};
	return JSON.stringify(backup);
};

/**
 * Prüft den Text einer Sicherungsdatei. Schon ein einziger fehlerhafter Eintrag lässt die
 * ganze Datei scheitern, damit nie ein Teil einer beschädigten Sicherung übernommen wird.
 */
export const parseBackup = (text: string): ParseBackupResult => {
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return { ok: false, error: 'Die Datei ist keine gültige Sicherung (kein lesbares JSON).' };
	}
	if (!isRecord(raw) || raw.format !== BACKUP_FORMAT) {
		return { ok: false, error: 'Die Datei ist keine Blitz-Knöllchen-Sicherung.' };
	}
	if (raw.version !== BACKUP_VERSION) {
		return {
			ok: false,
			error:
				'Die Sicherung hat eine unbekannte Version. Aktualisiere die App und versuche es erneut.'
		};
	}
	if (!isString(raw.exportedAt) || !Array.isArray(raw.history)) {
		return { ok: false, error: 'Die Sicherung ist unvollständig.' };
	}
	if (!raw.history.every(isSerializedEntry)) {
		return { ok: false, error: 'Die Sicherung enthält fehlerhafte Einträge.' };
	}
	if (raw.profile !== undefined && !isUserProfile(raw.profile)) {
		return { ok: false, error: 'Das Profil in der Sicherung ist fehlerhaft.' };
	}
	return {
		ok: true,
		exportedAt: raw.exportedAt,
		profile: raw.profile,
		history: raw.history.map(deserializeEntry)
	};
};

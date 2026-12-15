import type { FineRange } from '#lib/fines/estimateFine.ts';
import type { HistoryEntry, UserProfile } from '#lib/history/db.ts';
import { blobToDataUrl, dataUrlToBlob, isBase64DataUrl } from '#lib/backup/blobBase64.ts';

/** Kennung, an der eine Sicherungsdatei erkannt wird. */
export const BACKUP_FORMAT = 'blitz-knoellchen-backup';
/** Aktuelle Version des Dateiformats; höhere Versionen kennt diese App-Version nicht. */
export const BACKUP_VERSION = 1;

/** Ein Historie-Eintrag in der Sicherungsdatei: Vorschaubilder als Data-URLs statt Blobs. */
export interface SerializedHistoryEntry extends Omit<HistoryEntry, 'thumbnails'> {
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
	isRecord(value) && Number.isFinite(value.min) && Number.isFinite(value.max);

const isUserProfile = (value: unknown): value is UserProfile =>
	isRecord(value) &&
	isString(value.firstName) &&
	isString(value.lastName) &&
	isString(value.addressStreet) &&
	isString(value.addressPostcode) &&
	isString(value.addressCity) &&
	isString(value.email) &&
	isOptional(value.phone, isString);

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
	Array.isArray(value.thumbnails) &&
	value.thumbnails.every(isBase64DataUrl);

const deserializeEntry = (entry: SerializedHistoryEntry): HistoryEntry => ({
	...entry,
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

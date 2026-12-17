import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import { ENDANGERED_PERSON_OPTIONS, IMPAIRMENT_OPTIONS } from '#lib/config/impactOptions.ts';
import { findCityById } from '#lib/config/resolveCity.ts';
import type { DraftUiState, LoadedDraft } from './db';

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

// Ältere Entwürfe kennen die Felder nicht (-> leer); unbekannte oder doppelte ids fallen weg.
const knownIds = (value: unknown, allowed: { id: string }[]): string[] =>
	Array.isArray(value)
		? [...new Set(value)].filter((id): id is string => allowed.some((option) => option.id === id))
		: [];

const isValidVehicle = (value: unknown): value is VehicleEntry => {
	if (!isRecord(value)) return false;
	return (
		typeof value.id === 'string' &&
		Array.isArray(value.photoIds) &&
		value.photoIds.every((id) => typeof id === 'string') &&
		typeof value.licensePlate === 'string' &&
		typeof value.make === 'string' &&
		typeof value.color === 'string' &&
		Array.isArray(value.incidentTypeIds) &&
		typeof value.date === 'string' &&
		typeof value.time === 'string' &&
		(value.timeMode === 'halteverstoss' || value.timeMode === 'parkverstoss') &&
		typeof value.locationStreet === 'string' &&
		typeof value.locationPostcode === 'string' &&
		typeof value.locationCity === 'string'
	);
};

const isValidPhoto = (value: unknown): value is PhotoEntry => {
	if (!isRecord(value)) return false;
	return (
		typeof value.id === 'string' && value.blob instanceof Blob && typeof value.fileName === 'string'
	);
};

/**
 * Behält das Original eines Fotos nur, wenn es vollständig ist. Fehlt es oder ist es beschädigt,
 * bleibt das verpixelte Foto ohne Original gültig.
 */
const withValidOriginal = (photo: PhotoEntry): PhotoEntry => {
	// Der Typ verspricht ein gültiges Original, der Rohwert aus IndexedDB nicht.
	const { original, ...metadata }: { original?: unknown } & Omit<PhotoEntry, 'original'> = photo;
	if (
		isRecord(original) &&
		typeof original.id === 'string' &&
		original.id !== photo.id &&
		original.blob instanceof Blob
	) {
		return { ...metadata, original: { id: original.id, blob: original.blob } };
	}
	return metadata;
};

/**
 * Normalisiert die gespeicherte Oberflächen-Ansicht. Fehlende oder ungültige Teile ergeben
 * Standardwerte; Einträge zu nicht (mehr) vorhandenen Fahrzeugen fallen weg.
 */
const parseUiState = (value: unknown, vehicles: VehicleEntry[]): DraftUiState => {
	const ui = isRecord(value) ? value : {};
	const vehicleIds = new Set(vehicles.map((vehicle) => vehicle.id));

	const collapsedVehicleIds = Array.isArray(ui.collapsedVehicleIds)
		? [...new Set(ui.collapsedVehicleIds)].filter(
				(id): id is string => typeof id === 'string' && vehicleIds.has(id)
			)
		: [];
	const scrollY =
		typeof ui.scrollY === 'number' && Number.isFinite(ui.scrollY) && ui.scrollY >= 0
			? ui.scrollY
			: 0;
	const geocodeWarnings: Record<string, string> = {};
	if (isRecord(ui.geocodeWarnings)) {
		for (const [vehicleId, warning] of Object.entries(ui.geocodeWarnings)) {
			if (vehicleIds.has(vehicleId) && typeof warning === 'string') {
				geocodeWarnings[vehicleId] = warning;
			}
		}
	}
	return { collapsedVehicleIds, scrollY, geocodeWarnings };
};

/**
 * Prüft einen aus IndexedDB gelesenen Rohwert und liefert den normalisierten Entwurf.
 * Ungültige oder zu alte Entwürfe ergeben `undefined`.
 */
export const parseStoredDraft = (
	raw: unknown,
	now: number,
	maxAgeMs: number
): LoadedDraft | undefined => {
	if (!isRecord(raw)) return undefined;
	const { savedAt, vehicles, photos } = raw;

	// Ein Entwurf kann aus einer älteren App-Version mit abweichendem Schema stammen. Ungeprüft
	// übernommen gäbe das einen TypeError beim Rendering und die App hinge dauerhaft im
	// Lade-Skeleton.
	if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return undefined;
	if (!Array.isArray(vehicles) || !vehicles.every(isValidVehicle)) return undefined;
	if (!Array.isArray(photos) || !photos.every(isValidPhoto)) return undefined;
	if (now - savedAt > maxAgeMs) return undefined;

	const normalizedVehicles = vehicles.map(({ cityId, ...vehicle }) => ({
		...vehicle,
		// Eine nicht (mehr) bekannte Stadt fällt auf die Automatik über die PLZ zurück.
		...(typeof cityId === 'string' && findCityById(cityId) ? { cityId } : {}),
		impairmentIds: knownIds(vehicle.impairmentIds, IMPAIRMENT_OPTIONS),
		endangeredPersonIds: knownIds(vehicle.endangeredPersonIds, ENDANGERED_PERSON_OPTIONS),
		endangeredPersonsNote:
			typeof vehicle.endangeredPersonsNote === 'string' ? vehicle.endangeredPersonsNote : '',
		// Ältere Entwürfe kennen das Feld nicht; nur ein ausdrückliches true bleibt erhalten.
		mentionPreviousReports: vehicle.mentionPreviousReports === true
	}));

	return {
		vehicles: normalizedVehicles,
		photos: photos.map(withValidOriginal),
		ui: parseUiState(raw.ui, normalizedVehicles),
		savedAt
	};
};

/**
 * Setzt die Blobs aus dem Foto-Store wieder an die Foto-Metadaten des Entwurfs, das Original
 * eines verpixelten Fotos aus `originalId`. Ein Foto, das bereits ein Blob trägt (Entwurf im
 * alten Format mit eingebetteten Blobs), behält es.
 */
// Fehlt der Blob eines referenzierten Fotos, bleibt das Foto ohne Blob. `parseStoredDraft`
// verwirft den ganzen Entwurf dann als ungültig: Ein Entwurf mit Lücke wäre verwirrender als
// ein leerer, und die Fotos lassen sich schnell neu aufnehmen.
export const joinPhotoBlobs = (raw: unknown, blobsById: ReadonlyMap<string, Blob>): unknown => {
	if (!isRecord(raw) || !Array.isArray(raw.photos)) return raw;

	const photos = raw.photos.map((photo: unknown) => {
		if (!isRecord(photo)) return photo;
		const { originalId, ...metadata } = photo;
		const originalBlob = typeof originalId === 'string' ? blobsById.get(originalId) : undefined;
		// Ohne Blob im Store fällt nur das Original weg; das verpixelte Foto bleibt nutzbar.
		const withOriginal =
			typeof originalId === 'string' && originalBlob
				? { ...metadata, original: { id: originalId, blob: originalBlob } }
				: metadata;
		if (withOriginal.blob instanceof Blob || typeof withOriginal.id !== 'string') {
			return withOriginal;
		}
		const blob = blobsById.get(withOriginal.id);
		return blob ? { ...withOriginal, blob } : withOriginal;
	});
	return { ...raw, photos };
};

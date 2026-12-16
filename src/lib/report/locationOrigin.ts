import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';

/** Woher die Angaben im Tatort-Block stammen. */
export interface LocationOrigin {
	/** Datum und Uhrzeit entsprechen dem Aufnahmezeitpunkt des Fotos. */
	dateTimeFromPhoto: boolean;
	/** Straße, Hausnummer, PLZ und Ort entsprechen der aus den GPS-Daten ermittelten Adresse des Fotos. */
	addressFromPhoto: boolean;
}

const sameText = (value: string, photoValue: string | null | undefined): boolean =>
	Boolean(photoValue) && value.trim() === photoValue?.trim();

// Die Hausnummer fehlt in manchen Geocoding-Ergebnissen; dann zählt ein leeres Feld als übernommen.
const sameOptionalText = (
	value: string | undefined,
	photoValue: string | null | undefined
): boolean => (value ?? '').trim() === (photoValue ?? '').trim();

/**
 * Leitet ab, ob Zeitpunkt und Adresse eines Fahrzeugs aus seinem ersten zugeordneten Foto stammen,
 * ohne dafür eigenen Zustand zu speichern: Sie gelten als übernommen, solange sie den Werten des
 * Fotos entsprechen. Ändert die meldende Person einen Wert, entfällt die Herkunft.
 */
export const deriveLocationOrigin = (
	vehicle: VehicleEntry,
	photo: PhotoEntry | undefined
): LocationOrigin => {
	if (!photo) return { dateTimeFromPhoto: false, addressFromPhoto: false };
	const address = photo.resolvedAddress;
	return {
		dateTimeFromPhoto: sameText(vehicle.date, photo.date) && sameText(vehicle.time, photo.time),
		addressFromPhoto:
			Boolean(address) &&
			sameText(vehicle.locationStreet, address?.street) &&
			sameOptionalText(vehicle.locationHouseNumber, address?.houseNumber) &&
			sameText(vehicle.locationPostcode, address?.postcode) &&
			sameText(vehicle.locationCity, address?.city)
	};
};

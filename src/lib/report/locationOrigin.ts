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

/** Zustand, aus dem sich ergibt, ob der Tatort-Block von selbst zuklappt. */
export interface AutoCollapseInput {
	/** Die Angaben sind jetzt vollständig und stammen aus dem Foto. */
	isCompleteFromPhotoNow: boolean;
	/** Die Angaben waren beim vorigen Stand schon vollständig aus dem Foto. */
	wasCompleteFromPhoto: boolean;
	/** Der Block hat noch nicht von selbst zugeklappt und war beim Aufbau offen. */
	mayAutoCollapse: boolean;
	/** Der Fokus steht in einem Feld des Blocks. */
	hasFocusInside: boolean;
}

/** Ergebnis der Zuklapp-Entscheidung. */
export interface AutoCollapseDecision {
	/** Der Block soll jetzt zuklappen. */
	collapse: boolean;
	/** Die einmalige Gelegenheit zum Zuklappen ist verbraucht. */
	consumeOpportunity: boolean;
}

/**
 * Entscheidet, ob der Tatort-Block zuklappt, weil das Foto die Angaben erst nach dem Einblenden
 * vollständig übernommen hat. Der Wechsel auf „vollständig“ verbraucht die einmalige Gelegenheit
 * auch dann, wenn der Fokus das Zuklappen verhindert: Sonst klappte der Block später unter der
 * Eingabe weg.
 */
export const decideLocationAutoCollapse = (input: AutoCollapseInput): AutoCollapseDecision => {
	const becameComplete = input.isCompleteFromPhotoNow && !input.wasCompleteFromPhoto;
	if (!becameComplete || !input.mayAutoCollapse) {
		return { collapse: false, consumeOpportunity: false };
	}
	return { collapse: !input.hasFocusInside, consumeOpportunity: true };
};

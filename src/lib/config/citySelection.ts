import { findCityById, findCityByPostcode, type CityResolutionFields } from './resolveCity.ts';

/**
 * Prüft nach einer Änderung der Tatort-PLZ, ob eine manuelle Bußgeldstellen-Wahl zur Stadt der
 * PLZ passt. Weicht die Stadt der PLZ ab, gilt die Wahl als überholt: Die Funktion liefert den
 * Hinweis auf den Wechsel, und der Aufrufer setzt die Auswahl auf „automatisch“. Ohne manuelle
 * Wahl und bei einer unvollständigen oder unbekannten PLZ liefert sie `null`: Dann gibt es keine
 * Stadt, zu der die Wahl im Widerspruch stünde.
 */
export const describeCitySwitchForPostcode = ({
	locationPostcode,
	cityId
}: CityResolutionFields): string | null => {
	if (!cityId) return null;
	const postcodeCity = findCityByPostcode(locationPostcode);
	if (!postcodeCity || findCityById(cityId)?.id === postcodeCity.id) return null;
	return `Bußgeldstelle wegen der PLZ auf ${postcodeCity.label} gewechselt.`;
};

/** Zustand der Bußgeldstellen-Wahl eines Fahrzeugs, den eine PLZ-Änderung fortschreibt. */
export interface PostcodeChangeOutcome {
	/** Die PLZ, gegen die die nächste Änderung geprüft wird. */
	postcode: string;
	/** Die Bußgeldstelle nach der Änderung; `undefined` heißt „automatisch“. */
	cityId: string | undefined;
	/** Der Hinweis auf einen Wechsel; `null`, wenn keiner (mehr) gilt. */
	notice: string | null;
}

/**
 * Schreibt die Bußgeldstellen-Wahl nach einer PLZ-Änderung fort. Bleibt die PLZ gleich, ändert
 * sich nichts, auch ein stehender Hinweis bleibt: Er endet erst mit der nächsten PLZ-Änderung
 * oder wenn der Melder die Bußgeldstelle selbst wählt. Eine neue PLZ ersetzt den Hinweis; löst
 * sie einen Wechsel aus, fällt die Wahl auf „automatisch“.
 */
export const applyPostcodeChange = (
	vehicle: CityResolutionFields,
	previousPostcode: string,
	currentNotice: string | null
): PostcodeChangeOutcome => {
	if (vehicle.locationPostcode === previousPostcode) {
		return { postcode: previousPostcode, cityId: vehicle.cityId, notice: currentNotice };
	}
	const notice = describeCitySwitchForPostcode(vehicle);
	return {
		postcode: vehicle.locationPostcode,
		cityId: notice ? undefined : vehicle.cityId,
		notice
	};
};

/** Welche Meldungen das Auswahlfeld „Bußgeldstelle“ gerade zeigt. */
export interface CitySelectMessages {
	hasError: boolean;
	hasMismatchHint: boolean;
	hasSwitchNotice: boolean;
}

/**
 * Setzt `aria-describedby` des Auswahlfelds aus den sichtbaren Meldungen zusammen. Fehler und
 * Hinweise können gleichzeitig stehen; der Screenreader liest alle vor.
 */
export const describeCitySelect = (
	vehicleId: string,
	{ hasError, hasMismatchHint, hasSwitchNotice }: CitySelectMessages
): string | undefined =>
	[
		hasError ? `cityId-${vehicleId}-error` : '',
		hasMismatchHint ? `cityId-${vehicleId}-hint` : '',
		hasSwitchNotice ? `cityId-${vehicleId}-switched` : ''
	]
		.filter(Boolean)
		.join(' ') || undefined;

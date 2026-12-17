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

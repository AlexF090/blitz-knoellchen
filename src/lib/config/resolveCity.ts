import { CITIES, type City } from './cities.ts';

/** Was die Stadt eines Fahrzeugs bestimmt: Tatort-PLZ und eine optionale manuelle Auswahl. */
export interface CityResolutionFields {
	locationPostcode: string;
	/** Manuell gewählte Stadt; fehlt sie, gilt die Stadt der Tatort-PLZ. */
	cityId?: string;
}

/** Liefert die Stadt, zu deren Gebiet die PLZ gehört, oder `null` außerhalb aller Städte. */
export const findCityByPostcode = (postcode: string): City | null => {
	const normalizedPostcode = postcode.trim();
	return Object.values(CITIES).find((city) => city.postcodes.has(normalizedPostcode)) ?? null;
};

/** Liefert die Stadt per id, oder `null`, wenn es sie nicht gibt. */
export const findCityById = (cityId: string): City | null =>
	Object.hasOwn(CITIES, cityId) ? CITIES[cityId] : null;

/**
 * Bestimmt die Stadt, an deren Bußgeldstelle die Anzeige eines Fahrzeugs geht. Eine manuelle
 * Auswahl hat Vorrang vor der PLZ; eine unbekannte Auswahl ergibt `null` statt still auf die PLZ
 * zurückzufallen, weil der Melder bewusst etwas anderes gewählt hat.
 */
export const resolveVehicleCity = ({
	locationPostcode,
	cityId
}: CityResolutionFields): City | null =>
	cityId ? findCityById(cityId) : findCityByPostcode(locationPostcode);

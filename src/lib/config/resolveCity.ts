import { joinGermanList } from '#lib/format/joinGermanList.ts';
import { CITIES, type City } from './cities.ts';
import { findOwnValue } from './findOwnValue.ts';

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
export const findCityById = (cityId: string): City | null => findOwnValue<City>(CITIES, cityId);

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

/** Die Namen aller Städte als Aufzählung, z. B. „Köln, Bonn und Siegburg“. */
export const SUPPORTED_CITY_NAMES = joinGermanList(Object.values(CITIES).map((city) => city.label));

/** Eine Belehrung, die der Melder für mindestens ein Fahrzeug bestätigen muss. */
export interface RequiredLegalDeclaration {
	cityLabel: string;
	text: string;
}

/**
 * Sammelt die Belehrungen der Städte, an die die Fahrzeuge gehen, je Stadt einmal. Fahrzeuge
 * ohne zuständige Stadt tragen nichts bei; sie scheitern ohnehin an der Validierung.
 */
export const findRequiredLegalDeclarations = (
	vehicles: CityResolutionFields[]
): RequiredLegalDeclaration[] => {
	const declarations = new Map<string, RequiredLegalDeclaration>();
	for (const vehicle of vehicles) {
		const city = resolveVehicleCity(vehicle);
		if (city?.legalDeclaration) {
			declarations.set(city.id, { cityLabel: city.label, text: city.legalDeclaration });
		}
	}
	return [...declarations.values()];
};

/**
 * Gilt eine erteilte Bestätigung der Belehrung weiter? Nur solange mindestens ein Fahrzeug an
 * eine Stadt mit Belehrung geht: Entfällt die Belehrung (Fahrzeug entfernt, Stadt gewechselt),
 * ist die Bestätigung hinfällig, und eine spätere Anzeige an diese Stadt fragt neu.
 */
export const keepLegalDeclarationConfirmation = (
	confirmed: boolean,
	vehicles: CityResolutionFields[]
): boolean => confirmed && findRequiredLegalDeclarations(vehicles).length > 0;

/**
 * Hinweis, wenn die manuell gewählte Bußgeldstelle nicht zur Stadt der Tatort-PLZ passt, sonst
 * `null`. Er blockiert nicht: Am Stadtrand gehört eine Straße mitunter zu einer anderen Stadt als
 * ihre PLZ. Ohne erkannte Stadt der PLZ ist die Auswahl gerade der vorgesehene Weg, also kein Hinweis.
 */
export const describeCityOverrideMismatch = (vehicle: CityResolutionFields): string | null => {
	if (!vehicle.cityId) return null;
	const chosenCity = findCityById(vehicle.cityId);
	const postcodeCity = findCityByPostcode(vehicle.locationPostcode);
	if (!chosenCity || !postcodeCity || chosenCity.id === postcodeCity.id) return null;
	return `Die PLZ ${vehicle.locationPostcode.trim()} gehört zu ${postcodeCity.label}. Die Anzeige geht trotzdem an die Bußgeldstelle ${chosenCity.label}.`;
};

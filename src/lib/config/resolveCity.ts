import { joinGermanList } from '#lib/format/joinGermanList.ts';
import { CITIES, type City, type CityId } from './cities.ts';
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

/** Name der Bußgeldstelle für die Historie; eine unbekannte gespeicherte id zeigt festen Text statt der rohen id. */
export const describeHistoryCity = (cityId: string): string =>
	findCityById(cityId)?.label ?? 'Unbekannte Bußgeldstelle';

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

/** Die Namen aller Städte als deutsche Aufzählung mit „und“ vor der letzten Stadt. */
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
	const declarations = new Map<CityId, RequiredLegalDeclaration>();
	for (const vehicle of vehicles) {
		const city = resolveVehicleCity(vehicle);
		if (city?.legalDeclaration) {
			declarations.set(city.id, { cityLabel: city.label, text: city.legalDeclaration });
		}
	}
	return [...declarations.values()];
};

/**
 * Gilt eine erteilte Bestätigung der Belehrung weiter? Solange mindestens ein Fahrzeug an eine
 * Stadt mit Belehrung geht oder seine Stadt noch offen ist (PLZ unvollständig oder unbekannt,
 * ohne manuelle Wahl): Beim Tippen einer PLZ durchläuft sie Zwischenstände, die keine Stadt
 * ergeben, und die Bestätigung soll dabei nicht fallen. Sie entfällt erst, wenn feststeht, dass
 * kein Fahrzeug mehr an eine Stadt mit Belehrung geht (Fahrzeug entfernt, Stadt gewechselt); eine
 * spätere Anzeige an diese Stadt fragt dann neu.
 */
export const keepLegalDeclarationConfirmation = (
	confirmed: boolean,
	vehicles: CityResolutionFields[]
): boolean =>
	confirmed &&
	(vehicles.some((vehicle) => resolveVehicleCity(vehicle) === null) ||
		findRequiredLegalDeclarations(vehicles).length > 0);

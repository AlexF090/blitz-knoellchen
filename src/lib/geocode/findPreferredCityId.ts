import type { CityId } from '#lib/config/cities.ts';
import {
	findCityByPostcode,
	resolveVehicleCity,
	type CityResolutionFields
} from '#lib/config/resolveCity.ts';

/** Was über die Stadt einer Adresssuche schon bekannt ist. */
export interface PreferredCityFields {
	/** PLZ aus „Deine Angaben“; viele melden dort, wo sie wohnen. */
	profilePostcode: string;
	/** Das Fahrzeug, dessen Tatort gesucht wird; fehlt bei der Suche nach der eigenen Anschrift. */
	vehicle?: CityResolutionFields;
}

/**
 * Bestimmt die Stadt, deren Adressen die Vorschlagsliste zuerst nennt: die Stadt des Tatorts,
 * sonst die der eigenen Anschrift. `undefined`, wenn beide offen sind.
 */
export const findPreferredCityId = ({
	profilePostcode,
	vehicle
}: PreferredCityFields): CityId | undefined =>
	((vehicle && resolveVehicleCity(vehicle)) ?? findCityByPostcode(profilePostcode))?.id;

import type { City, CityId } from '#lib/config/cities.ts';
import { resolveVehicleCity, type CityResolutionFields } from '#lib/config/resolveCity.ts';

/** Zuständige Stadt eines Fahrzeugs und der Empfänger ihrer Bußgeldstelle; je `null`, wenn es sie nicht gibt. */
export interface VehicleRecipient {
	city: City | null;
	email: string | null;
}

/**
 * Bestimmt Stadt und Empfänger eines Fahrzeugs an einer Stelle, damit Vorschau, Bestätigungsdialog
 * und Versand dieselbe Zuordnung verwenden. Ohne Stadt gibt es keinen Empfänger.
 */
export const resolveVehicleRecipient = (
	vehicle: CityResolutionFields,
	recipientEmailFor: (cityId: CityId) => string | null
): VehicleRecipient => {
	const city = resolveVehicleCity(vehicle);
	return { city, email: city ? recipientEmailFor(city.id) : null };
};

import type { CityId } from '#lib/config/cities.ts';
import type { CityResolutionFields } from '#lib/config/resolveCity.ts';
import { resolveVehicleRecipient } from './resolveVehicleRecipient.ts';

/** Nummer einer Anzeige unter den Anzeigen, die an dieselbe Bußgeldstelle gehen. */
export interface VehicleMailNumbering {
	/** Position ab 1 in der Reihenfolge des Formulars. */
	index: number;
	/** Anzahl der Anzeigen an diese Bußgeldstelle; bei 1 trägt die Mail keine Nummer. */
	total: number;
}

/** Nummerierung für eine Anzeige, die allein an ihre Bußgeldstelle geht. */
export const SINGLE_VEHICLE_MAIL_NUMBERING: VehicleMailNumbering = { index: 1, total: 1 };

/**
 * Nummeriert die Anzeigen je Bußgeldstelle: Die Bußgeldstelle sieht nur die Mails an sich, also
 * zählt nur, was dorthin geht. Fahrzeuge ohne Stadt oder ohne Empfänger werden nicht gesendet und
 * zählen nicht mit; sie fehlen im Ergebnis.
 */
export const numberVehicleMailsPerRecipient = (
	vehicles: (CityResolutionFields & { id: string })[],
	recipientEmailFor: (cityId: CityId) => string | null
): Map<string, VehicleMailNumbering> => {
	const vehicleIdsByCity = new Map<CityId, string[]>();
	for (const vehicle of vehicles) {
		const { city, email } = resolveVehicleRecipient(vehicle, recipientEmailFor);
		if (!city || !email) continue;
		vehicleIdsByCity.set(city.id, [...(vehicleIdsByCity.get(city.id) ?? []), vehicle.id]);
	}

	const numbering = new Map<string, VehicleMailNumbering>();
	for (const vehicleIds of vehicleIdsByCity.values()) {
		for (const [position, vehicleId] of vehicleIds.entries()) {
			numbering.set(vehicleId, { index: position + 1, total: vehicleIds.length });
		}
	}
	return numbering;
};

import { LEGACY_INCIDENT_TYPES, withoutLegacyIncidentTypeIds } from '#lib/config/cities.ts';
import { findCityById } from '#lib/config/resolveCity.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';

/**
 * Hinweis auf eine beim Fortsetzen entfernte Angabe, damit der Melder weiß, was er neu angeben
 * muss. Er hängt an Fahrzeug und Feld und entfällt, sobald das Feld neu gesetzt ist.
 */
export type ResumeNotice = { vehicleId: string; message: string } & (
	| { field: 'cityId' }
	/** `remainingIds` sind die Verstoßarten, die nach dem Entfernen noch gewählt waren. */
	| { field: 'incidentTypeIds'; remainingIds: string[] }
);

/** Fahrzeuge eines Entwurfs, die das Formular übernehmen kann, und Hinweise zu entfernten Angaben. */
export interface ResumedVehicles {
	vehicles: VehicleEntry[];
	/** Je entfernter Angabe ein Hinweis. */
	notices: ResumeNotice[];
}

/**
 * Bereitet die Fahrzeuge eines gespeicherten Entwurfs für das Formular auf: Verstoßarten, die
 * nicht auswählbar sind, und eine unbekannte manuelle Bußgeldstelle würden sich dort weder
 * erkennen noch abwählen lassen. Beides wird entfernt und als Hinweis gemeldet, damit keine
 * Angabe ohne Erklärung verschwindet.
 */
export const prepareVehiclesForResume = (vehicles: VehicleEntry[]): ResumedVehicles => {
	const notices: ResumeNotice[] = [];
	const prefixFor = (index: number) => (vehicles.length > 1 ? `Fahrzeug ${index + 1}: ` : '');

	const preparedVehicles = vehicles.map((vehicle, index) => {
		const prepared = { ...vehicle };

		prepared.incidentTypeIds = withoutLegacyIncidentTypeIds(vehicle.incidentTypeIds);

		for (const legacyType of LEGACY_INCIDENT_TYPES) {
			if (!vehicle.incidentTypeIds.includes(legacyType.id)) continue;
			notices.push({
				vehicleId: vehicle.id,
				field: 'incidentTypeIds',
				remainingIds: prepared.incidentTypeIds,
				message: `${prefixFor(index)}Die Verstoßart „${legacyType.label}“ gibt es in dieser Form nicht mehr. Bitte wähle sie neu aus.`
			});
		}

		if (vehicle.cityId && !findCityById(vehicle.cityId)) {
			notices.push({
				vehicleId: vehicle.id,
				field: 'cityId',
				message: `${prefixFor(index)}Die gespeicherte Bußgeldstelle gibt es nicht. Es gilt wieder „Automatisch“.`
			});
			delete prepared.cityId;
		}
		return prepared;
	});

	return { vehicles: preparedVehicles, notices };
};

const hasSameIds = (first: string[], second: string[]) =>
	first.length === second.length && first.every((id) => second.includes(id));

/**
 * Liefert die Hinweise, die noch gelten: Ein Hinweis entfällt, sobald der Melder die betroffene
 * Angabe neu gesetzt hat (andere Verstoßarten gewählt, Bußgeldstelle ausgewählt) oder das
 * Fahrzeug entfernt wurde. Danach wäre er überholt und stünde ohne Anlass über dem Formular.
 */
export const findPendingResumeNotices = (
	notices: ResumeNotice[],
	vehicles: VehicleEntry[]
): ResumeNotice[] =>
	notices.filter((notice) => {
		const vehicle = vehicles.find((candidate) => candidate.id === notice.vehicleId);
		if (!vehicle) return false;
		if (notice.field === 'cityId') return vehicle.cityId === undefined;
		return hasSameIds(vehicle.incidentTypeIds, notice.remainingIds);
	});

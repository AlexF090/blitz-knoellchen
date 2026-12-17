import { LEGACY_INCIDENT_TYPES, withoutLegacyIncidentTypeIds } from '#lib/config/cities.ts';
import { findCityById } from '#lib/config/resolveCity.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';

/** Fahrzeuge eines Entwurfs, die das Formular übernehmen kann, und Hinweise zu entfernten Angaben. */
export interface ResumedVehicles {
	vehicles: VehicleEntry[];
	/** Je entfernter Angabe ein Satz, damit der Melder weiß, was er neu angeben muss. */
	notices: string[];
}

/**
 * Bereitet die Fahrzeuge eines gespeicherten Entwurfs für das Formular auf: Verstoßarten, die
 * nicht auswählbar sind, und eine unbekannte manuelle Bußgeldstelle würden sich dort weder
 * erkennen noch abwählen lassen. Beides wird entfernt und als Hinweis gemeldet, damit keine
 * Angabe ohne Erklärung verschwindet.
 */
export const prepareVehiclesForResume = (vehicles: VehicleEntry[]): ResumedVehicles => {
	const notices: string[] = [];
	const prefixFor = (index: number) => (vehicles.length > 1 ? `Fahrzeug ${index + 1}: ` : '');

	const preparedVehicles = vehicles.map((vehicle, index) => {
		const prepared = { ...vehicle };

		for (const legacyType of LEGACY_INCIDENT_TYPES) {
			if (!vehicle.incidentTypeIds.includes(legacyType.id)) continue;
			notices.push(
				`${prefixFor(index)}Die Verstoßart „${legacyType.label}“ gibt es in dieser Form nicht mehr. Bitte wähle sie neu aus.`
			);
		}
		prepared.incidentTypeIds = withoutLegacyIncidentTypeIds(vehicle.incidentTypeIds);

		if (vehicle.cityId && !findCityById(vehicle.cityId)) {
			notices.push(
				`${prefixFor(index)}Die gespeicherte Bußgeldstelle gibt es nicht. Es gilt wieder „Automatisch“.`
			);
			delete prepared.cityId;
		}
		return prepared;
	});

	return { vehicles: preparedVehicles, notices };
};

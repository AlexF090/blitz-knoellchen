import { INCIDENT_TYPES, LEGACY_INCIDENT_TYPES } from '#lib/config/cities.ts';
import { findCityById } from '#lib/config/resolveCity.ts';
import { withoutCoveredObstructionFallbacks } from '#lib/fines/obstructionFallback.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';

interface ResumeNoticeBase {
	vehicleId: string;
	/** Hinweistext ohne Fahrzeugnummer; `describeResumeNotice` ergänzt sie für die Anzeige. */
	message: string;
}

/** Die gespeicherte manuelle Bußgeldstelle gibt es nicht mehr; es gilt „Automatisch“. */
export interface CityResumeNotice extends ResumeNoticeBase {
	field: 'cityId';
}

/** Gespeicherte Verstoßarten sind nicht mehr auswählbar und wurden entfernt. */
export interface IncidentTypeResumeNotice extends ResumeNoticeBase {
	field: 'incidentTypeIds';
	/** Die Verstoßarten, die nach dem Entfernen noch gewählt waren. */
	remainingIds: string[];
}

/**
 * Hinweis auf eine beim Fortsetzen entfernte Angabe, damit der Melder weiß, was er neu angeben
 * muss. Er hängt an Fahrzeug und Feld und entfällt, sobald das Feld neu gesetzt ist.
 */
export type ResumeNotice = CityResumeNotice | IncidentTypeResumeNotice;

/** Fahrzeuge eines Entwurfs, die das Formular übernehmen kann, und Hinweise zu entfernten Angaben. */
export interface ResumedVehicles {
	vehicles: VehicleEntry[];
	/** Je entfernter Angabe ein Hinweis. */
	notices: ResumeNotice[];
}

/**
 * Bereitet die Fahrzeuge eines gespeicherten Entwurfs für das Formular auf: Verstoßarten, die
 * nicht auswählbar sind (veraltete wie unbekannte), und eine unbekannte manuelle Bußgeldstelle
 * würden sich dort weder erkennen noch abwählen lassen. Ein Auffangtatbestand, den die übrigen
 * Verstöße abdecken, ist im Formular gesperrt. Alles drei wird entfernt und als Hinweis gemeldet,
 * damit keine Angabe ohne Erklärung verschwindet.
 */
export const prepareVehiclesForResume = (vehicles: VehicleEntry[]): ResumedVehicles => {
	const notices: ResumeNotice[] = [];

	const preparedVehicles = vehicles.map((vehicle) => {
		const prepared = { ...vehicle };

		const knownIds = vehicle.incidentTypeIds.filter((id) =>
			INCIDENT_TYPES.some((type) => type.id === id)
		);
		// Das Formular sperrt einen abgedeckten Auffangtatbestand; ein Entwurf darf ihn nicht
		// gewählt hineintragen, sonst zählt die Behinderung doppelt.
		const remainingIds = withoutCoveredObstructionFallbacks(knownIds, INCIDENT_TYPES);
		prepared.incidentTypeIds = remainingIds;
		const removedIds = vehicle.incidentTypeIds.filter((id) => !knownIds.includes(id));
		const legacyTypes = LEGACY_INCIDENT_TYPES.filter((type) => removedIds.includes(type.id));

		for (const legacyType of legacyTypes) {
			notices.push({
				vehicleId: vehicle.id,
				field: 'incidentTypeIds',
				remainingIds,
				message: `Die Verstoßart „${legacyType.label}“ gibt es in dieser Form nicht mehr. Bitte wähle sie neu aus.`
			});
		}
		// Unbekannte ids haben kein Label, das sich nennen ließe; ein Hinweis deckt alle ab.
		if (removedIds.some((id) => !legacyTypes.some((type) => type.id === id))) {
			notices.push({
				vehicleId: vehicle.id,
				field: 'incidentTypeIds',
				remainingIds,
				message: `Eine gespeicherte Verstoßart gibt es nicht mehr. Bitte wähle sie neu aus.`
			});
		}

		for (const coveredType of INCIDENT_TYPES.filter(
			(type) => knownIds.includes(type.id) && !remainingIds.includes(type.id)
		)) {
			notices.push({
				vehicleId: vehicle.id,
				field: 'incidentTypeIds',
				remainingIds,
				// Der Hinweis bleibt stehen, bis der Melder neu wählt; er nennt deshalb die gespeicherte
				// Auswahl, nicht die aktuelle.
				message: `„${coveredType.label}“ ist abgewählt, weil die gespeicherten Verstöße die Behinderung schon erfassen.`
			});
		}

		if (vehicle.cityId && !findCityById(vehicle.cityId)) {
			notices.push({
				vehicleId: vehicle.id,
				field: 'cityId',
				message: `Die gespeicherte Bußgeldstelle gibt es nicht. Es gilt wieder „Automatisch“.`
			});
			delete prepared.cityId;
		}
		return prepared;
	});

	return { vehicles: preparedVehicles, notices };
};

/**
 * Liefert die Hinweise, die noch gelten: Ein Hinweis entfällt, sobald der Melder die betroffene
 * Angabe neu gesetzt hat (eine Verstoßart gewählt, die nicht zum Rest des Entwurfs gehörte, Bußgeldstelle ausgewählt) oder das
 * Fahrzeug entfernt wurde. Der Aufrufer ersetzt seine Liste durch das Ergebnis, damit ein einmal
 * erledigter Hinweis erledigt bleibt, auch wenn die Angabe später wieder den alten Stand hat.
 */
export const findPendingResumeNotices = (
	notices: ResumeNotice[],
	vehicles: VehicleEntry[]
): ResumeNotice[] =>
	notices.filter((notice) => {
		const vehicle = vehicles.find((candidate) => candidate.id === notice.vehicleId);
		if (!vehicle) return false;
		if (notice.field === 'cityId') return vehicle.cityId === undefined;
		// Abwählen allein erledigt den Hinweis nicht: Erst eine Verstoßart außerhalb des Rests gilt als neue Wahl.
		return vehicle.incidentTypeIds.every((id) => notice.remainingIds.includes(id));
	});

/**
 * Nimmt die Hinweise zu einem Feld zurück, das der Melder neu gewählt hat. Für die Bußgeldstelle
 * genügt die Wahl in der Auswahl, auch „Automatisch“.
 */
export const dismissResumeNotices = (
	notices: ResumeNotice[],
	vehicleId: string,
	field: ResumeNotice['field']
): ResumeNotice[] =>
	notices.filter((notice) => notice.vehicleId !== vehicleId || notice.field !== field);

/**
 * Hinweistext für die Anzeige. Bei mehreren Fahrzeugen steht die aktuelle Position des Fahrzeugs
 * voran, weil sie sich ändert, sobald ein anderes Fahrzeug entfernt wird.
 */
export const describeResumeNotice = (notice: ResumeNotice, vehicles: VehicleEntry[]): string => {
	const index = vehicles.findIndex((vehicle) => vehicle.id === notice.vehicleId);
	return vehicles.length > 1 && index >= 0
		? `Fahrzeug ${index + 1}: ${notice.message}`
		: notice.message;
};

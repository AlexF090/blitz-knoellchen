import type { IncidentType } from '#lib/config/cities.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { estimateFine, type FineCircumstances, type FineRange } from './estimateFine.ts';

/** Die Angaben eines Fahrzeugs, nach denen sich Regelsatz und TBNR richten. */
export type VehicleFineFields = Pick<
	VehicleEntry,
	'incidentTypeIds' | 'timeMode' | 'impairmentIds' | 'endangeredPersonIds'
>;

/**
 * Leitet aus den Angaben eines Fahrzeugs ab, ob es ein Halteverstoß ist und ob eine Behinderung
 * bzw. gefährdete Personen angegeben sind.
 */
export const vehicleFineCircumstances = (
	vehicle: Omit<VehicleFineFields, 'incidentTypeIds'>
): FineCircumstances => ({
	isStopping: vehicle.timeMode === 'halteverstoss',
	hasObstruction: vehicle.impairmentIds.length > 0,
	hasEndangerment: vehicle.endangeredPersonIds.length > 0
});

/**
 * Schätzt das Bußgeld für die Angaben eines Fahrzeugs: gewählte Verstöße, Halte- oder
 * Parkverstoß sowie ob eine Behinderung bzw. gefährdete Personen angegeben sind.
 */
export const estimateVehicleFine = (
	vehicle: VehicleFineFields,
	incidentTypes: IncidentType[]
): FineRange | null =>
	estimateFine({
		incidentTypes: incidentTypes.filter((type) => vehicle.incidentTypeIds.includes(type.id)),
		...vehicleFineCircumstances(vehicle)
	});

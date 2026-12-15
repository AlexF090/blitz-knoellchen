import type { IncidentType } from '#lib/config/cities.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { estimateFine, type FineRange } from './estimateFine.ts';

/**
 * Schätzt das Bußgeld für die Angaben eines Fahrzeugs: gewählte Verstöße, Halte- oder
 * Parkverstoß sowie ob eine Behinderung bzw. gefährdete Personen angegeben sind.
 */
export const estimateVehicleFine = (
	vehicle: Pick<
		VehicleEntry,
		'incidentTypeIds' | 'timeMode' | 'impairmentIds' | 'endangeredPersonIds'
	>,
	incidentTypes: IncidentType[]
): FineRange | null =>
	estimateFine({
		incidentTypes: incidentTypes.filter((type) => vehicle.incidentTypeIds.includes(type.id)),
		isStopping: vehicle.timeMode === 'halteverstoss',
		hasObstruction: vehicle.impairmentIds.length > 0,
		hasEndangerment: vehicle.endangeredPersonIds.length > 0
	});

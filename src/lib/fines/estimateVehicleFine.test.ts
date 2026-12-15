import { describe, expect, it } from 'vitest';
import { CITIES } from '#lib/config/cities.ts';
import { estimateVehicleFine } from './estimateVehicleFine.ts';

const incidentTypes = CITIES.koeln.incidentTypes;

const vehicle = {
	incidentTypeIds: ['gehweg'],
	timeMode: 'parkverstoss' as const,
	impairmentIds: [] as string[],
	endangeredPersonIds: [] as string[]
};

describe('estimateVehicleFine', () => {
	it('schätzt Parken auf dem Gehweg', () => {
		expect(estimateVehicleFine(vehicle, incidentTypes)).toEqual({ min: 55, max: 55 });
	});

	it('wertet Halteverstoß als Halten', () => {
		expect(estimateVehicleFine({ ...vehicle, timeMode: 'halteverstoss' }, incidentTypes)).toEqual({
			min: 50,
			max: 50
		});
	});

	it('wertet Behinderung und gefährdete Personen als Steigerung', () => {
		expect(
			estimateVehicleFine({ ...vehicle, impairmentIds: ['gehweg-blockiert'] }, incidentTypes)
		).toEqual({ min: 55, max: 70 });
		expect(
			estimateVehicleFine({ ...vehicle, endangeredPersonIds: ['kinder-schulweg'] }, incidentTypes)
		).toEqual({ min: 55, max: 80 });
	});

	it('liefert ohne gewählten Verstoß keine Schätzung', () => {
		expect(estimateVehicleFine({ ...vehicle, incidentTypeIds: [] }, incidentTypes)).toBeNull();
	});
});

import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { describe, expect, it } from 'vitest';
import { prepareVehiclesForResume } from './draftResume.ts';

const vehicle = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	id: 'v1',
	photoIds: [],
	licensePlate: 'K-AB1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'blau',
	incidentTypeIds: ['gehweg'],
	date: '2026-12-01',
	time: '10:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationPostcode: '50667',
	locationCity: 'Köln',
	impairmentIds: [],
	endangeredPersonIds: [],
	endangeredPersonsNote: '',
	mentionPreviousReports: false,
	...overrides
});

describe('prepareVehiclesForResume', () => {
	it('lässt einen unveränderten Entwurf ohne Hinweis', () => {
		const vehicles = [vehicle({ cityId: 'bonn' })];
		expect(prepareVehiclesForResume(vehicles)).toEqual({ vehicles, notices: [] });
	});

	it('entfernt veraltete Verstoßarten und nennt sie samt altem Label', () => {
		const { vehicles, notices } = prepareVehiclesForResume([
			vehicle({ incidentTypeIds: ['kreuzung', 'gehweg'] })
		]);
		expect(vehicles[0].incidentTypeIds).toEqual(['gehweg']);
		expect(notices).toEqual([
			expect.stringMatching(/^Die Verstoßart „.+“ gibt es in dieser Form nicht mehr\. Bitte wähle/)
		]);
	});

	it('entfernt eine unbekannte Bußgeldstelle und meldet den Wechsel auf „Automatisch“', () => {
		const { vehicles, notices } = prepareVehiclesForResume([vehicle({ cityId: 'mars' })]);
		expect(vehicles[0]).not.toHaveProperty('cityId');
		expect(notices).toEqual([
			'Die gespeicherte Bußgeldstelle gibt es nicht. Es gilt wieder „Automatisch“.'
		]);
	});

	it('nennt bei mehreren Fahrzeugen die Position', () => {
		const { notices } = prepareVehiclesForResume([
			vehicle(),
			vehicle({ id: 'v2', cityId: 'mars' })
		]);
		expect(notices).toEqual([expect.stringMatching(/^Fahrzeug 2: /)]);
	});

	it('verändert die übergebenen Fahrzeuge nicht', () => {
		const original = vehicle({ cityId: 'mars', incidentTypeIds: ['kreuzung'] });
		prepareVehiclesForResume([original]);
		expect(original.cityId).toBe('mars');
		expect(original.incidentTypeIds).toEqual(['kreuzung']);
	});
});

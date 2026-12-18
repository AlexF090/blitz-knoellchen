import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { describe, expect, it } from 'vitest';
import {
	describeResumeNotice,
	dismissResumeNotices,
	findPendingResumeNotices,
	prepareVehiclesForResume
} from './draftResume.ts';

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
			{
				vehicleId: 'v1',
				field: 'incidentTypeIds',
				remainingIds: ['gehweg'],
				message: expect.stringMatching(
					/^Die Verstoßart „.+“ gibt es in dieser Form nicht mehr\. Bitte wähle/
				)
			}
		]);
	});

	it('entfernt unbekannte Verstoßarten und meldet sie ohne Label', () => {
		const { vehicles, notices } = prepareVehiclesForResume([
			vehicle({ incidentTypeIds: ['gehweg', 'gibtsnicht', 'auch-nicht'] })
		]);
		expect(vehicles[0].incidentTypeIds).toEqual(['gehweg']);
		expect(notices).toEqual([
			{
				vehicleId: 'v1',
				field: 'incidentTypeIds',
				remainingIds: ['gehweg'],
				message: 'Eine gespeicherte Verstoßart gibt es nicht mehr. Bitte wähle sie neu aus.'
			}
		]);
	});

	it('meldet veraltete und unbekannte Verstoßarten getrennt', () => {
		const { notices } = prepareVehiclesForResume([
			vehicle({ incidentTypeIds: ['kreuzung', 'gibtsnicht'] })
		]);
		expect(notices.map((notice) => notice.message)).toEqual([
			expect.stringContaining('„Parken im Kreuzungsbereich“'),
			expect.stringContaining('Eine gespeicherte Verstoßart')
		]);
	});

	it('entfernt eine unbekannte Bußgeldstelle und meldet den Wechsel auf „Automatisch“', () => {
		const { vehicles, notices } = prepareVehiclesForResume([vehicle({ cityId: 'mars' })]);
		expect(vehicles[0]).not.toHaveProperty('cityId');
		expect(notices).toEqual([
			{
				vehicleId: 'v1',
				field: 'cityId',
				message: 'Die gespeicherte Bußgeldstelle gibt es nicht. Es gilt wieder „Automatisch“.'
			}
		]);
	});

	it('wählt einen abgedeckten Auffangtatbestand ab und meldet es', () => {
		const vehicles = [vehicle({ incidentTypeIds: ['gehweg', 'sorgfalt-behinderung'] })];
		const { vehicles: prepared, notices } = prepareVehiclesForResume(vehicles);
		expect(prepared[0].incidentTypeIds).toEqual(['gehweg']);
		expect(notices).toEqual([
			{
				vehicleId: 'v1',
				field: 'incidentTypeIds',
				remainingIds: ['gehweg'],
				message:
					'„Halten/Parken, das andere behindert“ ist abgewählt, weil die gespeicherten Verstöße die Behinderung schon erfassen.'
			}
		]);
	});

	it('lässt den Auffangtatbestand neben einem Verstoß ohne eigene Behinderungsstufe stehen', () => {
		const vehicles = [vehicle({ incidentTypeIds: ['parkscheibe', 'sorgfalt-behinderung'] })];
		expect(prepareVehiclesForResume(vehicles)).toEqual({ vehicles, notices: [] });
	});

	it('verändert die übergebenen Fahrzeuge nicht', () => {
		const original = vehicle({ cityId: 'mars', incidentTypeIds: ['kreuzung'] });
		prepareVehiclesForResume([original]);
		expect(original.cityId).toBe('mars');
		expect(original.incidentTypeIds).toEqual(['kreuzung']);
	});
});

describe('describeResumeNotice', () => {
	const twoVehicles = () => [vehicle(), vehicle({ id: 'v2', cityId: 'mars' })];

	it('nennt bei mehreren Fahrzeugen die aktuelle Position', () => {
		const vehicles = twoVehicles();
		const { notices } = prepareVehiclesForResume(vehicles);

		expect(describeResumeNotice(notices[0], vehicles)).toMatch(/^Fahrzeug 2: Die gespeicherte/);
	});

	it('folgt der Position, wenn ein anderes Fahrzeug entfernt wurde', () => {
		const vehicles = twoVehicles();
		const { notices } = prepareVehiclesForResume(vehicles);

		expect(describeResumeNotice(notices[0], [vehicles[1]])).toMatch(/^Die gespeicherte/);
	});

	it('lässt die Nummer bei einem einzelnen Fahrzeug weg', () => {
		const vehicles = [vehicle({ cityId: 'mars' })];
		const { notices } = prepareVehiclesForResume(vehicles);

		expect(describeResumeNotice(notices[0], vehicles)).toBe(notices[0].message);
	});
});

describe('findPendingResumeNotices', () => {
	const resumed = (draftVehicles: VehicleEntry[]) => prepareVehiclesForResume(draftVehicles);

	it('behält Hinweise, solange die Angabe nicht neu gesetzt ist', () => {
		const { vehicles, notices } = resumed([
			vehicle({ incidentTypeIds: ['kreuzung'], cityId: 'mars' })
		]);
		expect(findPendingResumeNotices(notices, vehicles)).toEqual(notices);
	});

	it('entfernt den Verstoßart-Hinweis, sobald andere Verstoßarten gewählt sind', () => {
		const { vehicles, notices } = resumed([vehicle({ incidentTypeIds: ['kreuzung', 'gehweg'] })]);
		const afterChoice = [{ ...vehicles[0], incidentTypeIds: ['gehweg', 'halteverbot'] }];
		expect(findPendingResumeNotices(notices, afterChoice)).toEqual([]);
	});

	it('behält den Verstoßart-Hinweis, wenn die Auswahl nur umsortiert ist', () => {
		const { vehicles, notices } = resumed([
			vehicle({ incidentTypeIds: ['kreuzung', 'gehweg', 'halteverbot'] })
		]);
		const reordered = [{ ...vehicles[0], incidentTypeIds: ['halteverbot', 'gehweg'] }];
		expect(findPendingResumeNotices(notices, reordered)).toEqual(notices);
	});

	it('behält den Verstoßart-Hinweis, wenn der Melder nur eine Verstoßart abwählt', () => {
		const { vehicles, notices } = resumed([
			vehicle({ incidentTypeIds: ['halteverbot', 'kreuzung'] })
		]);
		const deselected = [{ ...vehicles[0], incidentTypeIds: [] }];
		expect(findPendingResumeNotices(notices, deselected)).toEqual(notices);
	});

	it('entfernt den Bußgeldstellen-Hinweis, sobald eine Bußgeldstelle gewählt ist', () => {
		const { vehicles, notices } = resumed([vehicle({ cityId: 'mars' })]);
		expect(findPendingResumeNotices(notices, [{ ...vehicles[0], cityId: 'bonn' }])).toEqual([]);
	});

	it('entfernt Hinweise zu einem entfernten Fahrzeug', () => {
		const { notices } = resumed([vehicle({ cityId: 'mars' })]);
		expect(findPendingResumeNotices(notices, [])).toEqual([]);
	});
});

describe('dismissResumeNotices', () => {
	it('nimmt nur die Hinweise des Fahrzeugs und Felds zurück', () => {
		const { notices } = prepareVehiclesForResume([
			vehicle({ cityId: 'mars', incidentTypeIds: ['kreuzung'] }),
			vehicle({ id: 'v2', cityId: 'mars' })
		]);
		expect(dismissResumeNotices(notices, 'v1', 'cityId')).toEqual([
			expect.objectContaining({ vehicleId: 'v1', field: 'incidentTypeIds' }),
			expect.objectContaining({ vehicleId: 'v2', field: 'cityId' })
		]);
	});
});

import { describe, expect, it } from 'vitest';
import { CITIES } from '#lib/config/cities.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import { buildHistoryEntry } from './buildHistoryEntry';

describe('buildHistoryEntry', () => {
	it('builds a history entry from profile, vehicle, incident types and photos', () => {
		const vehicle = {
			...createEmptyVehicle('vehicle-1'),
			licensePlate: 'K AB 1234',
			licensePlateCountry: 'D',
			vehicleType: 'PKW',
			make: 'VW',
			color: 'Rot',
			notes: 'Auffällig',
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		};
		const photoBlob = new Blob(['foto']);

		const entry = buildHistoryEntry({
			id: 'entry-1',
			timestamp: 1700000000000,
			firstName: 'Max',
			lastName: 'Mustermann',
			vehicle,
			cityId: 'koeln',
			incidentTypes: [
				{
					id: 'gehweg',
					label: 'Gehweg',
					description: 'Auf dem Gehweg geparkt',
					fines: { parking: { base: 25, catalogNumbers: { base: '100000' } } }
				}
			],
			photos: [{ id: 'p1', blob: photoBlob, fileName: 'a.jpg', gps: null, date: null, time: null }]
		});

		expect(entry.id).toBe('entry-1');
		expect(entry.timestamp).toBe(1700000000000);
		expect(entry.firstName).toBe('Max');
		expect(entry.locationAddress).toBe('Domkloster 4, 50667 Köln');
		expect(entry.incidentTypeLabels).toEqual(['Gehweg']);
		// Kanonisches Kölner Format, nicht die Roheingabe.
		expect(entry.licensePlate).toBe('K-AB1234');
		expect(entry.thumbnails).toEqual([photoBlob]);
	});

	it('übernimmt Beschriftungen zu Behinderung und gefährdeten Personen', () => {
		const entry = buildHistoryEntry({
			id: 'entry-2',
			timestamp: 1700000000000,
			firstName: 'Max',
			lastName: 'Mustermann',
			cityId: 'koeln',
			vehicle: {
				...createEmptyVehicle('vehicle-1'),
				impairmentIds: ['gehweg-blockiert'],
				endangeredPersonIds: ['kinder-schulweg'],
				endangeredPersonsNote: 'Grundschule'
			},
			incidentTypes: [],
			photos: []
		});

		expect(entry.impairmentLabels).toEqual(['Gehweg vollständig blockiert']);
		expect(entry.endangeredPersonLabels).toEqual(['Kinder auf dem Schulweg']);
		expect(entry.endangeredPersonsNote).toBe('Grundschule');
	});

	it('speichert eine Beschreibung ohne gewählte Personengruppe nicht', () => {
		const entry = buildHistoryEntry({
			id: 'entry-3',
			timestamp: 1700000000000,
			firstName: 'Max',
			lastName: 'Mustermann',
			cityId: 'koeln',
			vehicle: {
				...createEmptyVehicle('vehicle-1'),
				endangeredPersonIds: [],
				endangeredPersonsNote: 'Stehengeblieben'
			},
			incidentTypes: [],
			photos: []
		});

		expect(entry.endangeredPersonsNote).toBeUndefined();
	});

	it('speichert das geschätzte Bußgeld der gewählten Verstöße', () => {
		const entry = buildHistoryEntry({
			id: 'entry-3',
			timestamp: 1700000000000,
			firstName: 'Max',
			lastName: 'Mustermann',
			cityId: 'koeln',
			vehicle: {
				...createEmptyVehicle('vehicle-1'),
				incidentTypeIds: ['gehweg'],
				timeMode: 'parkverstoss'
			},
			incidentTypes: CITIES.koeln.incidentTypes.filter((type) => type.id === 'gehweg'),
			photos: []
		});

		expect(entry.fineEstimate).toEqual({ min: 55, max: 55 });
	});

	it('lässt die Schätzung ohne Verstoß weg', () => {
		const entry = buildHistoryEntry({
			id: 'entry-4',
			timestamp: 1700000000000,
			firstName: 'Max',
			lastName: 'Mustermann',
			vehicle: createEmptyVehicle('vehicle-1'),
			cityId: 'koeln',
			incidentTypes: [],
			photos: []
		});

		expect(entry).not.toHaveProperty('fineEstimate');
	});

	describe('incident', () => {
		const sentEmail = {
			recipient: 'bussgeld@example.org',
			mode: 'live' as const,
			subject: 'Betreff',
			body: 'Text'
		};
		const gehweg = CITIES.koeln.incidentTypes.filter((type) => type.id === 'gehweg');
		const build = (vehicle: ReturnType<typeof createEmptyVehicle>, withEmail = true) =>
			buildHistoryEntry({
				id: 'entry-5',
				timestamp: 1700000000000,
				firstName: 'Max',
				lastName: 'Mustermann',
				vehicle,
				cityId: 'koeln',
				incidentTypes: gehweg,
				photos: [
					{
						id: 'p1',
						blob: new Blob(['x']),
						fileName: 'a.jpg',
						gps: { lat: 50.94, lon: 6.96 },
						date: null,
						time: null
					}
				],
				sentEmail: withEmail ? sentEmail : undefined
			});

		it('speichert alle Angaben zum Vorfall samt Mailtext', () => {
			const { incident } = build({
				...createEmptyVehicle('v'),
				licensePlate: 'K AB 1234',
				vehicleType: 'PKW',
				make: 'VW',
				color: 'Rot',
				incidentTypeIds: ['gehweg'],
				impairmentIds: ['gehweg-blockiert'],
				endangeredPersonIds: ['kinder-schulweg'],
				endangeredPersonsNote: 'Grundschule',
				notes: 'Lange gestanden',
				date: '2026-12-03',
				time: '18:15',
				locationStreet: 'Domkloster',
				locationHouseNumber: '4',
				locationPostcode: '50667',
				locationCity: 'Köln',
				mentionPreviousReports: true
			});

			expect(incident).toEqual({
				cityId: 'koeln',
				timeMode: 'halteverstoss',
				date: '2026-12-03',
				time: '18:15',
				location: {
					street: 'Domkloster',
					houseNumber: '4',
					postcode: '50667',
					city: 'Köln',
					gps: { lat: 50.94, lon: 6.96 }
				},
				licensePlateCountry: 'D',
				licensePlate: 'K-AB1234',
				vehicleType: 'PKW',
				make: 'VW',
				color: 'Rot',
				incidentTypeIds: ['gehweg'],
				incidentTypeLabels: [gehweg[0].label],
				impairmentIds: ['gehweg-blockiert'],
				impairmentLabels: ['Gehweg vollständig blockiert'],
				endangeredPersonIds: ['kinder-schulweg'],
				endangeredPersonLabels: ['Kinder auf dem Schulweg'],
				notes: 'Lange gestanden',
				endangeredPersonsNote: 'Grundschule',
				mentionPreviousReports: true,
				email: sentEmail
			});
		});

		it('speichert bei einem Parkverstoß die Endzeit, bei einem Halteverstoß nicht', () => {
			const parking = build({
				...createEmptyVehicle('v'),
				timeMode: 'parkverstoss',
				time: '18:15',
				endTime: '19:40'
			});
			const stopping = build({
				...createEmptyVehicle('v'),
				timeMode: 'halteverstoss',
				time: '18:15',
				endTime: '19:40'
			});

			expect(parking.incident?.endTime).toBe('19:40');
			expect(stopping.incident).not.toHaveProperty('endTime');
		});

		it('lässt den Vorfall ohne versendete E-Mail weg', () => {
			expect(build(createEmptyVehicle('v'), false)).not.toHaveProperty('incident');
		});
	});
});

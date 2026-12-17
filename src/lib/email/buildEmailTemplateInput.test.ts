import type { City, IncidentType } from '#lib/config/cities.ts';
import type { ProfileFields, VehicleEntry } from '#lib/validation/formSchema.ts';
import { CITIES } from '#lib/config/cities.ts';
import { describe, expect, it } from 'vitest';
import { buildEmailTemplateInput, resolveVehicleIncidentTypes } from './buildEmailTemplateInput';

const profile: ProfileFields = {
	firstName: 'Max',
	lastName: 'Mustermann',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'max@example.com',
	phone: '0221 12345678'
};

const vehicle: VehicleEntry = {
	id: 'vehicle-1',
	photoIds: ['photo-1'],
	licensePlate: 'K-AB 1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: ['gehweg'],
	impairmentIds: [],
	endangeredPersonIds: [],
	endangeredPersonsNote: '',
	notes: 'Fahrzeug stand seit über einer Stunde dort.',
	date: '2026-03-01',
	time: '14:30',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln'
};

const incidentTypes: IncidentType[] = [
	{
		id: 'gehweg',
		label: 'Parken auf dem Gehweg',
		description: 'Das Fahrzeug parkte auf dem Gehweg.',
		fines: {
			stopping: {
				base: 50,
				obstruction: 55,
				endangerment: 70,
				catalogNumbers: { base: '112050', obstruction: '112051', endangerment: '112552' }
			},
			parking: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '112454', obstruction: '112655', endangerment: '112658' }
			}
		}
	},
	{
		id: 'halteverbot',
		label: 'Parken im Halteverbot',
		description: 'Das Fahrzeug parkte im Halteverbot.',
		fines: { parking: { base: 25, catalogNumbers: { base: '141312' } } }
	}
];

describe('buildEmailTemplateInput', () => {
	it('mappt Profil- und Fahrzeugdaten in ein EmailTemplateInput', () => {
		const input = buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle,
			incidentTypes: [incidentTypes[0]],
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});

		expect(input).toMatchObject({
			firstName: 'Max',
			lastName: 'Mustermann',
			addressStreet: 'Musterstraße 1',
			addressPostcode: '50667',
			addressCity: 'Köln',
			email: 'max@example.com',
			phone: '0221 12345678',
			date: '2026-03-01',
			time: '14:30',
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln',
			licensePlate: 'K-AB1234',
			licensePlateCountry: 'D',
			vehicleType: 'PKW',
			make: 'VW',
			color: 'Rot',
			notes: 'Fahrzeug stand seit über einer Stunde dort.',
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});
		expect(input.incidentTypes).toEqual([
			{
				label: 'Parken auf dem Gehweg',
				description: 'Das Fahrzeug parkte auf dem Gehweg.',
				// Das Fixture-Fahrzeug ist ein Halteverstoß: Halte-TBNR.
				catalogNumber: '112050'
			}
		]);
	});

	it('normalisiert das Kennzeichen wie der Server, damit der Mailtext übereinstimmt', () => {
		const input = buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle: { ...vehicle, licensePlate: 'k ab 1234' },
			incidentTypes,
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});
		expect(input.licensePlate).toBe('K-AB1234');
		expect(CITIES.koeln.buildEmailBody(input).body).toContain('K-AB1234');
	});

	it('reicht vehicleIndex/vehicleTotal für mehrere Fahrzeuge durch', () => {
		const input = buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle,
			incidentTypes,
			photoCount: 2,
			vehicleIndex: 2,
			vehicleTotal: 3
		});

		expect(input.vehicleIndex).toBe(2);
		expect(input.vehicleTotal).toBe(3);
		expect(input.photoCount).toBe(2);
	});
});

describe('buildEmailTemplateInput Halte-/Parkwortlaut', () => {
	const sidewalk: IncidentType = {
		id: 'gehweg',
		label: 'Halten/Parken auf dem Gehweg',
		emailLabel: '{noun} auf dem Gehweg',
		description: 'Das Fahrzeug {verb} auf dem Gehweg.',
		fines: incidentTypes[0].fines
	};
	const build = (timeMode: VehicleEntry['timeMode']) =>
		buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle: { ...vehicle, timeMode },
			incidentTypes: [sidewalk],
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});

	it('formuliert bei Halteverstoß mit „Halten"/„hielt"', () => {
		expect(build('halteverstoss').incidentTypes).toEqual([
			{
				label: 'Halten auf dem Gehweg',
				description: 'Das Fahrzeug hielt auf dem Gehweg.',
				catalogNumber: '112050'
			}
		]);
	});

	it('formuliert bei Parkverstoß mit „Parken"/„parkte"', () => {
		expect(build('parkverstoss').incidentTypes).toEqual([
			{
				label: 'Parken auf dem Gehweg',
				description: 'Das Fahrzeug parkte auf dem Gehweg.',
				catalogNumber: '112454'
			}
		]);
	});

	it('nutzt das Formular-Label, wenn kein emailLabel gesetzt ist', () => {
		const input = buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle,
			incidentTypes: [incidentTypes[1]],
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});
		expect(input.incidentTypes[0].label).toBe('Parken im Halteverbot');
	});
});

describe('buildEmailTemplateInput TBNR', () => {
	const build = (overrides: Partial<VehicleEntry>) =>
		buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle: { ...vehicle, ...overrides },
			incidentTypes: [incidentTypes[0]],
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		}).incidentTypes[0].catalogNumber;

	it('nimmt bei angegebener Behinderung die Behinderungs-TBNR', () => {
		expect(build({ timeMode: 'parkverstoss', impairmentIds: ['gehweg-blockiert'] })).toBe('112655');
	});

	it('nimmt bei gefährdeten Personen die Gefährdungs-TBNR', () => {
		expect(build({ timeMode: 'parkverstoss', endangeredPersonIds: ['radfahrende'] })).toBe(
			'112658'
		);
	});

	it('nimmt beim Halteverstoß mit Behinderung die Halte-TBNR dieser Stufe', () => {
		expect(build({ timeMode: 'halteverstoss', impairmentIds: ['gehweg-blockiert'] })).toBe(
			'112051'
		);
	});
});

describe('buildEmailTemplateInput Auswirkungen', () => {
	it('löst Behinderungs- und Personen-ids zu E-Mail-Texten auf', () => {
		const input = buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle: {
				...vehicle,
				impairmentIds: ['gehweg-blockiert', 'sicht-verdeckt', 'unbekannt'],
				endangeredPersonIds: ['radfahrende', 'kinder-schulweg'],
				endangeredPersonsNote: 'Schule in der Nähe'
			},
			incidentTypes,
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});
		expect(input.impairments).toEqual([
			'Das Fahrzeug schränkte die Sicht für Personen ein, die die Fahrbahn queren wollten.',
			'Der Gehweg war vollständig blockiert.'
		]);
		expect(input.endangeredPersons).toEqual(['Kinder auf dem Schulweg', 'Radfahrende']);
		expect(input.endangeredPersonsNote).toBe('Schule in der Nähe');
	});
});

describe('resolveVehicleIncidentTypes', () => {
	it('filtert die auswählbaren Verstoßarten auf die am Fahrzeug ausgewählten IDs', () => {
		const result = resolveVehicleIncidentTypes({ ...vehicle, incidentTypeIds: ['gehweg'] });
		expect(result.map((type) => type.id)).toEqual(['gehweg']);
	});

	it('liefert eine leere Liste, wenn keine Verstoßart ausgewählt ist', () => {
		expect(resolveVehicleIncidentTypes({ ...vehicle, incidentTypeIds: [] })).toEqual([]);
	});

	it('übergeht veraltete und unbekannte ids', () => {
		const result = resolveVehicleIncidentTypes({
			...vehicle,
			incidentTypeIds: ['kreuzung', 'fussgaengerueberweg', 'unbekannt', 'gehweg']
		});
		expect(result.map((type) => type.id)).toEqual(['gehweg']);
	});
});

describe('buildEmailTemplateInput Belehrung', () => {
	const build = (city: City) =>
		buildEmailTemplateInput({
			profile,
			city,
			vehicle,
			incidentTypes,
			photoCount: 1,
			vehicleIndex: 1,
			vehicleTotal: 1
		});

	it('übernimmt die Belehrung der Stadt', () => {
		expect(build(CITIES.siegburg).legalDeclaration).toBe(CITIES.siegburg.legalDeclaration);
	});

	it('lässt die Belehrung weg, wenn die Stadt keine verlangt', () => {
		expect(build(CITIES.koeln).legalDeclaration).toBeUndefined();
	});
});

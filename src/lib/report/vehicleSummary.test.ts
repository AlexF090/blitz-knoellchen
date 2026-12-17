import { describe, expect, it } from 'vitest';
import {
	buildLocationSummary,
	buildSubmitSummaryRows,
	buildVehicleDetailsSummaryRows,
	buildVehicleSummaryRows
} from './vehicleSummary';
import type { IncidentType } from '#lib/config/cities.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';

const incidentTypes: IncidentType[] = [
	{
		id: 'gehweg',
		label: 'Parken auf dem Gehweg',
		description: 'x',
		fines: { parking: { base: 25, catalogNumbers: { base: '100000' } } }
	},
	{
		id: 'halteverbot',
		label: 'Parken im Halteverbot',
		description: 'y',
		fines: { parking: { base: 25, catalogNumbers: { base: '100000' } } }
	}
];

const makeVehicle = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	id: 'vehicle-1',
	photoIds: [],
	licensePlate: 'K-AB 1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'Audi',
	color: 'Rot',
	incidentTypeIds: ['gehweg'],
	notes: '',
	impairmentIds: [],
	endangeredPersonIds: [],
	date: '2026-03-01',
	time: '14:30',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

const findRow = (rows: { label: string; value: string }[], label: string) =>
	rows.find((row) => row.label === label);

describe('buildVehicleSummaryRows: vollständiges Fahrzeug', () => {
	it('baut alle Zeilen mit includeEmpty: true', () => {
		const rows = buildVehicleSummaryRows(makeVehicle(), incidentTypes, { includeEmpty: true });
		expect(findRow(rows, 'Kennzeichen')?.value).toBe('K-AB 1234');
		expect(findRow(rows, 'Fahrzeug')?.value).toBe('PKW · Audi · Rot');
		expect(findRow(rows, 'Tatort')?.value).toBe('Domkloster 4, 50667 Köln');
		expect(findRow(rows, 'Datum / Uhrzeit')?.value).toBe('01.03.2026, 14:30 Uhr');
		expect(findRow(rows, 'Art des Verstoßes')?.value).toBe('Parken auf dem Gehweg');
	});

	it('baut alle Zeilen mit includeEmpty: false', () => {
		const rows = buildVehicleSummaryRows(makeVehicle(), incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Kennzeichen')?.value).toBe('K-AB 1234');
		expect(findRow(rows, 'Fahrzeug')?.value).toBe('PKW · Audi · Rot');
		expect(findRow(rows, 'Tatort')?.value).toBe('Domkloster 4, 50667 Köln');
		expect(findRow(rows, 'Datum / Uhrzeit')?.value).toBe('01.03.2026, 14:30 Uhr');
	});

	it('zeigt Freitext-Notizen nur bei tatsächlichem Inhalt', () => {
		const rowsWithNotes = buildVehicleSummaryRows(
			makeVehicle({ notes: 'Achtung, Anwohnerparkzone' }),
			incidentTypes,
			{ includeEmpty: true }
		);
		expect(findRow(rowsWithNotes, 'Weitere Angaben')?.value).toBe('Achtung, Anwohnerparkzone');

		const rowsWithoutNotes = buildVehicleSummaryRows(makeVehicle({ notes: '' }), incidentTypes, {
			includeEmpty: true
		});
		expect(findRow(rowsWithoutNotes, 'Weitere Angaben')).toBeUndefined();
	});
});

describe('buildVehicleSummaryRows: Auswirkungen', () => {
	it('zeigt Behinderung und gefährdete Personen samt Hinweis nur bei Inhalt', () => {
		const rows = buildVehicleSummaryRows(
			makeVehicle({
				impairmentIds: ['gehweg-blockiert', 'sicht-verdeckt'],
				endangeredPersonIds: ['kinder-schulweg', 'radfahrende'],
				endangeredPersonsNote: 'Grundschule gegenüber'
			}),
			incidentTypes,
			{ includeEmpty: true }
		);
		expect(findRow(rows, 'Ausmaß der Behinderung')?.value).toBe(
			'Sicht beim Queren der Fahrbahn eingeschränkt, Gehweg vollständig blockiert'
		);
		expect(findRow(rows, 'Gefährdete Personen')?.value).toBe(
			'Kinder auf dem Schulweg, Radfahrende – Grundschule gegenüber'
		);
	});

	it('lässt eine Beschreibung ohne gewählte Personen weg, weil sie nicht gesendet wird', () => {
		const rows = buildVehicleSummaryRows(
			makeVehicle({ endangeredPersonsNote: 'Kita nebenan' }),
			incidentTypes,
			{ includeEmpty: false }
		);
		expect(findRow(rows, 'Gefährdete Personen')).toBeUndefined();
		expect(findRow(rows, 'Ausmaß der Behinderung')).toBeUndefined();
	});

	it('blendet beide Zeilen ohne Angaben aus, auch bei includeEmpty: true', () => {
		const rows = buildVehicleSummaryRows(makeVehicle(), incidentTypes, { includeEmpty: true });
		expect(findRow(rows, 'Ausmaß der Behinderung')).toBeUndefined();
		expect(findRow(rows, 'Gefährdete Personen')).toBeUndefined();
	});
});

describe('buildVehicleSummaryRows: komplett leeres Fahrzeug', () => {
	const emptyVehicle = makeVehicle({
		licensePlate: '',
		vehicleType: '',
		make: '',
		color: '',
		incidentTypeIds: [],
		notes: '',
		date: '',
		time: '',
		locationStreet: '',
		locationHouseNumber: '',
		locationPostcode: '',
		locationCity: ''
	});

	it('zeigt "—"-Platzhalter für jedes Feld bei includeEmpty: true', () => {
		const rows = buildVehicleSummaryRows(emptyVehicle, incidentTypes, { includeEmpty: true });
		expect(findRow(rows, 'Kennzeichen')?.value).toBe('—');
		expect(findRow(rows, 'Fahrzeug')?.value).toBe('— ·  · —');
		expect(findRow(rows, 'Tatort')?.value).toBe('—');
		expect(findRow(rows, 'Datum / Uhrzeit')?.value).toBe('—');
		expect(findRow(rows, 'Art des Verstoßes')?.value).toBe('—');
		expect(findRow(rows, 'Weitere Angaben')).toBeUndefined();
	});

	it('blendet alle leeren Zeilen bei includeEmpty: false komplett aus', () => {
		const rows = buildVehicleSummaryRows(emptyVehicle, incidentTypes, { includeEmpty: false });
		expect(rows).toEqual([]);
	});
});

describe('buildVehicleSummaryRows: Bug-Fixes für Teilangaben (includeEmpty: false)', () => {
	it('zeigt "PLZ Ort" ohne Straße, wenn nur Postleitzahl/Ort gesetzt sind', () => {
		const vehicle = makeVehicle({
			locationStreet: '',
			locationHouseNumber: '',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Tatort')?.value).toBe('50667 Köln');
	});

	it('zeigt nur den Ort, wenn Postleitzahl fehlt', () => {
		const vehicle = makeVehicle({
			locationStreet: '',
			locationHouseNumber: '',
			locationPostcode: '',
			locationCity: 'Köln'
		});
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Tatort')?.value).toBe('Köln');
	});

	it('zeigt die Fahrzeugbeschreibung, wenn nur Fahrzeugart/Marke gesetzt sind, aber Farbe fehlt', () => {
		const vehicle = makeVehicle({ vehicleType: 'PKW', make: 'Audi', color: '' });
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Fahrzeug')?.value).toBe('PKW · Audi');
	});

	it('zeigt die Fahrzeugbeschreibung, wenn nur die Farbe gesetzt ist', () => {
		const vehicle = makeVehicle({ vehicleType: '', make: '', color: 'Rot' });
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Fahrzeug')?.value).toBe('Rot');
	});

	it('zeigt nur das Datum, wenn die Uhrzeit fehlt', () => {
		const vehicle = makeVehicle({ date: '2026-03-01', time: '' });
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Datum / Uhrzeit')?.value).toBe('01.03.2026');
	});

	it('zeigt nur die Uhrzeit, wenn das Datum fehlt', () => {
		const vehicle = makeVehicle({ date: '', time: '14:30' });
		const rows = buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false });
		expect(findRow(rows, 'Datum / Uhrzeit')?.value).toBe('14:30 Uhr');
	});
});

describe('buildSubmitSummaryRows', () => {
	it('zeigt nur Kennzeichen, Tatort, Zeit, Verstoß, Bußgeld und die Fotoanzahl', () => {
		const rows = buildSubmitSummaryRows(
			makeVehicle({ notes: 'Notiz', impairmentIds: ['sicht-verdeckt'] }),
			incidentTypes
		);
		expect(rows.map((row) => row.label)).toEqual([
			'Kennzeichen',
			'Tatort',
			'Datum / Uhrzeit',
			'Art des Verstoßes',
			'Geschätztes Bußgeld',
			'Gebühren und Auslagen',
			'Geschätzt insgesamt',
			'Fotos'
		]);
	});

	it('zählt die Fotos in Einzahl und Mehrzahl', () => {
		expect(
			buildSubmitSummaryRows(makeVehicle({ photoIds: ['a'] }), incidentTypes).at(-1)?.value
		).toBe('1 Foto');
		expect(
			buildSubmitSummaryRows(makeVehicle({ photoIds: ['a', 'b'] }), incidentTypes).at(-1)?.value
		).toBe('2 Fotos');
	});
});

describe('Abschnitts-Zusammenfassungen', () => {
	it('fasst den Tatort mit Zeit und Adresse zusammen', () => {
		const summary = buildLocationSummary(makeVehicle());
		expect(summary.address.label).toBe('Tatort');
		expect(summary.dateTime.label).toBe('Datum / Uhrzeit');
	});

	it('fasst das Fahrzeug mit Kennzeichen und Beschreibung zusammen', () => {
		expect(buildVehicleDetailsSummaryRows(makeVehicle()).map((row) => row.label)).toEqual([
			'Kennzeichen',
			'Fahrzeug'
		]);
	});

	it('zeigt leere Abschnitte mit Platzhalter', () => {
		const summary = buildLocationSummary(
			makeVehicle({
				date: '',
				time: '',
				locationStreet: '',
				locationPostcode: '',
				locationCity: ''
			})
		);
		expect([summary.address.value, summary.dateTime.value]).toEqual(['—', '—']);
	});
});

describe('Bußgeld-Zeilen', () => {
	const findFineRow = (rows: { label: string; value: string }[], label: string) =>
		rows.find((row) => row.label === label)?.value;

	it('stehen nur in der Zusammenfassung vor dem Absenden und nur bei gewähltem Verstoß', () => {
		const vehicle = makeVehicle({ incidentTypeIds: ['gehweg'], timeMode: 'parkverstoss' });
		const rows = buildSubmitSummaryRows(vehicle, incidentTypes);
		// 25 € liegt unter der Grenze von 55 €: keine Gebühren.
		expect(findFineRow(rows, 'Geschätztes Bußgeld')).toBe('ca. 25 €');
		expect(findFineRow(rows, 'Gebühren und Auslagen')).toBe('keine (Verwarnungsgeld bis 55 €)');
		expect(findFineRow(rows, 'Geschätzt insgesamt')).toBe('ca. 25 € (ohne Gewähr)');
		expect(
			buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: true }).find(
				(row) => row.label === 'Geschätztes Bußgeld'
			)
		).toBeUndefined();
		expect(
			buildSubmitSummaryRows(makeVehicle({ incidentTypeIds: [] }), incidentTypes).find(
				(row) => row.label === 'Geschätztes Bußgeld'
			)
		).toBeUndefined();
	});

	it('rechnen Gebühr und Auslagen ab 56 € Bußgeld mit', () => {
		const vehicle = makeVehicle({ incidentTypeIds: ['gehweg'], timeMode: 'parkverstoss' });
		const rows = buildSubmitSummaryRows(vehicle, [
			{ ...incidentTypes[0], fines: { parking: { base: 70, catalogNumbers: { base: '100000' } } } }
		]);
		expect(findFineRow(rows, 'Gebühren und Auslagen')).toBe('25 € + 3,50 € = 28,50 €');
		expect(findFineRow(rows, 'Geschätzt insgesamt')).toBe('ca. 98,50 € (ohne Gewähr)');
	});
});

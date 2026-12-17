import { describe, expect, it, vi } from 'vitest';
import type { HistoryEntry, HistoryIncident } from './db';
import { createPreviousReportFinder, findEntriesForVehicle } from './findPreviousReports';

const entry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
	id: 'e1',
	timestamp: Date.UTC(2026, 11, 3, 10, 0),
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4, 50667 Köln',
	incidentTypeLabels: [],
	licensePlate: 'K-AB1234',
	licensePlateCountry: 'D',
	thumbnails: [],
	...overrides
});

const incident = (overrides: Partial<HistoryIncident> = {}): HistoryIncident => ({
	cityId: 'koeln',
	timeMode: 'halteverstoss',
	date: '2026-12-01',
	time: '18:15',
	location: { street: 'Domkloster', postcode: '50667', city: 'Köln' },
	licensePlateCountry: 'D',
	licensePlate: 'K-AB1234',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: [],
	incidentTypeLabels: [],
	impairmentIds: [],
	impairmentLabels: [],
	endangeredPersonIds: [],
	endangeredPersonLabels: [],
	mentionPreviousReports: false,
	email: { recipient: 'a@example.org', mode: 'live', subject: 's', body: 'b' },
	...overrides
});

const noExif = async () => ({ date: null, time: null });

describe('findEntriesForVehicle', () => {
	const entries = [entry({ id: 'a' }), entry({ id: 'b', licensePlate: 'K-CD5678' })];

	it('erkennt das Kennzeichen trotz anderer Schreibweise', () => {
		expect(findEntriesForVehicle(entries, 'K AB 1234', 'D').map((e) => e.id)).toEqual(['a']);
		expect(findEntriesForVehicle(entries, 'k-ab1234', 'D').map((e) => e.id)).toEqual(['a']);
	});

	it('behandelt ein leeres Land und „DE“ wie Deutschland', () => {
		expect(findEntriesForVehicle(entries, 'K-AB1234', '')).toHaveLength(1);
		expect(findEntriesForVehicle(entries, 'K-AB1234', 'DE')).toHaveLength(1);
		expect(
			findEntriesForVehicle([entry({ licensePlateCountry: '' })], 'K-AB1234', 'D')
		).toHaveLength(1);
	});

	it('zählt Demo-Sendungen nicht, Einträge ohne gespeicherten Modus aber schon', () => {
		const demo = entry({
			id: 'demo',
			incident: incident({
				email: { recipient: 'a@example.org', mode: 'demo', subject: 's', body: 'b' }
			})
		});
		const legacy = entry({ id: 'alt' });
		const live = entry({ id: 'live', incident: incident() });
		expect(
			findEntriesForVehicle([demo, legacy, live], 'K-AB1234', 'D').map(({ id }) => id)
		).toEqual(['alt', 'live']);
	});

	it('ignoriert bei ausländischen Kennzeichen Leerzeichen und Bindestriche', () => {
		const foreign = [entry({ id: 'nl', licensePlate: 'AB-123-C', licensePlateCountry: 'NL' })];
		expect(findEntriesForVehicle(foreign, 'ab 123 c', 'NL')).toHaveLength(1);
		expect(findEntriesForVehicle(foreign, 'AB123C', 'nl')).toHaveLength(1);
		expect(findEntriesForVehicle(foreign, 'AB123C', 'PL')).toEqual([]);
		expect(findEntriesForVehicle(foreign, 'AB124C', 'NL')).toEqual([]);
	});

	it('unterscheidet andere Länder', () => {
		expect(findEntriesForVehicle(entries, 'K-AB1234', 'NL')).toEqual([]);
	});

	it('liefert bei leerem Kennzeichen keine Treffer, auch nicht für Einträge ohne Kennzeichen', () => {
		const withoutPlate = [entry({ licensePlate: undefined })];
		expect(findEntriesForVehicle(withoutPlate, '  ', 'D')).toEqual([]);
		expect(findEntriesForVehicle(withoutPlate, '', 'D')).toEqual([]);
	});
});

describe('createPreviousReportFinder', () => {
	it('bevorzugt die gespeicherte Tatzeit des Vorfalls', async () => {
		const readExif = vi.fn(noExif);
		const finder = createPreviousReportFinder(readExif);
		const reports = await finder.find(
			[entry({ incident: incident({ timeMode: 'parkverstoss', endTime: '19:40' }) })],
			'K-AB1234',
			'D'
		);
		expect(reports).toEqual([
			{
				date: '2026-12-01',
				time: '18:15',
				endTime: '19:40',
				location: 'Domkloster 4, 50667 Köln',
				source: 'incident'
			}
		]);
		expect(readExif).not.toHaveBeenCalled();
	});

	it('nutzt ohne Vorfall die früheste EXIF-Aufnahmezeit der Fotos', async () => {
		const early = new Blob(['early']);
		const late = new Blob(['late']);
		const readExif = vi.fn(async (blob: Blob) =>
			blob === early ? { date: '2026-11-20', time: '07:05' } : { date: '2026-11-20', time: '07:30' }
		);
		const reports = await createPreviousReportFinder(readExif).find(
			[entry({ thumbnails: [late, early] })],
			'K-AB1234',
			'D'
		);
		expect(reports).toEqual([
			{ date: '2026-11-20', time: '07:05', location: 'Domkloster 4, 50667 Köln', source: 'photo' }
		]);
	});

	it('fällt ohne EXIF oder bei Lesefehlern auf den Versandtag zurück', async () => {
		const failing = vi.fn().mockRejectedValue(new Error('kaputt'));
		const reports = await createPreviousReportFinder(failing).find(
			[entry({ thumbnails: [new Blob(['x'])] })],
			'K-AB1234',
			'D'
		);
		expect(reports).toEqual([
			{ date: '2026-12-03', location: 'Domkloster 4, 50667 Köln', source: 'submission' }
		]);
	});

	it('sortiert nach Tatzeit und liest EXIF nur für Treffer und nur einmal', async () => {
		const readExif = vi.fn(noExif);
		const finder = createPreviousReportFinder(readExif);
		const entries = [
			entry({ id: 'neu', incident: incident({ date: '2026-12-10' }) }),
			entry({ id: 'alt', thumbnails: [new Blob(['a'])] }),
			entry({ id: 'fremd', licensePlate: 'K-ZZ9', thumbnails: [new Blob(['b'])] })
		];

		const first = await finder.find(entries, 'K-AB1234', 'D');
		await finder.find(entries, 'K-AB1234', 'D');

		expect(first.map((r) => r.date)).toEqual(['2026-12-03', '2026-12-10']);
		expect(readExif).toHaveBeenCalledTimes(1);
	});

	it('liefert die Versandtage in Berliner Zeit', async () => {
		// 23:30 UTC am 3.12. ist in Berlin bereits der 4.12.
		const reports = await createPreviousReportFinder(noExif).find(
			[entry({ timestamp: Date.UTC(2026, 11, 3, 23, 30) })],
			'K-AB1234',
			'D'
		);
		expect(reports[0].date).toBe('2026-12-04');
	});

	it('liefert ohne Treffer eine leere Liste', async () => {
		expect(await createPreviousReportFinder(noExif).find([entry()], 'M-XY1', 'D')).toEqual([]);
	});
});

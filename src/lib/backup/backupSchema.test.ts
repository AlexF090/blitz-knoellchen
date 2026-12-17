import { describe, expect, it } from 'vitest';
import type { HistoryEntry, HistoryIncident, UserProfile } from '#lib/history/db.ts';
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup, serializeBackup } from './backupSchema.ts';

const makeEntry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
	id: 'entry-1',
	timestamp: 1_700_000_000_000,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4, 50667 Köln',
	incidentTypeLabels: ['Parken auf dem Gehweg'],
	licensePlate: 'K-AB1234',
	fineEstimate: { min: 55, max: 70 },
	thumbnails: [new Blob(['jpeg-bytes'], { type: 'image/jpeg' })],
	...overrides
});

const profile: UserProfile = {
	firstName: 'Max',
	lastName: 'Mustermann',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'max@example.com',
	phone: '0221 123'
};

const validFile = (overrides: Record<string, unknown> = {}) =>
	JSON.stringify({
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		exportedAt: '2026-12-15T10:00:00.000Z',
		history: [],
		...overrides
	});

const serializedEntry = (overrides: Record<string, unknown> = {}) => ({
	id: 'a',
	timestamp: 1,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Straße 1',
	incidentTypeLabels: [],
	thumbnails: [],
	...overrides
});

describe('serializeBackup / parseBackup', () => {
	it('überlebt einen Round-Trip inklusive Vorschaubild-Blob und Profil', async () => {
		const text = await serializeBackup(
			[makeEntry()],
			profile,
			new Date('2026-12-15T10:00:00.000Z')
		);
		const result = parseBackup(text);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.exportedAt).toBe('2026-12-15T10:00:00.000Z');
		expect(result.profile).toEqual(profile);
		expect(result.history).toHaveLength(1);
		const [restored] = result.history;
		expect(restored).toMatchObject({ id: 'entry-1', licensePlate: 'K-AB1234' });
		expect(restored.fineEstimate).toEqual({ min: 55, max: 70 });
		expect(restored.thumbnails[0].type).toBe('image/jpeg');
		expect(await restored.thumbnails[0].text()).toBe('jpeg-bytes');
	});

	it('überlebt einen Round-Trip mit binären JPEG-Bytes und Bußgeld-Schätzung', async () => {
		const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x80, 0xff]);
		const text = await serializeBackup(
			[
				makeEntry({
					fineEstimate: { min: 25, max: 100 },
					thumbnails: [new Blob([jpegBytes], { type: 'image/jpeg' })]
				})
			],
			undefined
		);
		const result = parseBackup(text);

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const [restored] = result.history;
		expect(restored.fineEstimate).toEqual({ min: 25, max: 100 });
		expect(restored.thumbnails[0].type).toBe('image/jpeg');
		expect(new Uint8Array(await restored.thumbnails[0].arrayBuffer())).toEqual(jpegBytes);
	});

	it('lässt das Profil weg, wenn es keines gibt', async () => {
		const result = parseBackup(await serializeBackup([], undefined));
		expect(result).toMatchObject({ ok: true, profile: undefined, history: [] });
	});

	it('lehnt kaputtes JSON ab', () => {
		expect(parseBackup('{nope')).toEqual({
			ok: false,
			error: 'Die Datei ist keine gültige Sicherung (kein lesbares JSON).'
		});
	});

	it('lehnt ein falsches Format ab', () => {
		expect(parseBackup(validFile({ format: 'anderes' }))).toMatchObject({ ok: false });
		expect(parseBackup('[]')).toMatchObject({ ok: false });
		expect(parseBackup('null')).toMatchObject({ ok: false });
	});

	it('lehnt eine unbekannte Version ab', () => {
		const result = parseBackup(validFile({ version: 2 }));
		expect(result).toMatchObject({ ok: false });
		expect(!result.ok && result.error).toContain('unbekannte Version');
	});

	it('lehnt eine Sicherung ohne Historie oder Zeitstempel ab', () => {
		expect(parseBackup(validFile({ history: undefined }))).toMatchObject({ ok: false });
		expect(parseBackup(validFile({ exportedAt: 5 }))).toMatchObject({ ok: false });
	});

	it.each([
		['fehlende id', { id: undefined }],
		['leere id', { id: '' }],
		['Zeitstempel als Text', { timestamp: 'heute' }],
		['unendlicher Zeitstempel', { timestamp: null }],
		['Labels keine Liste', { incidentTypeLabels: 'Gehweg' }],
		['falscher optionaler Typ', { licensePlate: 42 }],
		['falsche Bußgeld-Schätzung', { fineEstimate: { min: 'a', max: 1 } }],
		['Mindestbetrag über Höchstbetrag', { fineEstimate: { min: 80, max: 55 } }],
		['Foto keine Data-URL', { thumbnails: ['kein-bild'] }],
		['Foto kein Bild-Medientyp', { thumbnails: ['data:text/html;base64,AAAA'] }],
		['Fotos keine Liste', { thumbnails: 'x' }]
	])('lehnt die ganze Datei bei fehlerhaftem Eintrag ab: %s', (_name, overrides) => {
		const text = validFile({ history: [serializedEntry(), serializedEntry(overrides)] });
		expect(parseBackup(text)).toEqual({
			ok: false,
			error: 'Die Sicherung enthält fehlerhafte Einträge.'
		});
	});

	it('lehnt einen Eintrag ab, der kein Objekt ist', () => {
		expect(parseBackup(validFile({ history: ['x'] }))).toMatchObject({ ok: false });
	});

	it('lehnt ein fehlerhaftes Profil ab', () => {
		const result = parseBackup(validFile({ profile: { firstName: 'Max' } }));
		expect(result).toEqual({ ok: false, error: 'Das Profil in der Sicherung ist fehlerhaft.' });
	});

	describe('Historie-Vorfall in der Sicherung', () => {
		const incident: HistoryIncident = {
			cityId: 'bonn',
			timeMode: 'parkverstoss',
			date: '2026-12-03',
			time: '18:15',
			endTime: '19:40',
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
			incidentTypeLabels: ['Parken auf dem Gehweg'],
			impairmentIds: [],
			impairmentLabels: [],
			endangeredPersonIds: [],
			endangeredPersonLabels: [],
			mentionPreviousReports: false,
			email: { recipient: 'a@example.org', mode: 'demo', subject: 'S', body: 'B' }
		};

		it('überlebt einen Round-Trip mit und ohne incident', async () => {
			const text = await serializeBackup(
				[makeEntry({ id: 'mit', incident }), makeEntry({ id: 'ohne' })],
				undefined
			);
			const result = parseBackup(text);

			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.history[0].incident).toEqual(incident);
			expect(result.history[1]).not.toHaveProperty('incident');
		});

		it.each([
			['unbekannter Zeitmodus', { ...incident, timeMode: 'egal' }],
			['ungültiges Datum', { ...incident, date: '03.12.2026' }],
			['ungültige Uhrzeit', { ...incident, time: '25:00' }],
			['fehlende E-Mail', { ...incident, email: undefined }],
			['falscher Modus der E-Mail', { ...incident, email: { ...incident.email, mode: 'test' } }],
			['Ort ohne Postleitzahl', { ...incident, location: { street: 'x', city: 'y' } }],
			['Labels kein Array', { ...incident, incidentTypeLabels: 'gehweg' }],
			['mentionPreviousReports kein Boolean', { ...incident, mentionPreviousReports: 'ja' }]
		])('lehnt einen Eintrag mit %s ab', (_name, brokenIncident) => {
			const result = parseBackup(
				validFile({ history: [serializedEntry({ incident: brokenIncident })] })
			);
			expect(result.ok).toBe(false);
		});

		it('ordnet Vorfälle aus Sicherungen ohne Stadt der Bußgeldstelle Köln zu', () => {
			const incidentWithoutCity: Partial<HistoryIncident> = { ...incident };
			delete incidentWithoutCity.cityId;
			const result = parseBackup(
				validFile({ history: [serializedEntry({ incident: incidentWithoutCity })] })
			);

			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.history[0].incident).toEqual({ ...incident, cityId: 'koeln' });
		});

		it('behält die Stadt eines Vorfalls, die diese App-Version nicht kennt', () => {
			const result = parseBackup(
				validFile({ history: [serializedEntry({ incident: { ...incident, cityId: 'berlin' } })] })
			);

			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.history[0].incident?.cityId).toBe('berlin');
		});

		it('ordnet Vorfälle mit leerer Stadt wie die Datenbank-Migration der Bußgeldstelle Köln zu', () => {
			const result = parseBackup(
				validFile({ history: [serializedEntry({ incident: { ...incident, cityId: '' } })] })
			);

			expect(result.ok).toBe(true);
			if (!result.ok) return;
			expect(result.history[0].incident?.cityId).toBe('koeln');
		});

		it('lehnt einen Vorfall ab, dessen Stadt keine Zeichenkette ist', () => {
			const result = parseBackup(
				validFile({ history: [serializedEntry({ incident: { ...incident, cityId: 7 } })] })
			);
			expect(result.ok).toBe(false);
		});

		it('akzeptiert alte Sicherungen ohne incident', () => {
			expect(parseBackup(validFile({ history: [serializedEntry()] })).ok).toBe(true);
		});
	});
});

import { describe, expect, it } from 'vitest';
import type { HistoryEntry, UserProfile } from '#lib/history/db.ts';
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
		['Foto keine Data-URL', { thumbnails: ['kein-bild'] }],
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
});

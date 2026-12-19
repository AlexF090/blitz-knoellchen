import { describe, expect, it } from 'vitest';
import { makeHistoryEntry as makeEntry, makeIncident } from './historyEntryFixture.ts';
import { mergeHistory, needsDecision } from './mergeHistory.ts';

const ids = (entries: { id: string }[]) => entries.map((entry) => entry.id);

describe('mergeHistory', () => {
	it('übernimmt aus einer Obermenge nur die fehlenden Einträge', async () => {
		const local = ['1', '2', '3'].map((id) => makeEntry(id));
		const incoming = ['1', '2', '3', '4', '5', '6'].map((id) => makeEntry(id));
		const result = await mergeHistory(local, incoming);
		expect(ids(result.added)).toEqual(['4', '5', '6']);
		expect(result.alreadyPresent).toBe(3);
		expect(needsDecision(result)).toBe(false);
	});

	it('übernimmt fremde Einträge vollständig', async () => {
		const local = ['1', '2', '3'].map((id) => makeEntry(id));
		const incoming = ['4', '5', '6'].map((id) => makeEntry(id));
		const result = await mergeHistory(local, incoming);
		expect(ids(result.added)).toEqual(['4', '5', '6']);
		expect(result.alreadyPresent).toBe(0);
	});

	it('meldet gleiche id mit abweichendem Inhalt als Konflikt', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { notes: 'lokal' })],
			[makeEntry('a', { notes: 'Sicherung' })]
		);
		expect(result.added).toEqual([]);
		expect(result.conflicts).toHaveLength(1);
		expect(result.conflicts[0].differences).toEqual([
			{ label: 'Notizen', localValue: 'lokal', incomingValue: 'Sicherung' }
		]);
		expect(needsDecision(result)).toBe(true);
	});

	it('behandelt fehlende und leere optionale Felder als gleich', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { notes: '', impairmentLabels: [], incident: makeIncident() })],
			[makeEntry('a', { incident: makeIncident({ notes: '', endTime: undefined }) })]
		);
		expect(result.conflicts).toEqual([]);
		expect(result.alreadyPresent).toBe(1);
	});

	it('behandelt eine leere Stadt wie die Standardstadt', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { incident: makeIncident({ cityId: 'koeln' }) })],
			[makeEntry('a', { incident: makeIncident({ cityId: '' }) })]
		);
		expect(result.conflicts).toEqual([]);
	});

	it('erkennt abweichende Fotos', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { thumbnails: [new Blob(['x'], { type: 'image/jpeg' })] })],
			[makeEntry('a', { thumbnails: [new Blob(['y'], { type: 'image/jpeg' })] })]
		);
		expect(result.conflicts[0].differences).toEqual([
			{ label: 'Fotos', localValue: '1 Foto', incomingValue: '1 Foto, andere Bilder' }
		]);
	});

	it('meldet einen Eintrag mit anderer id, aber gleichem Vorfall als mögliche Dublette', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { incident: makeIncident({ licensePlate: 'K-AB1234' }) })],
			[makeEntry('b', { incident: makeIncident({ licensePlate: 'K AB 1234' }) })]
		);
		expect(result.added).toEqual([]);
		expect(result.possibleDuplicates.map(({ local, incoming }) => [local.id, incoming.id])).toEqual(
			[['a', 'b']]
		);
	});

	it('übernimmt einen Eintrag mit gleichem Kennzeichen zu anderer Tatzeit ohne Rückfrage', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { incident: makeIncident() })],
			[makeEntry('b', { incident: makeIncident({ time: '08:30' }) })]
		);
		expect(ids(result.added)).toEqual(['b']);
		expect(result.possibleDuplicates).toEqual([]);
	});

	it('hält ältere Einträge ohne Vorfall nie für Dubletten', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { licensePlate: 'K-AB1234' })],
			[makeEntry('b', { licensePlate: 'K-AB1234' })]
		);
		expect(ids(result.added)).toEqual(['b']);
	});

	it('hält Einträge ohne Kennzeichen nie für Dubletten', async () => {
		const result = await mergeHistory(
			[makeEntry('a', { incident: makeIncident({ licensePlate: '' }) })],
			[makeEntry('b', { incident: makeIncident({ licensePlate: '' }) })]
		);
		expect(ids(result.added)).toEqual(['b']);
	});

	it('zählt doppelte ids innerhalb der Datei nur einmal', async () => {
		const result = await mergeHistory([], [makeEntry('a'), makeEntry('a')]);
		expect(result.added).toHaveLength(1);
		expect(result.alreadyPresent).toBe(1);
	});

	it('liefert bei leerer Sicherung nichts', async () => {
		expect(await mergeHistory([makeEntry('a')], [])).toEqual({
			added: [],
			alreadyPresent: 0,
			conflicts: [],
			possibleDuplicates: []
		});
	});
});

import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '#lib/history/db.ts';
import { mergeHistory } from './mergeHistory.ts';

const makeEntry = (id: string, overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
	id,
	timestamp: 1,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4',
	incidentTypeLabels: ['Gehweg'],
	thumbnails: [],
	...overrides
});

describe('mergeHistory', () => {
	it('übernimmt nur Einträge mit unbekannter id', () => {
		const result = mergeHistory([makeEntry('a')], [makeEntry('a'), makeEntry('b')]);
		expect(result.added.map((entry) => entry.id)).toEqual(['b']);
		expect(result.alreadyPresent).toBe(1);
	});

	it('behält vorhandene Einträge, auch wenn die Sicherung abweicht', () => {
		const result = mergeHistory([makeEntry('a', { notes: 'lokal' })], [makeEntry('a')]);
		expect(result.added).toEqual([]);
	});

	it('zählt doppelte ids innerhalb der Datei nur einmal', () => {
		const result = mergeHistory([], [makeEntry('a'), makeEntry('a')]);
		expect(result.added).toHaveLength(1);
		expect(result.alreadyPresent).toBe(1);
	});

	it('liefert bei leerer Sicherung nichts', () => {
		expect(mergeHistory([makeEntry('a')], [])).toEqual({ added: [], alreadyPresent: 0 });
	});
});

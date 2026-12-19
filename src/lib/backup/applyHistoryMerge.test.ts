import { describe, expect, it } from 'vitest';
import { buildWritePlan, describeWritePlan, type MergeDecisions } from './applyHistoryMerge.ts';
import { makeHistoryEntry as makeEntry } from './historyEntryFixture.ts';
import type { HistoryMerge } from './mergeHistory.ts';

const merge: HistoryMerge = {
	added: [makeEntry('new')],
	alreadyPresent: 2,
	conflicts: [
		{ local: makeEntry('c1'), incoming: makeEntry('c1', { notes: 'x' }), differences: [] },
		{ local: makeEntry('c2'), incoming: makeEntry('c2', { notes: 'y' }), differences: [] }
	],
	possibleDuplicates: [
		{ local: makeEntry('l1'), incoming: makeEntry('d1') },
		{ local: makeEntry('l2'), incoming: makeEntry('d2') }
	]
};

const noDecisions: MergeDecisions = { conflicts: new Map(), duplicates: new Map() };

describe('buildWritePlan', () => {
	it('schreibt ohne Entscheidung nur neue Einträge und lässt die App unverändert', () => {
		const plan = buildWritePlan(merge, noDecisions);
		expect(plan.entries.map((entry) => entry.id)).toEqual(['new']);
		expect(plan).toMatchObject({
			added: 1,
			alreadyPresent: 2,
			replaced: 0,
			keptLocal: 2,
			skippedDuplicates: 2
		});
	});

	it('übernimmt gewählte Stände aus der Sicherung und gewählte Dubletten', () => {
		const plan = buildWritePlan(merge, {
			conflicts: new Map([
				['c1', 'useBackup'],
				['c2', 'keepLocal']
			]),
			duplicates: new Map([['d2', 'keepBoth']])
		});
		expect(plan.entries.map((entry) => entry.id)).toEqual(['new', 'd2', 'c1']);
		expect(plan.entries.at(-1)?.notes).toBe('x');
		expect(plan).toMatchObject({ added: 2, replaced: 1, keptLocal: 1, skippedDuplicates: 1 });
	});
});

describe('describeWritePlan', () => {
	it('nennt ohne Konflikte nur Neue und Vorhandene', () => {
		expect(
			describeWritePlan({
				entries: [],
				added: 1,
				alreadyPresent: 0,
				replaced: 0,
				keptLocal: 0,
				skippedDuplicates: 0
			})
		).toBe('1 neue Meldung übernommen, 0 bereits vorhanden.');
	});

	it('nennt Aktualisierte, Behaltene und weggelassene Dubletten', () => {
		expect(
			describeWritePlan({
				entries: [],
				added: 2,
				alreadyPresent: 3,
				replaced: 1,
				keptLocal: 2,
				skippedDuplicates: 1
			})
		).toBe(
			'2 neue Meldungen übernommen, 3 bereits vorhanden, 1 Meldung aus der Sicherung aktualisiert, 2 Meldungen wie in der App behalten, 1 mögliche Dublette nicht übernommen.'
		);
	});

	it('nennt mehrere weggelassene Dubletten im Plural', () => {
		expect(
			describeWritePlan({
				entries: [],
				added: 0,
				alreadyPresent: 0,
				replaced: 0,
				keptLocal: 0,
				skippedDuplicates: 2
			})
		).toBe(
			'0 neue Meldungen übernommen, 0 bereits vorhanden, 2 mögliche Dubletten nicht übernommen.'
		);
	});
});

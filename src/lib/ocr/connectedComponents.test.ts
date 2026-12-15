import { describe, expect, it } from 'vitest';
import { findConnectedComponents } from './connectedComponents';

const maskOf = (...rows: string[]): { mask: number[]; width: number; height: number } => ({
	mask: rows.flatMap((row) => [...row].map((cell) => (cell === '#' ? 1 : 0))),
	width: rows[0].length,
	height: rows.length
});

describe('findConnectedComponents', () => {
	it('findet getrennte Flächen mit Rahmen und Größe', () => {
		const { mask, width, height } = maskOf('##..#', '#...#', '.....', '..##.');

		expect(findConnectedComponents(mask, width, height)).toEqual([
			{ left: 0, top: 0, right: 1, bottom: 1, area: 3 },
			{ left: 4, top: 0, right: 4, bottom: 1, area: 2 },
			{ left: 2, top: 3, right: 3, bottom: 3, area: 2 }
		]);
	});

	it('verbindet nur waagerecht und senkrecht, nicht diagonal', () => {
		const { mask, width, height } = maskOf('#.', '.#');

		expect(findConnectedComponents(mask, width, height)).toHaveLength(2);
	});

	it('folgt verwinkelten Formen über alle vier Richtungen', () => {
		const { mask, width, height } = maskOf('###', '..#', '###', '#..');

		expect(findConnectedComponents(mask, width, height)).toEqual([
			{ left: 0, top: 0, right: 2, bottom: 3, area: 8 }
		]);
	});

	it('liefert für eine leere Maske nichts', () => {
		expect(findConnectedComponents([0, 0, 0, 0], 2, 2)).toEqual([]);
	});
});

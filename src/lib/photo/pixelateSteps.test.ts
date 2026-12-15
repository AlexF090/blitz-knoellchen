import { describe, expect, it } from 'vitest';
import type { PhotoEntry } from '#lib/validation/formSchema.ts';
import {
	appendPixelateStep,
	findUndoStep,
	removePixelateStep,
	type PixelateStep
} from './pixelateSteps.ts';

const photo = (id: string): PhotoEntry => ({
	id,
	blob: new Blob([id]),
	fileName: `${id}.jpg`,
	gps: null,
	date: null,
	time: null
});
const step = (beforeId: string, afterId: string): PixelateStep => ({
	before: photo(beforeId),
	after: photo(afterId)
});

describe('pixelateSteps', () => {
	it('hängt Schritte hinten an, ohne die Liste zu verändern', () => {
		const first = step('a', 'a2');
		const original: PixelateStep[] = [];
		const result = appendPixelateStep(original, first);
		expect(original).toEqual([]);
		expect(result).toEqual([first]);
	});

	it('findet nur den Schritt des gezeigten Fotos', () => {
		const forFirst = step('a', 'a2');
		const forSecond = step('b', 'b2');
		const steps = [forFirst, forSecond];
		expect(findUndoStep(steps, 'a2')).toBe(forFirst);
		expect(findUndoStep(steps, 'b2')).toBe(forSecond);
		expect(findUndoStep(steps, 'c')).toBeUndefined();
	});

	it('liefert bei mehreren Schritten desselben Fotos den jüngsten', () => {
		const older = step('a', 'a2');
		const newer = step('a2', 'a3');
		expect(findUndoStep([older, newer], 'a3')).toBe(newer);
		expect(findUndoStep([older], 'a3')).toBeUndefined();
	});

	it('liefert ohne Foto keinen Schritt', () => {
		expect(findUndoStep([step('a', 'a2')], undefined)).toBeUndefined();
	});

	it('entfernt genau den angegebenen Schritt', () => {
		const first = step('a', 'a2');
		const second = step('b', 'b2');
		expect(removePixelateStep([first, second], first)).toEqual([second]);
	});
});

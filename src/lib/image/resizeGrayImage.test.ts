import { describe, expect, it } from 'vitest';
import type { GrayImage } from './rasterImages';
import { resizeGrayImage } from './resizeGrayImage';

const makeImage = (width: number, height: number, values: number[]): GrayImage => ({
	data: new Uint8ClampedArray(values),
	width,
	height
});

describe('resizeGrayImage', () => {
	it('liefert die gewünschte Größe', () => {
		const result = resizeGrayImage(makeImage(2, 2, [0, 0, 0, 0]), 5, 3);

		expect([result.width, result.height, result.data.length]).toEqual([5, 3, 15]);
	});

	it('erhält eine einfarbige Fläche exakt', () => {
		const result = resizeGrayImage(makeImage(3, 2, Array(6).fill(137)), 9, 6);

		expect(new Set(result.data)).toEqual(new Set([137]));
	});

	it('bleibt bei gleicher Größe unverändert', () => {
		const values = [0, 50, 100, 150, 200, 250];

		expect([...resizeGrayImage(makeImage(3, 2, values), 3, 2).data]).toEqual(values);
	});

	it('vergrößert eine Kante steigend und auf den Wertebereich begrenzt', () => {
		const result = resizeGrayImage(makeImage(4, 1, [0, 0, 255, 255]), 16, 1);
		const row = [...result.data];

		expect(row[0]).toBe(0);
		expect(row[15]).toBe(255);
		expect(row[7]).toBeGreaterThan(row[5]);
		expect(row[10]).toBeGreaterThan(row[7]);
	});
});

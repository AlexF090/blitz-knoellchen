import { describe, expect, it } from 'vitest';
import { histogramOf, otsuThreshold } from './otsuThreshold';

describe('histogramOf', () => {
	it('zählt jeden Wert in seiner Stufe', () => {
		const histogram = histogramOf([0, 5, 5, 255]);

		expect(histogram).toHaveLength(256);
		expect([histogram[0], histogram[5], histogram[255]]).toEqual([1, 2, 1]);
	});
});

describe('otsuThreshold', () => {
	it('trennt zwei Gruppen zwischen ihren Werten', () => {
		const threshold = otsuThreshold(histogramOf([20, 22, 25, 200, 210, 220]));

		expect(threshold).toBeGreaterThanOrEqual(25);
		expect(threshold).toBeLessThan(200);
	});

	it('liefert bei nur einer Stufe diese Stufe', () => {
		expect(otsuThreshold(histogramOf([90, 90, 90]))).toBe(90);
	});

	it('liefert bei leerem Histogramm 0', () => {
		expect(otsuThreshold(new Uint32Array(256))).toBe(0);
	});
});

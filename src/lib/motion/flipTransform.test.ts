import { describe, expect, it } from 'vitest';
import { computeFlipTransform, isRectVisible } from './flipTransform.ts';

describe('computeFlipTransform', () => {
	it('liefert die Identität, wenn Ursprung und Ziel gleich sind', () => {
		const rect = { left: 10, top: 20, width: 100, height: 50 };
		expect(computeFlipTransform(rect, rect)).toEqual({
			translateX: 0,
			translateY: 0,
			scale: 1,
			clipInsetX: 0,
			clipInsetY: 0
		});
	});

	it('verschiebt die Mittelpunkte aufeinander', () => {
		const from = { left: 0, top: 0, width: 100, height: 100 };
		const to = { left: 0, top: 200, width: 400, height: 300 };
		const result = computeFlipTransform(from, to);
		expect(result?.translateX).toBe(-150);
		expect(result?.translateY).toBe(-300);
	});

	it('beschneidet das Ziel seitlich, wenn der Ursprung quadratisch und das Ziel breiter ist', () => {
		const from = { left: 0, top: 0, width: 100, height: 100 };
		const to = { left: 0, top: 0, width: 400, height: 300 };
		const result = computeFlipTransform(from, to);
		expect(result?.scale).toBeCloseTo(100 / 300);
		expect(result?.clipInsetX).toBeCloseTo((400 - 300) / 2);
		expect(result?.clipInsetY).toBe(0);
	});

	it('gibt null zurück, wenn ein Rechteck keine Fläche hat', () => {
		const rect = { left: 0, top: 0, width: 10, height: 10 };
		expect(computeFlipTransform({ ...rect, width: 0 }, rect)).toBeNull();
		expect(computeFlipTransform(rect, { ...rect, height: 0 })).toBeNull();
	});
});

describe('isRectVisible', () => {
	const viewport = { width: 400, height: 800 };

	it('erkennt ein Rechteck im Viewport', () => {
		expect(isRectVisible({ left: 10, top: 10, width: 50, height: 50 }, viewport)).toBe(true);
	});

	it('erkennt Rechtecke ohne Fläche oder außerhalb des Viewports als unsichtbar', () => {
		expect(isRectVisible({ left: 0, top: 0, width: 0, height: 0 }, viewport)).toBe(false);
		expect(isRectVisible({ left: 0, top: 900, width: 50, height: 50 }, viewport)).toBe(false);
		expect(isRectVisible({ left: -60, top: 0, width: 50, height: 50 }, viewport)).toBe(false);
	});
});

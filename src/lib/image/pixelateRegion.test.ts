import { describe, expect, it } from 'vitest';
import { pixelBlockSize, pixelateRegion } from './pixelateRegion';
import type { RgbaImage } from './rasterImages';

/** Bild mit waagerechtem Verlauf: Rot steigt je Spalte um 10, Grün je Zeile um 10. */
const gradient = (width: number, height: number): RgbaImage => {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			data.set([x * 10, y * 10, 50, 255], (y * width + x) * 4);
		}
	}
	return { data, width, height };
};

const pixelAt = (image: RgbaImage, x: number, y: number) =>
	Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));

describe('pixelBlockSize', () => {
	it('nimmt ein Vierzigstel der längeren Kante', () => {
		expect(pixelBlockSize(1600, 1200)).toBe(40);
		expect(pixelBlockSize(900, 1600)).toBe(40);
	});

	it('bleibt bei kleinen Bildern bei mindestens acht Bildpunkten', () => {
		expect(pixelBlockSize(100, 50)).toBe(8);
	});
});

describe('pixelateRegion', () => {
	it('füllt jeden Block mit dem Mittelwert seiner Bildpunkte', () => {
		const result = pixelateRegion(gradient(4, 4), { x: 0, y: 0, width: 4, height: 4 }, 2);

		// Block links oben: Rot 0/10, Grün 0/10 → Mittelwert 5.
		expect(pixelAt(result, 0, 0)).toEqual([5, 5, 50, 255]);
		expect(pixelAt(result, 1, 1)).toEqual([5, 5, 50, 255]);
		expect(pixelAt(result, 3, 3)).toEqual([25, 25, 50, 255]);
	});

	it('lässt Bildpunkte außerhalb des Rechtecks und das Eingabebild unverändert', () => {
		const image = gradient(6, 6);
		const result = pixelateRegion(image, { x: 2, y: 2, width: 2, height: 2 }, 2);

		expect(pixelAt(result, 2, 2)).toEqual([25, 25, 50, 255]);
		expect(pixelAt(result, 0, 0)).toEqual([0, 0, 50, 255]);
		expect(pixelAt(result, 5, 5)).toEqual([50, 50, 50, 255]);
		expect(pixelAt(image, 2, 2)).toEqual([20, 20, 50, 255]);
	});

	it('begrenzt das Rechteck auf das Bild und mittelt angeschnittene Blöcke nur über ihre Bildpunkte', () => {
		const result = pixelateRegion(gradient(3, 3), { x: -5, y: 1.4, width: 100, height: 100 }, 2);

		expect(pixelAt(result, 0, 0)).toEqual([0, 0, 50, 255]);
		// Zeilen 1 bis 2, Spalte 2 bildet einen angeschnittenen Block.
		expect(pixelAt(result, 2, 1)).toEqual([20, 15, 50, 255]);
		expect(pixelAt(result, 0, 2)).toEqual([5, 15, 50, 255]);
	});
});

import { describe, expect, it } from 'vitest';
import { stretchGrayscaleContrast } from './stretchGrayscaleContrast';

const makePixels = (...colors: [number, number, number][]): Uint8ClampedArray =>
	new Uint8ClampedArray(colors.flatMap(([red, green, blue]) => [red, green, blue, 255]));

describe('stretchGrayscaleContrast', () => {
	it('wandelt Farbe in Graustufen um und streckt auf den vollen Bereich', () => {
		const pixels = makePixels([100, 100, 100], [140, 140, 140]);

		stretchGrayscaleContrast(pixels);

		expect([...pixels]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
	});

	it('macht aus Blau und Weiß unterscheidbare Graustufen mit gleichen Kanälen', () => {
		const pixels = makePixels([11, 61, 145], [255, 255, 255]);

		stretchGrayscaleContrast(pixels);

		expect(pixels[0]).toBe(0);
		expect(pixels[0]).toBe(pixels[1]);
		expect(pixels[1]).toBe(pixels[2]);
		expect(pixels[4]).toBe(255);
	});

	it('ignoriert einzelne Ausreißer beim Strecken', () => {
		const pixels = makePixels(
			...Array.from({ length: 98 }, (): [number, number, number] => [100, 100, 100]),
			[0, 0, 0],
			[255, 255, 255]
		);
		for (let index = 0; index < 49; index++)
			pixels[index * 4] = pixels[index * 4 + 1] = pixels[index * 4 + 2] = 110;

		stretchGrayscaleContrast(pixels);

		expect(pixels[0]).toBe(255);
		expect(pixels[98 * 4]).toBe(0);
	});

	it('lässt eine einfarbige Fläche in Graustufen unverändert', () => {
		const pixels = makePixels([90, 90, 90], [90, 90, 90]);

		stretchGrayscaleContrast(pixels);

		expect([...pixels]).toEqual([90, 90, 90, 255, 90, 90, 90, 255]);
	});
});

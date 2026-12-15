import { describe, expect, it } from 'vitest';
import { binarizeSauvola } from './binarizeSauvola';
import type { GrayImage } from './rasterImages';

/** Zeile mit hellem Grund, dessen Helligkeit von links nach rechts abnimmt, und zwei dunklen Strichen. */
const makeUnevenlyLitRow = (): GrayImage => {
	const width = 40;
	const data = new Uint8ClampedArray(width);
	for (let x = 0; x < width; x++) data[x] = 230 - x * 3;
	// Der rechte Strich ist heller als der Grund ganz links.
	data[8] = data[9] = 60;
	data[30] = data[31] = 100;
	return { data, width, height: 1 };
};

describe('binarizeSauvola', () => {
	it('findet Striche auch auf ungleichmäßig beleuchtetem Grund', () => {
		const { data } = binarizeSauvola(makeUnevenlyLitRow(), { radius: 5, sensitivity: 0.2 });

		const dark = [...data].flatMap((value, x) => (value === 0 ? [x] : []));
		expect(dark).toEqual([8, 9, 30, 31]);
	});

	it('liefert nur 0 und 255 in derselben Größe', () => {
		const result = binarizeSauvola(
			{ data: new Uint8ClampedArray([10, 200, 30, 220, 40, 210]), width: 3, height: 2 },
			{ radius: 1, sensitivity: 0.3 }
		);

		expect([result.width, result.height]).toEqual([3, 2]);
		expect(new Set(result.data)).toEqual(new Set([0, 255]));
	});
});

import { describe, expect, it } from 'vitest';
import type { RgbaImage } from '#lib/image/rasterImages.ts';
import { findPlateRectangles } from './findPlateRectangles';

type Color = [number, number, number];

const makeImage = (width: number, height: number, background: Color): RgbaImage => {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < width * height; index++) {
		data.set([...background, 255], index * 4);
	}
	return { data, width, height };
};

const fill = (
	image: RgbaImage,
	{ x, y, width, height }: { x: number; y: number; width: number; height: number },
	color: Color
): void => {
	for (let row = y; row < y + height; row++) {
		for (let column = x; column < x + width; column++) {
			image.data.set([...color, 255], (row * image.width + column) * 4);
		}
	}
};

const DARK: Color = [25, 25, 30];
const PLATE: Color = [225, 225, 220];
const INK: Color = [30, 30, 30];

/** Helles Kennzeichen 150 × 35 mit dunklen Zeichen als Löcher. */
const paintPlate = (image: RgbaImage, x: number, y: number, color: Color = PLATE): void => {
	fill(image, { x, y, width: 150, height: 35 }, color);
	for (const offset of [10, 50, 62, 90, 102, 114, 126]) {
		fill(image, { x: x + offset, y: y + 7, width: 8, height: 21 }, INK);
	}
};

describe('findPlateRectangles', () => {
	it('findet die helle Fläche mit dem Seitenverhältnis eines Kennzeichens', () => {
		const image = makeImage(240, 90, DARK);
		paintPlate(image, 45, 28);

		expect(findPlateRectangles(image, 3)).toEqual([{ x: 45, y: 28, width: 150, height: 35 }]);
	});

	it('findet das Kennzeichen auch, wenn es bei der Otsu-Schwelle mit hellem Lack verschmilzt', () => {
		const image = makeImage(300, 140, DARK);
		fill(image, { x: 20, y: 20, width: 260, height: 100 }, [170, 170, 170]);
		paintPlate(image, 75, 55, [250, 250, 250]);

		expect(findPlateRectangles(image, 1)).toEqual([{ x: 75, y: 55, width: 150, height: 35 }]);
	});

	it('ignoriert zu schmale, quadratische und lückenhafte Flächen', () => {
		const image = makeImage(300, 200, DARK);
		fill(image, { x: 10, y: 10, width: 30, height: 8 }, PLATE);
		fill(image, { x: 60, y: 10, width: 80, height: 80 }, PLATE);
		// Gitter: Seitenverhältnis passt, aber kaum gefüllt.
		for (let column = 160; column < 280; column += 6) {
			fill(image, { x: column, y: 120, width: 1, height: 26 }, PLATE);
		}
		fill(image, { x: 160, y: 120, width: 120, height: 1 }, PLATE);

		expect(findPlateRectangles(image, 3)).toEqual([]);
	});

	it('liefert vollständig sichtbare Flächen vor angeschnittenen, die mittige zuerst', () => {
		const image = makeImage(500, 300, DARK);
		paintPlate(image, 0, 20);
		paintPlate(image, 330, 240);
		paintPlate(image, 175, 130);

		expect(findPlateRectangles(image, 3)).toEqual([
			{ x: 175, y: 130, width: 150, height: 35 },
			{ x: 330, y: 240, width: 150, height: 35 },
			{ x: 0, y: 20, width: 150, height: 35 }
		]);
		expect(findPlateRectangles(image, 1)).toHaveLength(1);
	});

	it('liefert für ein einfarbiges Bild nichts', () => {
		expect(findPlateRectangles(makeImage(120, 60, PLATE), 2)).toEqual([]);
	});
});

import { describe, expect, it } from 'vitest';
import type { GrayImage, RgbaImage } from '#lib/image/rasterImages.ts';
import { isolatePlateCharacters, type IsolationOptions } from './isolatePlateCharacters';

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

const OPTIONS: IsolationOptions = {
	characterHeight: 44,
	binarizationRadius: 0.75,
	binarizationSensitivity: 0.15
};
const INK: Color = [30, 30, 30];
const CHARACTER_OFFSETS = [16, 56, 68, 96, 108, 120, 132];

/**
 * Kennzeichen 160 × 35 bei (20, 20): blauer Euro-Streifen, sieben Zeichen (Balken), eine kleine
 * runde Plakette in der Lücke nach dem ersten Zeichen und ein kleiner Händlerschriftzug unten.
 */
const makePlateScene = (
	characterOffsets = CHARACTER_OFFSETS,
	{
		ink = INK,
		plate = [225, 222, 218],
		euroBand = [30, 60, 160]
	}: { ink?: Color; plate?: Color; euroBand?: Color } = {}
): RgbaImage => {
	const image = makeImage(200, 75, [25, 25, 30]);
	fill(image, { x: 20, y: 20, width: 160, height: 35 }, plate);
	fill(image, { x: 20, y: 20, width: 9, height: 35 }, euroBand);
	for (const offset of characterOffsets) {
		fill(image, { x: 20 + offset, y: 27, width: 8, height: 21 }, ink);
	}
	fill(image, { x: 20 + 36, y: 33, width: 8, height: 8 }, [200, 120, 110]);
	fill(image, { x: 20 + 90, y: 51, width: 20, height: 2 }, INK);
	return image;
};

/** Spalten mit Schrift in der mittleren Zeile, zu Strecken zusammengefasst. */
const inkRunsInMiddleRow = ({ data, width, height }: GrayImage): number => {
	const row = Math.floor(height / 2) * width;
	let runs = 0;
	for (let x = 0; x < width; x++) {
		if (data[row + x] === 0 && (x === 0 || data[row + x - 1] !== 0)) runs++;
	}
	return runs;
};

const PLATE = { x: 20, y: 20, width: 160, height: 35 };

describe('isolatePlateCharacters', () => {
	it('behält nur die Zeichen; Euro-Streifen, Plakette und Schriftzug werden Grund', () => {
		const result = isolatePlateCharacters(makePlateScene(), PLATE, OPTIONS);

		expect(result?.characterCount).toBe(7);
		expect(result?.cutOffAtRight).toBe(false);
		expect(inkRunsInMiddleRow(result!.image)).toBe(7);
		expect(new Set(result!.image.data)).toEqual(new Set([0, 255]));
	});

	it('entfernt auch einen blassen Euro-Streifen direkt am ersten Zeichen, den die Farbregel nicht als blau erkennt', () => {
		const touchingEuroBand = [10, ...CHARACTER_OFFSETS.slice(1)];
		const result = isolatePlateCharacters(
			makePlateScene(touchingEuroBand, { euroBand: [60, 90, 160] }),
			PLATE,
			OPTIONS
		);

		expect(result?.characterCount).toBe(7);
	});

	it('behält dunkle Zeichen mit Blaustich, wie in der Dämmerung, und löscht nur den Euro-Streifen', () => {
		const dusk = makePlateScene(CHARACTER_OFFSETS, { ink: [40, 55, 95], plate: [150, 165, 200] });

		const result = isolatePlateCharacters(dusk, PLATE, OPTIONS);

		expect(result?.characterCount).toBe(7);
		expect(inkRunsInMiddleRow(result!.image)).toBe(7);
	});

	it('vergrößert auf die gewünschte Zeichenhöhe mit Rand', () => {
		const { image } = isolatePlateCharacters(makePlateScene(), PLATE, OPTIONS)!;

		// 21 Bildpunkte hohe Zeichen auf 35 hoher Fläche: Faktor 44 / (0,55 × 35) ≈ 2,29.
		expect(image.height).toBeGreaterThan(48 + 2 * 16);
		expect(image.height).toBeLessThan(48 + 2 * 22);
	});

	it('trennt Zeichen von einer Rahmenlinie, an der sie hängen', () => {
		const scene = makePlateScene();
		fill(scene, { x: 20, y: 47, width: 160, height: 2 }, INK);

		expect(isolatePlateCharacters(scene, PLATE, OPTIONS)?.characterCount).toBe(7);
	});

	it('liefert null bei weniger als drei Zeichen', () => {
		expect(isolatePlateCharacters(makePlateScene([16, 56]), PLATE, OPTIONS)).toBeNull();
	});

	it('liefert null für eine Fläche ohne Zeichen', () => {
		expect(isolatePlateCharacters(makePlateScene([]), PLATE, OPTIONS)).toBeNull();
	});

	it('liefert null, wenn ein Zeichen an den angeschnittenen oberen Rand stößt', () => {
		const scene = makePlateScene([]);
		fill(scene, { x: 20, y: 0, width: 160, height: 20 }, [225, 222, 218]);
		for (const offset of CHARACTER_OFFSETS) {
			fill(scene, { x: 20 + offset, y: 0, width: 8, height: 26 }, INK);
		}
		const cut = { x: 20, y: 0, width: 160, height: 55 };

		expect(isolatePlateCharacters(scene, cut, OPTIONS)).toBeNull();
	});

	it('liefert null für eine leere Fläche', () => {
		const empty = { x: 0, y: 0, width: 0, height: 0 };

		expect(isolatePlateCharacters(makePlateScene(), empty, OPTIONS)).toBeNull();
	});

	it('liefert null, wenn die Fläche links angeschnitten ist', () => {
		const scene = makePlateScene();
		const cut = { x: 0, y: 20, width: 180, height: 35 };

		expect(isolatePlateCharacters(scene, cut, OPTIONS)).toBeNull();
	});

	it('liefert null, wenn ein Zeichen an den angeschnittenen unteren Rand stößt', () => {
		const scene = makePlateScene();
		const cut = { x: 20, y: 20, width: 160, height: 55 };
		fill(scene, { x: 20, y: 20, width: 160, height: 55 }, [225, 222, 218]);
		for (const offset of CHARACTER_OFFSETS) {
			fill(scene, { x: 20 + offset, y: 50, width: 8, height: 25 }, INK);
		}

		expect(isolatePlateCharacters(scene, cut, OPTIONS)).toBeNull();
	});

	it('meldet, wenn die Fläche rechts am Rand des Ausschnitts liegt', () => {
		const scene = makePlateScene();
		const touchingRight = { x: 20, y: 20, width: 180, height: 35 };
		fill(scene, { x: 180, y: 20, width: 20, height: 35 }, [225, 222, 218]);

		expect(isolatePlateCharacters(scene, touchingRight, OPTIONS)?.cutOffAtRight).toBe(true);
	});
});

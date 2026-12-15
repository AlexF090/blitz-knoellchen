import { describe, expect, it, vi } from 'vitest';
import type { PlateRecognizer } from './plateRecognizer';
import { readPlateFromPhoto } from './readPlateFromPhoto';
import type { VisibleRegion } from './visibleImageRegion';

const CHARACTER_OFFSETS = [10, 50, 62, 90, 102, 114, 126];

/** Dunkles Foto 400 × 200 mit hellen Kennzeichen (150 × 35) an den Positionen `plates`. */
const makePhoto = (...plates: { x: number; y: number; characters?: number[] }[]): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 400;
	canvas.height = 200;
	const context = canvas.getContext('2d')!;
	context.fillStyle = 'rgb(25, 25, 30)';
	context.fillRect(0, 0, 400, 200);
	for (const { x, y, characters = CHARACTER_OFFSETS } of plates) {
		context.fillStyle = 'rgb(225, 222, 218)';
		context.fillRect(x, y, 150, 35);
		context.fillStyle = 'rgb(30, 30, 30)';
		for (const offset of characters) context.fillRect(x + offset, y + 7, 8, 21);
	}
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
};

const makeRecognizer = (...texts: string[]) => {
	const readText = vi.fn<PlateRecognizer['readText']>();
	for (const text of texts) readText.mockResolvedValueOnce(text);
	readText.mockResolvedValue('');
	return { recognizer: { readText, terminate: vi.fn() } satisfies PlateRecognizer, readText };
};

const wholePhoto: VisibleRegion = {
	rectangle: { x: 0, y: 0, width: 400, height: 200 },
	coverage: 1
};

describe('readPlateFromPhoto', () => {
	it('liest die freigestellten Zeichen als Zeile und hört nach zwei gleichen Lesungen auf', async () => {
		const { recognizer, readText } = makeRecognizer('K AB 1234', 'K AB 1234');

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), wholePhoto)
		).toBe('K-AB1234');

		expect(readText).toHaveBeenCalledTimes(2);
		const [image, layout] = readText.mock.calls[0];
		expect(layout).toBe('line');
		expect(image.type).toBe('image/png');
		// Nur die Zeile mit Rand, vergrößert: deutlich höher als die 21 Bildpunkte hohen Zeichen.
		const bitmap = await createImageBitmap(image);
		expect(bitmap.height).toBeGreaterThan(60);
		expect(bitmap.width).toBeLessThan(400);
	});

	it('entscheidet per Mehrheit aus drei Lesungen', async () => {
		const { recognizer, readText } = makeRecognizer('K AB 1234', 'K AB 1284', 'K AB 1234');

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), wholePhoto)
		).toBe('K-AB1234');
		expect(readText).toHaveBeenCalledTimes(3);
	});

	it('gibt null zurück, wenn die Lesungen nicht übereinstimmen', async () => {
		const { recognizer } = makeRecognizer('K AB 1234', 'K AB 1284', 'K AB 1239');

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), wholePhoto)
		).toBeNull();
	});

	it('bricht nach zwei Lesungen ohne Kennzeichen ab', async () => {
		const { recognizer, readText } = makeRecognizer('RAUSCHEN', '');

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), wholePhoto)
		).toBeNull();
		expect(readText).toHaveBeenCalledTimes(2);
	});

	it('liest den zweiten Kandidaten, wenn der erste nichts ergibt', async () => {
		const { recognizer, readText } = makeRecognizer('', '', 'M XY 77', 'M XY 77');
		const photo = await makePhoto({ x: 125, y: 80 }, { x: 230, y: 150 });

		expect(await readPlateFromPhoto(recognizer, photo, wholePhoto)).toBe('M-XY77');
		expect(readText).toHaveBeenCalledTimes(4);
	});

	it('liest ohne Ausschnitt das ganze Foto', async () => {
		const { recognizer } = makeRecognizer('K AB 1234', 'K AB 1234');

		expect(await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), null)).toBe(
			'K-AB1234'
		);
	});

	it('liest eine Fläche ohne Zeichen nicht', async () => {
		const { recognizer, readText } = makeRecognizer('K AB 1234');
		const photo = await makePhoto({ x: 125, y: 80, characters: [] });

		expect(await readPlateFromPhoto(recognizer, photo, wholePhoto)).toBeNull();
		expect(readText).not.toHaveBeenCalled();
	});

	it('verwirft bei rechts angeschnittenem Kennzeichen unlesbaren Text', async () => {
		const { recognizer } = makeRecognizer('RAUSCHEN', 'RAUSCHEN');
		const cutAtRight: VisibleRegion = {
			rectangle: { x: 0, y: 0, width: 270, height: 200 },
			coverage: 0.68
		};

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), cutAtRight)
		).toBeNull();
	});

	it('liest ohne Kennzeichenfläche nichts', async () => {
		const { recognizer, readText } = makeRecognizer('K AB 1234');

		expect(await readPlateFromPhoto(recognizer, await makePhoto(), wholePhoto)).toBeNull();
		expect(readText).not.toHaveBeenCalled();
	});

	it('verwirft bei rechts angeschnittenem Kennzeichen eine Lesung ohne vollständigen Ziffernblock', async () => {
		const { recognizer } = makeRecognizer('K AB 123', 'K AB 123', 'K AB 123');
		const cutAtRight: VisibleRegion = {
			rectangle: { x: 0, y: 0, width: 260, height: 200 },
			coverage: 0.65
		};

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), cutAtRight)
		).toBeNull();
	});

	it('übernimmt bei rechts angeschnittenem Kennzeichen vier Ziffern', async () => {
		const { recognizer } = makeRecognizer('K AB 1234', 'K AB 1234');
		const cutAtRight: VisibleRegion = {
			rectangle: { x: 0, y: 0, width: 270, height: 200 },
			coverage: 0.68
		};

		expect(
			await readPlateFromPhoto(recognizer, await makePhoto({ x: 125, y: 80 }), cutAtRight)
		).toBe('K-AB1234');
	});
});

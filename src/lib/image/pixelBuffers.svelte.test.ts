import { describe, expect, it, vi } from 'vitest';
import { encodeGrayImageAsPng, readPixels } from './pixelBuffers';

const makePhoto = (): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 4;
	canvas.height = 2;
	const context = canvas.getContext('2d')!;
	context.fillStyle = 'rgb(255, 0, 0)';
	context.fillRect(0, 0, 2, 2);
	context.fillStyle = 'rgb(0, 0, 255)';
	context.fillRect(2, 0, 2, 2);
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
};

describe('readPixels', () => {
	it('liest den Ausschnitt als RGBA-Bildpunkte', async () => {
		const pixels = await readPixels(await makePhoto(), { x: 1, y: 0, width: 2, height: 1 });

		expect([pixels.width, pixels.height]).toEqual([2, 1]);
		expect([...pixels.data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
	});

	it('liest ohne Rechteck das ganze Bild', async () => {
		const pixels = await readPixels(await makePhoto(), null);

		expect([pixels.width, pixels.height]).toEqual([4, 2]);
	});

	it('begrenzt das Rechteck auf das Bild', async () => {
		const pixels = await readPixels(await makePhoto(), { x: 3.4, y: -5, width: 10, height: 10 });

		expect([pixels.width, pixels.height]).toEqual([1, 2]);
	});

	it('wirft, wenn kein 2D-Canvas-Kontext erstellt werden kann', async () => {
		const photo = await makePhoto();
		const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

		await expect(readPixels(photo, { x: 0, y: 0, width: 1, height: 1 })).rejects.toThrow(
			'2D-Canvas-Kontext konnte nicht erstellt werden.'
		);
		getContext.mockRestore();
	});
});

describe('encodeGrayImageAsPng', () => {
	it('kodiert Graustufen verlustfrei als PNG in Originalgröße', async () => {
		const png = await encodeGrayImageAsPng({
			data: new Uint8ClampedArray([0, 128, 255]),
			width: 3,
			height: 1
		});

		expect(png.type).toBe('image/png');
		const pixels = await readPixels(png, { x: 0, y: 0, width: 3, height: 1 });
		expect([...pixels.data]).toEqual([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255]);
	});

	it('wirft, wenn das PNG nicht erzeugt werden kann', async () => {
		const toBlob = vi
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation((callback) => callback(null));

		await expect(
			encodeGrayImageAsPng({ data: new Uint8ClampedArray([0]), width: 1, height: 1 })
		).rejects.toThrow('PNG-Kodierung fehlgeschlagen.');
		toBlob.mockRestore();
	});
});

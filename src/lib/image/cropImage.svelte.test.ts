import { describe, expect, it, vi } from 'vitest';
import { cropImage } from './cropImage';

/** Links rot, rechts blau, damit sich der Ausschnitt an der Farbe erkennen lässt. */
const makeTwoColorBlob = (): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 200;
	canvas.height = 100;
	const context = canvas.getContext('2d')!;
	context.fillStyle = 'rgb(255, 0, 0)';
	context.fillRect(0, 0, 100, 100);
	context.fillStyle = 'rgb(0, 0, 255)';
	context.fillRect(100, 0, 100, 100);
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
};

const readCenterPixel = async (blob: Blob): Promise<number[]> => {
	const bitmap = await createImageBitmap(blob);
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const context = canvas.getContext('2d')!;
	context.drawImage(bitmap, 0, 0);
	const pixel = context.getImageData(
		Math.floor(bitmap.width / 2),
		Math.floor(bitmap.height / 2),
		1,
		1
	).data;
	return [pixel[0], pixel[1], pixel[2]];
};

describe('cropImage', () => {
	it('schneidet das Rechteck als PNG aus', async () => {
		const result = await cropImage(await makeTwoColorBlob(), {
			x: 120,
			y: 10,
			width: 50,
			height: 40
		});

		const bitmap = await createImageBitmap(result);
		expect([bitmap.width, bitmap.height]).toEqual([50, 40]);
		expect(result.type).toBe('image/png');
		expect(await readCenterPixel(result)).toEqual([0, 0, 255]);
	});

	it('liefert mit enhanceForText Graustufen mit gestrecktem Kontrast', async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 20;
		canvas.height = 10;
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'rgb(100, 100, 100)';
		context.fillRect(0, 0, 10, 10);
		context.fillStyle = 'rgb(140, 140, 160)';
		context.fillRect(10, 0, 10, 10);
		const source = await new Promise<Blob>((resolve) =>
			canvas.toBlob((blob) => resolve(blob!), 'image/png')
		);

		const result = await cropImage(
			source,
			{ x: 0, y: 0, width: 20, height: 10 },
			{ enhanceForText: true }
		);

		const bitmap = await createImageBitmap(result);
		const output = document.createElement('canvas');
		output.width = 20;
		output.height = 10;
		const outputContext = output.getContext('2d')!;
		outputContext.drawImage(bitmap, 0, 0);
		const dark = outputContext.getImageData(2, 5, 1, 1).data;
		const bright = outputContext.getImageData(17, 5, 1, 1).data;
		expect(dark[0]).toBe(0);
		expect(bright[0]).toBe(255);
		expect(bright[0]).toBe(bright[2]);
	});

	it('begrenzt ein Rechteck, das über den Bildrand ragt', async () => {
		const result = await cropImage(await makeTwoColorBlob(), {
			x: -20,
			y: 80,
			width: 500,
			height: 500
		});

		const bitmap = await createImageBitmap(result);
		expect([bitmap.width, bitmap.height]).toEqual([200, 20]);
	});

	it('liefert mindestens einen Bildpunkt, wenn das Rechteck außerhalb liegt', async () => {
		const result = await cropImage(await makeTwoColorBlob(), {
			x: 900,
			y: 900,
			width: 0,
			height: 0
		});

		const bitmap = await createImageBitmap(result);
		expect([bitmap.width, bitmap.height]).toEqual([1, 1]);
	});

	it('wirft, wenn kein 2D-Canvas-Kontext erstellt werden kann', async () => {
		const source = await makeTwoColorBlob();
		const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

		await expect(cropImage(source, { x: 0, y: 0, width: 10, height: 10 })).rejects.toThrow(
			'2D-Canvas-Kontext konnte nicht erstellt werden.'
		);
		spy.mockRestore();
	});

	it('wirft, wenn das Kodieren fehlschlägt', async () => {
		const source = await makeTwoColorBlob();
		const spy = vi
			.spyOn(HTMLCanvasElement.prototype, 'toBlob')
			.mockImplementation((callback) => callback(null));

		await expect(cropImage(source, { x: 0, y: 0, width: 10, height: 10 })).rejects.toThrow(
			'Zuschnitt fehlgeschlagen.'
		);
		spy.mockRestore();
	});
});

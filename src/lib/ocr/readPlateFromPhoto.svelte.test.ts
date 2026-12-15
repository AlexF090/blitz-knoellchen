import { describe, expect, it, vi } from 'vitest';
import type { PlateRecognizer } from './plateRecognizer';
import { readPlateFromPhoto } from './readPlateFromPhoto';
import type { VisibleRegion } from './visibleImageRegion';

const makePhoto = (): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 200;
	canvas.height = 100;
	canvas.getContext('2d')!.fillRect(0, 0, 200, 100);
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
};

const makeRecognizer = (...texts: string[]) => {
	const readText = vi.fn<PlateRecognizer['readText']>();
	for (const text of texts) readText.mockResolvedValueOnce(text);
	readText.mockResolvedValue('');
	return { recognizer: { readText, terminate: vi.fn() } satisfies PlateRecognizer, readText };
};

const wholePhoto: VisibleRegion = {
	rectangle: { x: 0, y: 0, width: 200, height: 100 },
	coverage: 1
};
const detail: VisibleRegion = {
	rectangle: { x: 20, y: 10, width: 80, height: 30 },
	coverage: 0.12
};
const medium: VisibleRegion = {
	rectangle: { x: 0, y: 0, width: 150, height: 70 },
	coverage: 0.5
};

describe('readPlateFromPhoto', () => {
	it('liest das ganze Foto zuerst verstreut', async () => {
		const { recognizer, readText } = makeRecognizer('RAUSCHEN\nM-XY 77');

		expect(await readPlateFromPhoto(recognizer, await makePhoto(), wholePhoto)).toBe('M-XY77');

		expect(readText).toHaveBeenCalledOnce();
		const [image, layout] = readText.mock.calls[0];
		expect(layout).toBe('scattered');
		const bitmap = await createImageBitmap(image);
		expect([bitmap.width, bitmap.height]).toEqual([200, 100]);
	});

	it('übergibt das Bild in Graustufen mit gestrecktem Kontrast', async () => {
		const canvas = document.createElement('canvas');
		canvas.width = 20;
		canvas.height = 10;
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'rgb(0, 0, 255)';
		context.fillRect(0, 0, 10, 10);
		context.fillStyle = 'rgb(255, 255, 255)';
		context.fillRect(10, 0, 10, 10);
		const photo = await new Promise<Blob>((resolve) =>
			canvas.toBlob((blob) => resolve(blob!), 'image/png')
		);
		const { recognizer, readText } = makeRecognizer('K-AB 1234');

		await readPlateFromPhoto(recognizer, photo, {
			rectangle: { x: 0, y: 0, width: 20, height: 10 },
			coverage: 1
		});

		const bitmap = await createImageBitmap(readText.mock.calls[0][0]);
		const output = document.createElement('canvas');
		output.width = 20;
		output.height = 10;
		const outputContext = output.getContext('2d')!;
		outputContext.drawImage(bitmap, 0, 0);
		const [red, green, blue] = outputContext.getImageData(2, 5, 1, 1).data;
		expect(red).toBe(green);
		expect(green).toBe(blue);
		expect(red).toBe(0);
	});

	it('schneidet einen engen Ausschnitt zu und liest ihn zuerst zeilenweise', async () => {
		const { recognizer, readText } = makeRecognizer('D K-AB 1234');

		expect(await readPlateFromPhoto(recognizer, await makePhoto(), detail)).toBe('K-AB1234');

		const [image, layout] = readText.mock.calls[0];
		expect(layout).toBe('line');
		const bitmap = await createImageBitmap(image);
		expect([bitmap.width, bitmap.height]).toEqual([80, 30]);
	});

	it('liest einen mittleren Ausschnitt zuerst verstreut', async () => {
		const { recognizer, readText } = makeRecognizer('K-AB 1234');

		await readPlateFromPhoto(recognizer, await makePhoto(), medium);

		expect(readText.mock.calls[0][1]).toBe('scattered');
	});

	it('versucht die andere Textanordnung, wenn die erste kein Kennzeichen liefert', async () => {
		const { recognizer, readText } = makeRecognizer('', 'K-AB 1234');

		expect(await readPlateFromPhoto(recognizer, await makePhoto(), detail)).toBe('K-AB1234');

		expect(readText.mock.calls.map(([, layout]) => layout)).toEqual(['line', 'scattered']);
	});

	it('gibt null zurück, wenn keine Lesart ein Kennzeichen enthält', async () => {
		const { recognizer, readText } = makeRecognizer('Hallo', 'Welt');

		expect(await readPlateFromPhoto(recognizer, await makePhoto(), wholePhoto)).toBeNull();
		expect(readText).toHaveBeenCalledTimes(2);
	});
});

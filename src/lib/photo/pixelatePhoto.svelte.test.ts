import { parseExif, type ParsedExif } from '#lib/exif/parseExif.ts';
import { embedExifMetadata } from '#lib/image/embedExif.ts';
import { readPixels } from '#lib/image/pixelBuffers.ts';
import { describe, expect, it } from 'vitest';
import { pixelatePhoto } from './pixelatePhoto';

const EXIF: ParsedExif = {
	date: '2026-03-01',
	time: '14:30',
	gps: { lat: 50.9375, lon: 6.9603 },
	dateTimeOriginal: new Date(2026, 2, 1, 14, 30, 0)
};

/** JPEG 320 × 240 mit feinem Schachbrett, das ein Mosaik vollständig glättet. */
const makeCheckerboardJpeg = async (): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 320;
	canvas.height = 240;
	const context = canvas.getContext('2d')!;
	for (let y = 0; y < 240; y += 2) {
		for (let x = 0; x < 320; x += 2) {
			context.fillStyle = (x + y) % 4 === 0 ? 'oklch(0% 0 0)' : 'oklch(100% 0 0)';
			context.fillRect(x, y, 2, 2);
		}
	}
	const jpeg = await new Promise<Blob>((resolve) =>
		canvas.toBlob((blob) => resolve(blob!), 'image/jpeg', 0.95)
	);
	return await embedExifMetadata(jpeg, EXIF);
};

/** Spannweite der Helligkeit (Rotkanal) eines Ausschnitts. */
const brightnessRange = async (photo: Blob, x: number, y: number, size: number) => {
	const { data } = await readPixels(photo, { x, y, width: size, height: size });
	const reds = Array.from({ length: data.length / 4 }, (_, index) => data[index * 4]);
	return Math.max(...reds) - Math.min(...reds);
};

describe('pixelatePhoto', () => {
	it('glättet den Bereich zum Mosaik und lässt den Rest unverändert', async () => {
		const source = await makeCheckerboardJpeg();

		const result = await pixelatePhoto(source, { x: 0, y: 0, width: 160, height: 120 });

		expect(result.type).toBe('image/jpeg');
		// Innerhalb eines Blocks (8 × 8 Bildpunkte bei 320 px Breite) bleibt nur JPEG-Rauschen.
		expect(await brightnessRange(result, 8, 8, 8)).toBeLessThan(30);
		expect(await brightnessRange(result, 240, 160, 8)).toBeGreaterThan(150);
	});

	it('behält Aufnahmedatum und GPS-Position', async () => {
		const source = await makeCheckerboardJpeg();

		const result = await pixelatePhoto(source, { x: 10, y: 10, width: 100, height: 100 });
		const exif = await parseExif(result);

		expect(exif.date).toBe('2026-03-01');
		expect(exif.time).toBe('14:30');
		expect(exif.gps?.lat).toBeCloseTo(50.9375, 3);
		expect(exif.gps?.lon).toBeCloseTo(6.9603, 3);
	});
});

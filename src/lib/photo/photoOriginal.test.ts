import { describe, expect, it } from 'vitest';
import type { PhotoEntry } from '#lib/validation/formSchema.ts';
import { discardPhotoOriginals, restorePhotoOriginal, toPixelatedPhoto } from './photoOriginal';

const originalBlob = new Blob(['original']);
const firstPixelated = new Blob(['verpixelt 1']);
const secondPixelated = new Blob(['verpixelt 2']);

const photo: PhotoEntry = {
	id: 'p0',
	blob: originalBlob,
	fileName: 'foto.jpg',
	gps: { lat: 50.9, lon: 6.9 },
	date: '2026-03-01',
	time: '14:30',
	resolvedAddress: null
};

describe('toPixelatedPhoto', () => {
	it('ersetzt id und Blob und merkt sich das Original samt alter id', () => {
		expect(toPixelatedPhoto(photo, firstPixelated, 'p1')).toEqual({
			...photo,
			id: 'p1',
			blob: firstPixelated,
			original: { id: 'p0', blob: originalBlob }
		});
	});

	it('behält bei weiteren Schritten das Original vor dem ersten Verpixeln', () => {
		const once = toPixelatedPhoto(photo, firstPixelated, 'p1');
		const twice = toPixelatedPhoto(once, secondPixelated, 'p2');
		expect(twice.blob).toBe(secondPixelated);
		expect(twice.original).toEqual({ id: 'p0', blob: originalBlob });
	});
});

describe('restorePhotoOriginal', () => {
	it('liefert das Foto mit ursprünglicher id und ursprünglichem Blob, ohne Original', () => {
		const pixelated = toPixelatedPhoto(photo, firstPixelated, 'p1');
		expect(restorePhotoOriginal(pixelated)).toEqual(photo);
	});

	it('liefert null für ein Foto ohne Original', () => {
		expect(restorePhotoOriginal(photo)).toBeNull();
	});
});

describe('discardPhotoOriginals', () => {
	it('entfernt nur die Originale der angegebenen Fotos', () => {
		const sent = toPixelatedPhoto(photo, firstPixelated, 'p1');
		const kept = toPixelatedPhoto({ ...photo, id: 'q0' }, secondPixelated, 'q1');
		const [sentResult, keptResult] = discardPhotoOriginals([sent, kept], new Set(['p1']));
		expect(sentResult).not.toHaveProperty('original');
		expect(sentResult.blob).toBe(firstPixelated);
		expect(keptResult).toBe(kept);
	});

	it('lässt Fotos ohne Original unverändert', () => {
		expect(discardPhotoOriginals([photo], new Set(['p0']))[0]).toBe(photo);
	});
});

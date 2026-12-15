import { describe, expect, it } from 'vitest';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import {
	discardPhotoOriginals,
	photoIdsToDiscardAfterSend,
	restorePhotoOriginal,
	toPixelatedPhoto
} from './photoOriginal';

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

describe('photoIdsToDiscardAfterSend', () => {
	const vehicle = (id: string, photoIds: string[]): VehicleEntry => ({
		...createEmptyVehicle(id),
		photoIds
	});

	it('liefert die Fotos versendeter Fahrzeuge', () => {
		const vehicles = [vehicle('a', ['p1', 'p2']), vehicle('b', ['p3'])];
		expect(photoIdsToDiscardAfterSend(vehicles, new Set(['a']))).toEqual(new Set(['p1', 'p2']));
	});

	it('behält Fotos, die ein noch nicht versendetes Fahrzeug weiter verwendet', () => {
		const vehicles = [vehicle('a', ['p1', 'p2']), vehicle('b', ['p1'])];
		expect(photoIdsToDiscardAfterSend(vehicles, new Set(['a']))).toEqual(new Set(['p2']));
	});

	it('liefert nach einem vollständigen Versand alle Fotos', () => {
		const vehicles = [vehicle('a', ['p1']), vehicle('b', ['p1', 'p2'])];
		expect(photoIdsToDiscardAfterSend(vehicles, new Set(['a', 'b']))).toEqual(
			new Set(['p1', 'p2'])
		);
	});

	it('liefert nichts, wenn kein Fahrzeug versendet wurde', () => {
		expect(photoIdsToDiscardAfterSend([vehicle('a', ['p1'])], new Set())).toEqual(new Set());
	});
});

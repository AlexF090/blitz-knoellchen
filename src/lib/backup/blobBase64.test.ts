import { describe, expect, it } from 'vitest';
import { blobToDataUrl, dataUrlToBlob, isBase64DataUrl } from './blobBase64.ts';

describe('blobBase64', () => {
	it('kodiert einen Blob als Data-URL mit MIME-Typ', async () => {
		const dataUrl = await blobToDataUrl(new Blob(['abc'], { type: 'image/jpeg' }));
		expect(dataUrl).toBe('data:image/jpeg;base64,YWJj');
	});

	it('nutzt einen Fallback-Typ für Blobs ohne Typ', async () => {
		expect(await blobToDataUrl(new Blob(['abc']))).toBe(
			'data:application/octet-stream;base64,YWJj'
		);
	});

	it('überlebt einen Round-Trip auch bei Blobs über der Blockgröße', async () => {
		const bytes = Uint8Array.from({ length: 100_000 }, (_, index) => index % 256);
		const restored = dataUrlToBlob(await blobToDataUrl(new Blob([bytes], { type: 'image/png' })));
		expect(restored.type).toBe('image/png');
		expect(new Uint8Array(await restored.arrayBuffer())).toEqual(bytes);
	});

	it('erkennt gültige und ungültige Data-URLs', () => {
		expect(isBase64DataUrl('data:image/jpeg;base64,YWJj')).toBe(true);
		expect(isBase64DataUrl('data:image/jpeg;base64,YW')).toBe(false);
		expect(isBase64DataUrl('data:image/jpeg,abc')).toBe(false);
		expect(isBase64DataUrl(42)).toBe(false);
	});

	it('weigert sich, einen Text ohne Data-URL zu dekodieren', () => {
		expect(() => dataUrlToBlob('nope')).toThrow(TypeError);
	});
});

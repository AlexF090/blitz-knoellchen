import { describe, expect, it } from 'vitest';
import { pickImageFiles } from './pickImageFiles.ts';

const file = (name: string, type: string) => new File(['x'], name, { type });

describe('pickImageFiles', () => {
	it('behält Bilder und verwirft andere Dateien', () => {
		const jpeg = file('a.jpg', 'image/jpeg');
		const png = file('b.png', 'image/png');

		expect(pickImageFiles([jpeg, file('c.pdf', 'application/pdf'), png])).toEqual([jpeg, png]);
	});

	it('erkennt HEIC und HEIF auch ohne MIME-Typ an der Endung', () => {
		const heic = file('IMG_1.HEIC', '');
		const heif = file('IMG_2.heif', '');

		expect(pickImageFiles([heic, heif, file('notiz.txt', '')])).toEqual([heic, heif]);
	});

	it('ist ohne Dateien leer', () => {
		expect(pickImageFiles([])).toEqual([]);
	});
});

import type { PhotoEntry } from '#lib/validation/formSchema.ts';

/**
 * Die verpixelte Fassung eines Fotos unter neuer id. Das Original vor dem ersten Verpixeln
 * wandert mit, damit sich die Verpixelung bis zum Absenden wieder entfernen lässt.
 */
// Neue id statt neuem Blob unter alter id: Der Entwurfsspeicher schreibt Blobs nur für
// unbekannte ids und erkennt die Änderung so ohne Vergleich der Bilddaten.
export const toPixelatedPhoto = (photo: PhotoEntry, blob: Blob, id: string): PhotoEntry => ({
	...photo,
	id,
	blob,
	original: photo.original ?? { id: photo.id, blob: photo.blob }
});

/**
 * Das Foto in seiner unverpixelten Fassung unter der ursprünglichen id; `null`, wenn es kein
 * Original gibt.
 */
export const restorePhotoOriginal = (photo: PhotoEntry): PhotoEntry | null => {
	const { original, ...metadata } = photo;
	if (!original) return null;
	return { ...metadata, id: original.id, blob: original.blob };
};

/** Entfernt die Originale der angegebenen Fotos, z. B. nachdem sie verpixelt versendet sind. */
export const discardPhotoOriginals = (
	photos: PhotoEntry[],
	photoIds: ReadonlySet<string>
): PhotoEntry[] =>
	photos.map((photo) => {
		if (!photo.original || !photoIds.has(photo.id)) return photo;
		// Das Original wird nur zum Abtrennen aus dem Rest-Objekt benannt.
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { original, ...metadata } = photo;
		return metadata;
	});

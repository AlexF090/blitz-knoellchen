import { parseExif } from '#lib/exif/parseExif.ts';
import { embedExifMetadata } from '#lib/image/embedExif.ts';
import { pixelBlockSize, pixelateRegion } from '#lib/image/pixelateRegion.ts';
import { readPixels } from '#lib/image/pixelBuffers.ts';
import type { PixelRectangle } from '#lib/image/rasterImages.ts';
import { PHOTO_COMPRESSION } from '#lib/photo/createPhotoEntry.ts';

/**
 * Verpixelt einen Bereich eines Fotos und liefert es als neues JPEG. Aufnahmedatum und
 * GPS-Position des alten Fotos stehen auch im neuen.
 */
export const pixelatePhoto = async (photo: Blob, rectangle: PixelRectangle): Promise<Blob> => {
	// Vor dem Neukodieren lesen: Die Canvas-Kodierung verwirft jedes EXIF-Segment.
	const exif = await parseExif(photo);
	const image = await readPixels(photo, null);
	const pixelated = pixelateRegion(image, rectangle, pixelBlockSize(image.width, image.height));

	const canvas = document.createElement('canvas');
	canvas.width = pixelated.width;
	canvas.height = pixelated.height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('2D-Canvas-Kontext konnte nicht erstellt werden.');
	const imageData = context.createImageData(pixelated.width, pixelated.height);
	imageData.data.set(pixelated.data);
	context.putImageData(imageData, 0, 0);

	const encoded = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('Verpixeltes Foto nicht kodierbar.'))),
			'image/jpeg',
			PHOTO_COMPRESSION.quality
		);
	});
	return await embedExifMetadata(encoded, exif);
};

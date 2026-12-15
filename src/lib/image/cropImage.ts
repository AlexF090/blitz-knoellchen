import { stretchGrayscaleContrast } from '#lib/image/stretchGrayscaleContrast.ts';

/** Ein Rechteck in Bildpunkten des Originalbilds. */
export interface PixelRectangle {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface CropOptions {
	/** Graustufen mit gestrecktem Kontrast, damit Text sich besser vom Hintergrund abhebt. */
	enhanceForText?: boolean;
}

/**
 * Schneidet `rectangle` aus dem Bild und gibt den Ausschnitt als PNG zurück (verlustfrei, damit
 * die Texterkennung keine JPEG-Artefakte sieht). Das Rechteck wird auf das Bild begrenzt.
 */
export const cropImage = async (
	image: Blob,
	rectangle: PixelRectangle,
	{ enhanceForText = false }: CropOptions = {}
): Promise<Blob> => {
	const bitmap = await createImageBitmap(image);
	try {
		const x = Math.max(0, Math.min(Math.round(rectangle.x), bitmap.width - 1));
		const y = Math.max(0, Math.min(Math.round(rectangle.y), bitmap.height - 1));
		const width = Math.max(1, Math.min(Math.round(rectangle.width), bitmap.width - x));
		const height = Math.max(1, Math.min(Math.round(rectangle.height), bitmap.height - y));

		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('2D-Canvas-Kontext konnte nicht erstellt werden.');
		context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
		if (enhanceForText) {
			const imageData = context.getImageData(0, 0, width, height);
			stretchGrayscaleContrast(imageData.data);
			context.putImageData(imageData, 0, 0);
		}

		return await new Promise((resolve, reject) => {
			canvas.toBlob(
				(blob) => (blob ? resolve(blob) : reject(new Error('Zuschnitt fehlgeschlagen.'))),
				'image/png'
			);
		});
	} finally {
		bitmap.close();
	}
};

import type { GrayImage, PixelRectangle, RgbaImage } from '#lib/image/rasterImages.ts';

const create2dContext = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('2D-Canvas-Kontext konnte nicht erstellt werden.');
	return context;
};

/**
 * Liest einen Ausschnitt des Bildes als RGBA-Bildpunkte; das Rechteck wird auf das Bild begrenzt,
 * `null` liest das ganze Bild.
 */
export const readPixels = async (
	image: Blob,
	region: PixelRectangle | null
): Promise<RgbaImage> => {
	const bitmap = await createImageBitmap(image);
	try {
		const rectangle = region ?? { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
		const x = Math.max(0, Math.min(Math.round(rectangle.x), bitmap.width - 1));
		const y = Math.max(0, Math.min(Math.round(rectangle.y), bitmap.height - 1));
		const width = Math.max(1, Math.min(Math.round(rectangle.width), bitmap.width - x));
		const height = Math.max(1, Math.min(Math.round(rectangle.height), bitmap.height - y));

		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const context = create2dContext(canvas);
		context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
		return { data: context.getImageData(0, 0, width, height).data, width, height };
	} finally {
		bitmap.close();
	}
};

/** Kodiert ein Graustufenbild verlustfrei als PNG, ohne es zu skalieren. */
export const encodeGrayImageAsPng = async ({ data, width, height }: GrayImage): Promise<Blob> => {
	const rgba = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < data.length; index++) {
		rgba[index * 4] = rgba[index * 4 + 1] = rgba[index * 4 + 2] = data[index];
		rgba[index * 4 + 3] = 255;
	}
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	create2dContext(canvas).putImageData(new ImageData(rgba, width, height), 0, 0);
	return await new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('PNG-Kodierung fehlgeschlagen.'))),
			'image/png'
		);
	});
};

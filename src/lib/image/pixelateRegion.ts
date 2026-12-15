import type { PixelRectangle, RgbaImage } from '#lib/image/rasterImages.ts';

/** Anteil der längeren Bildkante, den ein Mosaikblock mindestens einnimmt. */
const BLOCK_SIZE_FRACTION = 1 / 40;

/** Kleinste Kantenlänge eines Mosaikblocks in Bildpunkten. */
const MINIMUM_BLOCK_SIZE = 8;

/**
 * Kantenlänge der Mosaikblöcke für ein Bild dieser Größe: ein Vierzigstel der längeren Kante,
 * mindestens acht Bildpunkte.
 */
export const pixelBlockSize = (width: number, height: number): number =>
	// Relativ zur Bildgröße statt fest: Ein Gesicht nimmt auf einem großen Foto mehr Bildpunkte
	// ein, feste Blöcke ließen es dort erkennbar.
	Math.max(MINIMUM_BLOCK_SIZE, Math.round(Math.max(width, height) * BLOCK_SIZE_FRACTION));

/**
 * Liefert eine Kopie des Bildes, in der das Rechteck als Mosaik erscheint: Jeder Block trägt den
 * Mittelwert seiner Bildpunkte. Das Rechteck wird auf das Bild begrenzt, die Blöcke beginnen an
 * seiner linken oberen Ecke.
 */
export const pixelateRegion = (
	image: RgbaImage,
	rectangle: PixelRectangle,
	blockSize: number
): RgbaImage => {
	const data = new Uint8ClampedArray(image.data);
	const left = Math.max(0, Math.floor(rectangle.x));
	const top = Math.max(0, Math.floor(rectangle.y));
	const right = Math.min(image.width, Math.ceil(rectangle.x + rectangle.width));
	const bottom = Math.min(image.height, Math.ceil(rectangle.y + rectangle.height));
	const size = Math.max(1, Math.round(blockSize));

	for (let blockTop = top; blockTop < bottom; blockTop += size) {
		const blockBottom = Math.min(bottom, blockTop + size);
		for (let blockLeft = left; blockLeft < right; blockLeft += size) {
			const blockRight = Math.min(right, blockLeft + size);
			const sums = [0, 0, 0, 0];
			for (let y = blockTop; y < blockBottom; y++) {
				for (let x = blockLeft; x < blockRight; x++) {
					const offset = (y * image.width + x) * 4;
					for (let channel = 0; channel < 4; channel++) sums[channel] += data[offset + channel];
				}
			}
			const count = (blockBottom - blockTop) * (blockRight - blockLeft);
			const average = sums.map((sum) => Math.round(sum / count));
			for (let y = blockTop; y < blockBottom; y++) {
				for (let x = blockLeft; x < blockRight; x++) {
					data.set(average, (y * image.width + x) * 4);
				}
			}
		}
	}

	return { data, width: image.width, height: image.height };
};

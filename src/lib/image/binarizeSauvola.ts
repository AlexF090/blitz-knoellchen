import type { GrayImage } from '#lib/image/rasterImages.ts';

export interface SauvolaOptions {
	/** Halbe Kantenlänge des quadratischen Fensters in Bildpunkten. */
	radius: number;
	/** Empfindlichkeit: größer macht die Schwelle bei wenig Kontrast niedriger. */
	sensitivity: number;
}

// Dynamikumfang der Standardabweichung bei 8 Bit, wie von Sauvola vorgeschlagen.
const DYNAMIC_RANGE = 128;

/** Summierte Fläche mit einer zusätzlichen Nullzeile und -spalte. */
const integralImage = (image: GrayImage, squared: boolean): Float64Array => {
	const stride = image.width + 1;
	const sums = new Float64Array(stride * (image.height + 1));
	for (let y = 0; y < image.height; y++) {
		let rowSum = 0;
		for (let x = 0; x < image.width; x++) {
			const value = image.data[y * image.width + x];
			rowSum += squared ? value * value : value;
			sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + rowSum;
		}
	}
	return sums;
};

/**
 * Binarisiert nach Sauvola: Jeder Bildpunkt wird mit einer Schwelle aus Mittelwert und
 * Standardabweichung seiner Umgebung verglichen. Anders als eine globale Schwelle bleibt so auch
 * Schrift auf ungleichmäßig beleuchtetem Grund lesbar (Kennzeichenleuchte, Schatten). Ergebnis:
 * 0 für Schrift, 255 für Grund.
 */
export const binarizeSauvola = (
	image: GrayImage,
	{ radius, sensitivity }: SauvolaOptions
): GrayImage => {
	const { width, height } = image;
	const sums = integralImage(image, false);
	const squaredSums = integralImage(image, true);
	const stride = width + 1;
	const areaSum = (table: Float64Array, left: number, top: number, right: number, bottom: number) =>
		table[bottom * stride + right] -
		table[top * stride + right] -
		table[bottom * stride + left] +
		table[top * stride + left];

	const data = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++) {
		const top = Math.max(0, y - radius);
		const bottom = Math.min(height, y + radius + 1);
		for (let x = 0; x < width; x++) {
			const left = Math.max(0, x - radius);
			const right = Math.min(width, x + radius + 1);
			const count = (right - left) * (bottom - top);
			const mean = areaSum(sums, left, top, right, bottom) / count;
			const variance = areaSum(squaredSums, left, top, right, bottom) / count - mean * mean;
			const deviation = Math.sqrt(Math.max(0, variance));
			const threshold = mean * (1 + sensitivity * (deviation / DYNAMIC_RANGE - 1));
			data[y * width + x] = image.data[y * width + x] > threshold ? 255 : 0;
		}
	}
	return { data, width, height };
};

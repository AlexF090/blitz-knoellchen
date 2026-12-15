import type { GrayImage } from '#lib/image/rasterImages.ts';

// Catmull-Rom-Spline (bikubisch mit a = −0,5): scharf genug für kleine Schrift, ohne die starken
// Überschwinger von Lanczos an harten Kanten.
const cubicWeight = (distance: number): number => {
	const x = Math.abs(distance);
	if (x < 1) return 1.5 * x ** 3 - 2.5 * x ** 2 + 1;
	if (x < 2) return -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2;
	return 0;
};

interface Tap {
	/** Für jeden Zielwert vier Quellindizes und vier Gewichte. */
	indices: Int32Array;
	weights: Float32Array;
}

/** Quellindizes und Gewichte für eine Achse; Indizes am Rand werden auf das Bild begrenzt. */
const tapsFor = (sourceLength: number, targetLength: number): Tap => {
	const indices = new Int32Array(targetLength * 4);
	const weights = new Float32Array(targetLength * 4);
	const ratio = sourceLength / targetLength;
	for (let target = 0; target < targetLength; target++) {
		const center = (target + 0.5) * ratio - 0.5;
		const first = Math.floor(center) - 1;
		let sum = 0;
		for (let tap = 0; tap < 4; tap++) {
			const weight = cubicWeight(center - (first + tap));
			indices[target * 4 + tap] = Math.max(0, Math.min(sourceLength - 1, first + tap));
			weights[target * 4 + tap] = weight;
			sum += weight;
		}
		for (let tap = 0; tap < 4; tap++) weights[target * 4 + tap] /= sum;
	}
	return { indices, weights };
};

/**
 * Skaliert ein Graustufenbild bikubisch auf `width` × `height`. Eine eigene Umsetzung statt Canvas:
 * Die Glättung von `drawImage` unterscheidet sich je nach Browser, die Texterkennung soll aber
 * überall dasselbe Bild sehen. Gedacht zum Vergrößern; beim Verkleinern um mehr als die Hälfte
 * fehlt die Tiefpassfilterung.
 */
export const resizeGrayImage = (image: GrayImage, width: number, height: number): GrayImage => {
	const horizontal = tapsFor(image.width, width);
	const vertical = tapsFor(image.height, height);
	const intermediate = new Float32Array(width * image.height);
	for (let y = 0; y < image.height; y++) {
		const row = y * image.width;
		for (let x = 0; x < width; x++) {
			let value = 0;
			for (let tap = 0; tap < 4; tap++) {
				value +=
					image.data[row + horizontal.indices[x * 4 + tap]] * horizontal.weights[x * 4 + tap];
			}
			intermediate[y * width + x] = value;
		}
	}
	const data = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let value = 0;
			for (let tap = 0; tap < 4; tap++) {
				value +=
					intermediate[vertical.indices[y * 4 + tap] * width + x] * vertical.weights[y * 4 + tap];
			}
			// Uint8ClampedArray rundet und begrenzt auf 0 bis 255.
			data[y * width + x] = value;
		}
	}
	return { data, width, height };
};

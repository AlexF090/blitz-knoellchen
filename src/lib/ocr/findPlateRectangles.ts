import { histogramOf, otsuThreshold } from '#lib/image/otsuThreshold.ts';
import { luminance, type PixelRectangle, type RgbaImage } from '#lib/image/rasterImages.ts';
import { findConnectedComponents, type Component } from '#lib/ocr/connectedComponents.ts';

// Verhältnis Breite zu Höhe eines einzeiligen deutschen Kennzeichens (520 × 110 mm); der Rahmen
// und leichte Schrägsicht verschieben es, daher der großzügige Bereich.
const PLATE_ASPECT_RATIO = 4.7;
const MIN_ASPECT_RATIO = 2.8;
const MAX_ASPECT_RATIO = 6.5;
// Die Zeichen sind dunkle Löcher in der hellen Fläche; der Rest muss überwiegend gefüllt sein.
const MIN_FILL_RATIO = 0.4;
// Schmalere Flächen enthalten zu kleine Schrift für die Texterkennung.
const MIN_WIDTH = 40;
// Zusätzliche Schwellen zwischen Otsu und den hellsten Bildpunkten: Ist das Fahrzeug selbst hell
// (silberner Lack unter Laternenlicht), verschmilzt das Kennzeichen bei der Otsu-Schwelle mit ihm.
const THRESHOLD_STEPS = [0, 1 / 3, 2 / 3];
const BRIGHTEST_FRACTION = 0.01;

interface Candidate {
	rectangle: PixelRectangle;
	score: number;
	/** Die Fläche stößt an den Bildrand, ist also womöglich angeschnitten. */
	touchesBorder: boolean;
}

/** Helligkeitswert, über dem nur noch `fraction` der Bildpunkte liegt. */
const upperPercentile = (histogram: Uint32Array, pixelCount: number, fraction: number): number => {
	let level = 255;
	for (let above = histogram[255]; above < pixelCount * fraction && level > 0;) {
		above += histogram[--level];
	}
	return level;
};

/** Maske der Bildpunkte, die heller als `threshold` sind. */
const brightMask = (gray: Uint8Array, threshold: number): Uint8Array => {
	const mask = new Uint8Array(gray.length);
	for (let index = 0; index < gray.length; index++) mask[index] = gray[index] > threshold ? 1 : 0;
	return mask;
};

/** Bewertet eine helle Fläche als Kennzeichen; `null`, wenn sie keines sein kann. */
const scoreComponent = (component: Component, width: number, height: number): Candidate | null => {
	const { left, top } = component;
	const componentWidth = component.right - left + 1;
	const componentHeight = component.bottom - top + 1;
	if (componentWidth < MIN_WIDTH) return null;
	const aspectRatio = componentWidth / componentHeight;
	if (aspectRatio < MIN_ASPECT_RATIO || aspectRatio > MAX_ASPECT_RATIO) return null;
	const fillRatio = component.area / (componentWidth * componentHeight);
	if (fillRatio < MIN_FILL_RATIO) return null;

	// Wer heranzoomt, rückt das Kennzeichen in die Mitte: Nähe zur Bildmitte zählt mit.
	const centerDistance = Math.hypot(
		(left + componentWidth / 2) / width - 0.5,
		(top + componentHeight / 2) / height - 0.5
	);
	const score =
		fillRatio *
		Math.sqrt(componentWidth) *
		(1 - Math.abs(aspectRatio - PLATE_ASPECT_RATIO) / PLATE_ASPECT_RATIO) *
		(1 - centerDistance);
	return {
		rectangle: { x: left, y: top, width: componentWidth, height: componentHeight },
		score,
		touchesBorder:
			left === 0 || top === 0 || component.right === width - 1 || component.bottom === height - 1
	};
};

const overlapsMostly = (first: PixelRectangle, second: PixelRectangle): boolean => {
	const overlapWidth =
		Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x);
	const overlapHeight =
		Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y);
	if (overlapWidth <= 0 || overlapHeight <= 0) return false;
	const smallerArea = Math.min(first.width * first.height, second.width * second.height);
	return (overlapWidth * overlapHeight) / smallerArea > 0.5;
};

/**
 * Sucht helle, flache Flächen mit dem Seitenverhältnis eines Kennzeichens (um 4,7 : 1) und gibt
 * ihre Rahmen zurück, die wahrscheinlichste zuerst, höchstens `maximumCount`. Geprüft werden
 * Seitenverhältnis, Füllgrad (die Zeichen sind dunkle Löcher), Größe und Nähe zur Bildmitte.
 * Flächen am Bildrand folgen nach allen vollständig sichtbaren: Oft ist nur der Rahmen
 * angeschnitten; ob Zeichen fehlen, prüft `isolatePlateCharacters`.
 */
export const findPlateRectangles = (image: RgbaImage, maximumCount: number): PixelRectangle[] => {
	const { data, width, height } = image;
	const pixelCount = width * height;
	const gray = new Uint8Array(pixelCount);
	for (let index = 0; index < pixelCount; index++) {
		const offset = index * 4;
		gray[index] = Math.round(luminance(data[offset], data[offset + 1], data[offset + 2]));
	}
	const histogram = histogramOf(gray);
	const otsu = otsuThreshold(histogram);
	const brightest = upperPercentile(histogram, pixelCount, BRIGHTEST_FRACTION);

	const candidates: Candidate[] = [];
	for (const step of THRESHOLD_STEPS) {
		const threshold = Math.round(otsu + step * Math.max(0, brightest - otsu));
		const mask = brightMask(gray, threshold);
		for (const component of findConnectedComponents(mask, width, height)) {
			const candidate = scoreComponent(component, width, height);
			if (candidate) candidates.push(candidate);
		}
	}

	const chosen: PixelRectangle[] = [];
	// Vollständig sichtbare Flächen zuerst; angeschnittene nur, wenn Plätze frei bleiben.
	const ranked = candidates.sort(
		(first, second) =>
			Number(first.touchesBorder) - Number(second.touchesBorder) || second.score - first.score
	);
	for (const { rectangle } of ranked) {
		if (chosen.length === maximumCount) break;
		if (chosen.some((other) => overlapsMostly(other, rectangle))) continue;
		chosen.push(rectangle);
	}
	return chosen;
};

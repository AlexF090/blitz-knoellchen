import { binarizeSauvola } from '#lib/image/binarizeSauvola.ts';
import {
	luminance,
	type GrayImage,
	type PixelRectangle,
	type RgbaImage
} from '#lib/image/rasterImages.ts';
import { resizeGrayImage } from '#lib/image/resizeGrayImage.ts';
import { findConnectedComponents, type Component } from '#lib/ocr/connectedComponents.ts';

// Erwartete Zeichenhöhe im Verhältnis zur hellen Fläche des Kennzeichens (75 mm Schrift auf
// 110 mm Schild, abzüglich Rahmen); nur für die Wahl der Vergrößerung.
const EXPECTED_CHARACTER_RELATIVE_HEIGHT = 0.55;
// Zeichen sind zwischen diesen Anteilen der Kennzeichenhöhe hoch; Plaketten, Händlerschriftzug
// und Rauschen sind kleiner, der Rahmen größer.
const MIN_CHARACTER_RELATIVE_HEIGHT = 0.35;
const MAX_CHARACTER_RELATIVE_HEIGHT = 0.95;
// Kein Zeichen ist breiter als hoch (das breiteste, „M“ oder „W“, etwa 0,8-mal).
const MAX_CHARACTER_ASPECT_RATIO = 1.1;
// Zeichen derselben Zeile weichen in der Höhe höchstens so weit vom Median ab. Die Plaketten
// (HU 35 mm, Stadtsiegel 45 mm gegenüber 75 mm Schrifthöhe) fallen damit heraus.
const MAX_HEIGHT_DEVIATION = 0.2;
// Die Mitte eines Zeichens liegt höchstens so weit (in Zeichenhöhen) von der Zeilenmitte entfernt.
const MAX_CENTER_DEVIATION = 0.25;
// Ein Kennzeichen hat mindestens drei Zeichen (z. B. „B A 1“).
const MIN_CHARACTERS = 3;
// Dunkle Strecken ab dieser Länge (in Kennzeichenhöhen) sind Rahmen, keine Schrift: Der längste
// waagerechte Strich eines Zeichens ist etwa eine halbe Zeichenhöhe lang, der längste senkrechte
// so lang wie das Zeichen hoch.
const HORIZONTAL_FRAME_RUN_IN_PLATE_HEIGHTS = 0.6;
const VERTICAL_FRAME_RUN_IN_PLATE_HEIGHTS = 0.9;
// Der Euro-Streifen ist kräftig blau: Blau übersteigt Rot deutlich, und zwar fast um den ganzen
// Blauwert. Dunkle Zeichen haben in der blauen Dämmerung ebenfalls mehr Blau als Rot, aber nur
// einen Teil davon; mit dem Abstand allein würden sie als Euro-Streifen gelöscht. An echten
// Abendfotos lasen Anteile ab 0,75 alle Zeichen, die synthetischen Fixtures mit Euro-Streifen
// blieben bis 0,95 richtig.
const BLUE_OVER_RED_LIMIT = 20;
const BLUE_OVER_RED_MIN_SHARE_OF_BLUE = 0.8;
// Rand um die Textzeile in Zeichenhöhen; die Texterkennung liest mit Rand deutlich stabiler.
const MARGIN_IN_CHARACTER_HEIGHTS = 0.4;

/** Wie die Zeichen aufbereitet werden; mehrere Varianten gleichen Zufallstreffer aus. */
export interface IsolationOptions {
	/** Zeichenhöhe in Bildpunkten, auf die vergrößert wird. */
	characterHeight: number;
	/** Halbe Fensterbreite der Binarisierung nach Sauvola, in Zeichenhöhen. */
	binarizationRadius: number;
	/** Empfindlichkeit der Binarisierung nach Sauvola. */
	binarizationSensitivity: number;
}

export interface IsolatedCharacters {
	/** Schwarze Zeichen (0) auf weißem Grund (255), nur die Zeichen des Kennzeichens. */
	image: GrayImage;
	/** Anzahl der gefundenen Zeichen; berührende Zeichen zählen als eines. */
	characterCount: number;
	/**
	 * Die Fläche liegt rechts am Rand des Ausschnitts: Hinter dem letzten Zeichen können weitere
	 * fehlen. Ob die Lesung vollständig ist, entscheidet der Aufrufer am gelesenen Kennzeichen.
	 */
	cutOffAtRight: boolean;
}

const median = (values: number[]): number => {
	const sorted = values.toSorted((first, second) => first - second);
	return sorted[Math.floor(sorted.length / 2)];
};

const heightOf = (component: Component): number => component.bottom - component.top + 1;
const widthOf = (component: Component): number => component.right - component.left + 1;

/**
 * Löscht dunkle Strecken ab `minimumLength` Bildpunkten aus der Maske, die in Richtung
 * `direction` (waagerecht oder senkrecht) laufen.
 */
const removeLongRuns = (
	ink: Uint8Array,
	width: number,
	height: number,
	direction: 'horizontal' | 'vertical',
	minimumLength: number
): void => {
	const isHorizontal = direction === 'horizontal';
	const lineCount = isHorizontal ? height : width;
	const lineLength = isHorizontal ? width : height;
	const indexOf = (line: number, position: number): number =>
		isHorizontal ? line * width + position : position * width + line;
	for (let line = 0; line < lineCount; line++) {
		for (let position = 0; position < lineLength;) {
			let end = position;
			while (end < lineLength && ink[indexOf(line, end)]) end++;
			if (end - position >= minimumLength) {
				for (let erase = position; erase < end; erase++) ink[indexOf(line, erase)] = 0;
			}
			position = end + 1;
		}
	}
};

/**
 * Wählt die Zeichen der Kennzeichenzeile: Flächen passender Höhe und Breite, die in Höhe und
 * Lage zur Mehrheit passen. Plaketten, Händlerschriftzug, Schrauben und Rahmenreste fallen heraus.
 */
const selectCharacters = (components: Component[], plateHeight: number): Component[] => {
	const candidates = components.filter((component) => {
		const height = heightOf(component);
		return (
			height >= MIN_CHARACTER_RELATIVE_HEIGHT * plateHeight &&
			height <= MAX_CHARACTER_RELATIVE_HEIGHT * plateHeight &&
			widthOf(component) <= MAX_CHARACTER_ASPECT_RATIO * height
		);
	});
	if (candidates.length === 0) return [];
	const typicalHeight = median(candidates.map(heightOf));
	const typicalCenter = median(candidates.map((component) => component.top + component.bottom));
	return candidates.filter(
		(component) =>
			Math.abs(heightOf(component) - typicalHeight) <= MAX_HEIGHT_DEVIATION * typicalHeight &&
			Math.abs(component.top + component.bottom - typicalCenter) / 2 <=
				MAX_CENTER_DEVIATION * typicalHeight
	);
};

/** Welche Seiten der Kennzeichenfläche am Rand des gelesenen Ausschnitts liegen. */
interface CutEdges {
	left: boolean;
	right: boolean;
	top: boolean;
	bottom: boolean;
}

const cutEdgesOf = (image: RgbaImage, plate: PixelRectangle): CutEdges => ({
	left: plate.x <= 0,
	right: plate.x + plate.width >= image.width,
	top: plate.y <= 0,
	bottom: plate.y + plate.height >= image.height
});

/**
 * Prüft, ob links, oben oder unten Zeichen abgeschnitten sein oder ganz fehlen können, weil die
 * Kennzeichenfläche dort am Rand des Ausschnitts liegt. Links ist das immer möglich: Zwischen
 * Unterscheidungszeichen und Buchstaben sitzen oft Plaketten, eine breite Lücke beweist dort
 * nichts. Oben und unten, wenn ein Zeichen an den Rand stößt.
 */
const isCutOff = (characters: Component[], edges: CutEdges, height: number): boolean =>
	edges.left ||
	characters.some(
		(component) =>
			(edges.top && component.top === 0) || (edges.bottom && component.bottom === height - 1)
	);

/** Ein Bildpunkt des blauen Euro-Streifens, nicht nur ein bläulich beleuchteter. */
const isEuroBlue = (red: number, blue: number): boolean =>
	blue - red >= BLUE_OVER_RED_LIMIT && blue - red >= BLUE_OVER_RED_MIN_SHARE_OF_BLUE * blue;

/** Graustufen der Kennzeichenfläche; blaue Bildpunkte (Euro-Streifen) zählen als weißer Grund. */
const plateGray = (image: RgbaImage, plate: PixelRectangle): GrayImage | null => {
	const left = Math.max(0, Math.floor(plate.x));
	const top = Math.max(0, Math.floor(plate.y));
	const width = Math.min(image.width, Math.ceil(plate.x + plate.width)) - left;
	const height = Math.min(image.height, Math.ceil(plate.y + plate.height)) - top;
	if (width < 1 || height < 1) return null;
	const data = new Uint8ClampedArray(width * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const offset = ((top + y) * image.width + left + x) * 4;
			const [red, green, blue] = [
				image.data[offset],
				image.data[offset + 1],
				image.data[offset + 2]
			];
			data[y * width + x] = isEuroBlue(red, blue) ? 255 : luminance(red, green, blue);
		}
	}
	return { data, width, height };
};

/**
 * Bereitet die Fläche eines Kennzeichens für die Texterkennung vor: vergrößert sie auf eine gut
 * lesbare Schrifthöhe, binarisiert lokal adaptiv (unempfindlich gegen ungleichmäßige
 * Beleuchtung) und behält nur die Zeichen der Kennzeichenzeile. Rahmen, blauer Euro-Streifen,
 * runde Plaketten (HU, Stadtsiegel) und Händlerschriftzug werden weißer Grund. Gibt `null`
 * zurück, wenn keine Zeile mit mindestens drei Zeichen erkennbar ist.
 */
export const isolatePlateCharacters = (
	image: RgbaImage,
	plate: PixelRectangle,
	{ characterHeight: targetHeight, binarizationRadius, binarizationSensitivity }: IsolationOptions
): IsolatedCharacters | null => {
	const source = plateGray(image, plate);
	if (!source) return null;

	const scale = Math.max(1, targetHeight / (EXPECTED_CHARACTER_RELATIVE_HEIGHT * source.height));
	const enlarged = resizeGrayImage(
		source,
		Math.round(source.width * scale),
		Math.round(source.height * scale)
	);
	const { width, height } = enlarged;
	const binary = binarizeSauvola(enlarged, {
		radius: Math.round(binarizationRadius * targetHeight),
		sensitivity: binarizationSensitivity
	});
	const ink = new Uint8Array(binary.data.length);
	for (let index = 0; index < ink.length; index++) ink[index] = binary.data[index] === 0 ? 1 : 0;
	// Ohne die Rahmenlinien hängen Zeichen nahe am Rand nicht mehr am Rahmen.
	removeLongRuns(ink, width, height, 'horizontal', HORIZONTAL_FRAME_RUN_IN_PLATE_HEIGHTS * height);
	removeLongRuns(ink, width, height, 'vertical', VERTICAL_FRAME_RUN_IN_PLATE_HEIGHTS * height);

	const characters = selectCharacters(findConnectedComponents(ink, width, height), height);
	if (characters.length < MIN_CHARACTERS) return null;
	const edges = cutEdgesOf(image, plate);
	if (isCutOff(characters, edges, height)) return null;
	const medianCharacterHeight = median(characters.map(heightOf));
	const textLeft = Math.min(...characters.map((component) => component.left));
	const textRight = Math.max(...characters.map((component) => component.right));
	const textTop = Math.min(...characters.map((component) => component.top));
	const textBottom = Math.max(...characters.map((component) => component.bottom));

	// Nur die Bildpunkte der gewählten Zeichen übernehmen, nicht ganze Rechtecke: Sonst ragen
	// Reste von Rahmen und Plaketten hinein.
	const label = new Int32Array(ink.length).fill(-1);
	characters.forEach((component, characterIndex) => {
		for (let y = component.top; y <= component.bottom; y++) {
			for (let x = component.left; x <= component.right; x++) {
				if (ink[y * width + x]) label[y * width + x] = characterIndex;
			}
		}
	});
	const margin = Math.round(MARGIN_IN_CHARACTER_HEIGHTS * medianCharacterHeight);
	const outputWidth = textRight - textLeft + 1 + 2 * margin;
	const outputHeight = textBottom - textTop + 1 + 2 * margin;
	const output = new Uint8ClampedArray(outputWidth * outputHeight).fill(255);
	for (let y = textTop; y <= textBottom; y++) {
		for (let x = textLeft; x <= textRight; x++) {
			if (label[y * width + x] < 0) continue;
			output[(y - textTop + margin) * outputWidth + x - textLeft + margin] = 0;
		}
	}
	return {
		image: { data: output, width: outputWidth, height: outputHeight },
		characterCount: characters.length,
		cutOffAtRight: edges.right
	};
};

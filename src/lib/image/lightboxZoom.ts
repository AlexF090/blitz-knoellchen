import type { ContainerPoint } from '#lib/image/selectionToImageRectangle.ts';

/** Kleinste und größte Zoomstufe der Lightbox sowie die Stufe nach einem Doppeltipp. */
export const MIN_SCALE = 1;
export const MAX_SCALE = 5;
export const DOUBLE_TAP_SCALE = 3;

/** Breite und Höhe in Bildschirmpixeln. */
export interface Size {
	width: number;
	height: number;
}

/** Verschiebung des Fotos gegenüber der Mitte der Anzeigefläche in Bildschirmpixeln. */
export interface Translation {
	x: number;
	y: number;
}

/** Ein Rechteck in Bildschirmpixeln der Anzeigefläche. */
export interface ScreenRectangle {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** Begrenzt einen Zoomfaktor auf den Bereich von `MIN_SCALE` bis `MAX_SCALE`. */
export const clampScale = (value: number): number =>
	Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));

/**
 * Hält die Verschiebung so, dass der Rand des gezoomten Fotos nie in die Anzeigefläche
 * hineinwandert. Ist das Foto in einer Achse nicht größer als die Fläche, bleibt dort nur 0.
 */
export const clampTranslation = (
	translation: Translation,
	baseSize: Size,
	containerSize: Size,
	scale: number
): Translation => {
	// Math.max(0, …) verhindert negative Grenzen, die Min und Max vertauschen würden.
	const maximumX = Math.max(0, (baseSize.width * scale - containerSize.width) / 2);
	const maximumY = Math.max(0, (baseSize.height * scale - containerSize.height) / 2);
	return {
		x: Math.min(maximumX, Math.max(-maximumX, translation.x)),
		y: Math.min(maximumY, Math.max(-maximumY, translation.y))
	};
};

/**
 * Berechnet die Verschiebung, mit der der Bildpunkt unter dem Anker (Abstand zur Mitte der
 * Anzeigefläche) bei einem Wechsel der Zoomstufe an derselben Bildschirmposition bleibt.
 */
export const anchoredTranslation = (
	translation: Translation,
	anchor: ContainerPoint,
	currentScale: number,
	newScale: number
): Translation => {
	const ratio = newScale / currentScale;
	return {
		x: anchor.x - ratio * (anchor.x - translation.x),
		y: anchor.y - ratio * (anchor.y - translation.y)
	};
};

/** Zoomempfindlichkeit pro Pixel `deltaY` beim Trackpad-Pinch bzw. beim Mausrad. */
const PINCH_ZOOM_INTENSITY = 0.02;
const WHEEL_ZOOM_INTENSITY = 0.01;

/** Zoomfaktor eines Mausrad-Ticks; Trackpad-Pinch (`ctrlKey`) ist empfindlicher als das Mausrad. */
export const wheelZoomFactor = (deltaY: number, isPinchGesture: boolean): number => {
	const intensity = isPinchGesture ? PINCH_ZOOM_INTENSITY : WHEEL_ZOOM_INTENSITY;
	return Math.exp(-deltaY * intensity);
};

/** Abstand zweier Punkte, z. B. der beiden Pinch-Finger. */
export const pointDistance = (first: ContainerPoint, second: ContainerPoint): number =>
	Math.hypot(first.x - second.x, first.y - second.y);

/** Mittelpunkt zwischen zwei Punkten. */
export const pointMidpoint = (first: ContainerPoint, second: ContainerPoint): ContainerPoint => ({
	x: (first.x + second.x) / 2,
	y: (first.y + second.y) / 2
});

/**
 * Faktor, um den ein Pinch die Zoomstufe ändert. Ohne gültigen vorherigen Abstand (0 oder
 * negativ) bleibt die Stufe unverändert, damit keine Division durch 0 entsteht.
 */
export const pinchScaleRatio = (distance: number, previousDistance: number): number =>
	previousDistance > 0 ? distance / previousDistance : 1;

/** Das von zwei Eckpunkten in beliebiger Reihenfolge aufgespannte Rechteck. */
export const rectangleBetween = (start: ContainerPoint, end: ContainerPoint): ScreenRectangle => ({
	left: Math.min(start.x, end.x),
	top: Math.min(start.y, end.y),
	width: Math.abs(end.x - start.x),
	height: Math.abs(end.y - start.y)
});

/** Pfeiltasten, mit denen sich ein gezoomtes Foto verschieben lässt. */
export type PanKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

/** Schrittweite einer Pfeiltaste in Bildschirmpixeln. */
export const KEYBOARD_PAN_STEP = 80;

/**
 * Verschiebt das gezoomte Foto um einen Tastaturschritt: Die Pfeiltaste zeigt in die Richtung,
 * in der mehr vom Foto sichtbar werden soll, das Foto wandert also entgegengesetzt. Das Ergebnis
 * bleibt innerhalb der erlaubten Verschiebung.
 */
export const keyboardPanTranslation = (
	translation: Translation,
	key: PanKey,
	baseSize: Size,
	containerSize: Size,
	scale: number,
	step: number = KEYBOARD_PAN_STEP
): Translation => {
	const moved: Translation = { ...translation };
	if (key === 'ArrowLeft') moved.x += step;
	if (key === 'ArrowRight') moved.x -= step;
	if (key === 'ArrowUp') moved.y += step;
	if (key === 'ArrowDown') moved.y -= step;
	return clampTranslation(moved, baseSize, containerSize, scale);
};

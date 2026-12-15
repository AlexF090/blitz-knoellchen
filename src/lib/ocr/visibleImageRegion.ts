import type { PixelRectangle } from '#lib/image/rasterImages.ts';

/** Größe in Bildpunkten. */
export interface Size {
	width: number;
	height: number;
}

export interface ViewState {
	/** Fläche, in der das Foto angezeigt wird (Bildschirmpixel). */
	container: Size;
	/** Originalgröße des Fotos. */
	image: Size;
	/** Zoomfaktor um die Mitte der Fläche (1 = eingepasst). */
	scale: number;
	/** Verschiebung in Bildschirmpixeln, angewendet nach dem Zoom. */
	translateX: number;
	translateY: number;
}

/** Der sichtbare Teil des Fotos. */
export interface VisibleRegion {
	/** In Bildpunkten des Originalfotos. */
	rectangle: PixelRectangle;
	/** Anteil der Fotofläche, der sichtbar ist (0 bis 1). */
	coverage: number;
}

/**
 * Berechnet, welcher Teil des Fotos in der Vorschau sichtbar ist. Das Foto ist per `object-contain`
 * in die Fläche eingepasst (Ränder oben/unten oder links/rechts bleiben leer) und wird um die
 * Flächenmitte gezoomt und verschoben. Leere Ränder zählen nicht zum Ausschnitt; der Ausschnitt
 * wird auf das Foto begrenzt. Ist nichts vom Foto sichtbar, gilt das ganze Foto.
 */
export const visibleImageRegion = ({
	container,
	image,
	scale,
	translateX,
	translateY
}: ViewState): VisibleRegion => {
	const fit = Math.min(container.width / image.width, container.height / image.height);
	const fittedWidth = image.width * fit;
	const fittedHeight = image.height * fit;
	const offsetX = (container.width - fittedWidth) / 2;
	const offsetY = (container.height - fittedHeight) / 2;

	// Umkehrung von „vom Mittelpunkt skalieren, dann verschieben“ für die Flächenränder.
	const centerX = container.width / 2;
	const centerY = container.height / 2;
	const visibleLeft = centerX + (-centerX - translateX) / scale;
	const visibleRight = centerX + (container.width - centerX - translateX) / scale;
	const visibleTop = centerY + (-centerY - translateY) / scale;
	const visibleBottom = centerY + (container.height - centerY - translateY) / scale;

	const left = Math.max(visibleLeft, offsetX);
	const right = Math.min(visibleRight, offsetX + fittedWidth);
	const top = Math.max(visibleTop, offsetY);
	const bottom = Math.min(visibleBottom, offsetY + fittedHeight);

	if (right <= left || bottom <= top) {
		return { rectangle: { x: 0, y: 0, width: image.width, height: image.height }, coverage: 1 };
	}

	const rectangle = {
		x: ((left - offsetX) / fittedWidth) * image.width,
		y: ((top - offsetY) / fittedHeight) * image.height,
		width: ((right - left) / fittedWidth) * image.width,
		height: ((bottom - top) / fittedHeight) * image.height
	};
	const coverage = ((right - left) * (bottom - top)) / (fittedWidth * fittedHeight);
	return { rectangle, coverage };
};

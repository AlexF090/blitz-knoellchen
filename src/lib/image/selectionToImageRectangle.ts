import type { PixelRectangle } from '#lib/image/rasterImages.ts';
import type { ViewState } from '#lib/ocr/visibleImageRegion.ts';

/** Ein Punkt in Bildschirmpixeln, relativ zur linken oberen Ecke der Anzeigefläche. */
export interface ContainerPoint {
	x: number;
	y: number;
}

/** Kleinste Breite und Höhe einer gezogenen Auswahl in Bildschirmpixeln; kleinere gelten als Versehen. */
export const MINIMUM_SELECTION_SIZE = 8;

/**
 * Rechnet eine auf der Anzeigefläche gezogene Auswahl (zwei Eckpunkte in beliebiger Reihenfolge)
 * in ein Rechteck in Bildpunkten des Fotos um, berücksichtigt Einpassung, Zoom und Verschiebung
 * und begrenzt es auf das Foto. `null`, wenn die Auswahl zu klein ist oder das Foto nicht trifft.
 */
export const selectionToImageRectangle = (
	view: ViewState,
	start: ContainerPoint,
	end: ContainerPoint
): PixelRectangle | null => {
	if (
		Math.abs(end.x - start.x) < MINIMUM_SELECTION_SIZE ||
		Math.abs(end.y - start.y) < MINIMUM_SELECTION_SIZE
	) {
		return null;
	}

	const { container, image, scale, translateX, translateY } = view;
	const fit = Math.min(container.width / image.width, container.height / image.height);
	const offsetX = (container.width - image.width * fit) / 2;
	const offsetY = (container.height - image.height * fit) / 2;
	const centerX = container.width / 2;
	const centerY = container.height / 2;

	// Umkehrung von „eingepasst, um die Flächenmitte skaliert, dann verschoben“.
	const toImageX = (screenX: number) =>
		(centerX + (screenX - centerX - translateX) / scale - offsetX) / fit;
	const toImageY = (screenY: number) =>
		(centerY + (screenY - centerY - translateY) / scale - offsetY) / fit;

	const left = Math.max(0, toImageX(Math.min(start.x, end.x)));
	const right = Math.min(image.width, toImageX(Math.max(start.x, end.x)));
	const top = Math.max(0, toImageY(Math.min(start.y, end.y)));
	const bottom = Math.min(image.height, toImageY(Math.max(start.y, end.y)));
	if (right <= left || bottom <= top) return null;

	return { x: left, y: top, width: right - left, height: bottom - top };
};

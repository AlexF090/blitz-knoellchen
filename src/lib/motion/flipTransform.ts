/** Ein Rechteck in Viewport-Koordinaten (wie `DOMRect`, aber ohne Browser-Abhängigkeit). */
export interface FlipRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** Startzustand einer Shared-Element-Transition relativ zur Endposition. */
export interface FlipTransform {
	translateX: number;
	translateY: number;
	/** Gleichmäßiger Skalierungsfaktor, damit das Bild nicht verzerrt. */
	scale: number;
	/** Wie weit das Endelement an jeder Seite beschnitten wird, damit es den Ursprung ausfüllt. */
	clipInsetX: number;
	clipInsetY: number;
}

/**
 * Berechnet, wie das Endelement (`to`) transformiert werden muss, damit es genau über dem
 * Ursprungselement (`from`) liegt. Der Faktor füllt den Ursprung vollständig aus (wie
 * `object-fit: cover`); der überstehende Rest wird über die Beschneidungswerte ausgeblendet.
 * Gibt `null` zurück, wenn eines der Rechtecke keine Fläche hat.
 */
export const computeFlipTransform = (from: FlipRect, to: FlipRect): FlipTransform | null => {
	if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) return null;

	const scale = Math.max(from.width / to.width, from.height / to.height);
	const fromCenterX = from.left + from.width / 2;
	const fromCenterY = from.top + from.height / 2;
	const toCenterX = to.left + to.width / 2;
	const toCenterY = to.top + to.height / 2;

	return {
		translateX: fromCenterX - toCenterX,
		translateY: fromCenterY - toCenterY,
		scale,
		clipInsetX: Math.max(0, (to.width - from.width / scale) / 2),
		clipInsetY: Math.max(0, (to.height - from.height / scale) / 2)
	};
};

/** Prüft, ob ein Rechteck Fläche hat und sich mit dem Viewport überschneidet. */
export const isRectVisible = (
	rect: FlipRect,
	viewport: { width: number; height: number }
): boolean =>
	rect.width > 0 &&
	rect.height > 0 &&
	rect.left < viewport.width &&
	rect.top < viewport.height &&
	rect.left + rect.width > 0 &&
	rect.top + rect.height > 0;

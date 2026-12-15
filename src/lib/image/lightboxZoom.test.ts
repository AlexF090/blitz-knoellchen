import {
	anchoredTranslation,
	clampScale,
	clampTranslation,
	KEYBOARD_PAN_STEP,
	keyboardPanTranslation,
	MAX_SCALE,
	MIN_SCALE,
	pinchScaleRatio,
	pointDistance,
	pointMidpoint,
	rectangleBetween,
	wheelZoomFactor
} from '#lib/image/lightboxZoom.ts';
import { describe, expect, it } from 'vitest';

describe('clampScale', () => {
	it('lässt Werte im Bereich unverändert', () => {
		expect(clampScale(2.5)).toBe(2.5);
	});
	it('begrenzt an den Rändern', () => {
		expect(clampScale(MIN_SCALE)).toBe(MIN_SCALE);
		expect(clampScale(MAX_SCALE)).toBe(MAX_SCALE);
		expect(clampScale(0.2)).toBe(MIN_SCALE);
		expect(clampScale(99)).toBe(MAX_SCALE);
	});
	it('behandelt 0 und negative Werte als Minimum', () => {
		expect(clampScale(0)).toBe(MIN_SCALE);
		expect(clampScale(-3)).toBe(MIN_SCALE);
	});
});

describe('clampTranslation', () => {
	const baseSize = { width: 100, height: 60 };
	const containerSize = { width: 100, height: 100 };

	// Die Rechnung darf -0 liefern; für die Anzeige ist das gleichwertig mit 0.
	const withoutNegativeZero = (translation: { x: number; y: number }) => ({
		x: translation.x + 0,
		y: translation.y + 0
	});

	it('erlaubt keine Verschiebung, solange das Foto nicht größer als die Fläche ist', () => {
		expect(
			withoutNegativeZero(clampTranslation({ x: 40, y: -40 }, baseSize, containerSize, 1))
		).toEqual({ x: 0, y: 0 });
	});
	it('begrenzt auf die halbe Überstandsbreite je Achse', () => {
		// Breite 200 - 100 = 100 Überstand -> ±50; Höhe 120 gegen 100 -> ±10.
		expect(clampTranslation({ x: 80, y: -80 }, baseSize, containerSize, 2)).toEqual({
			x: 50,
			y: -10
		});
	});
	it('lässt Werte innerhalb der Grenzen und genau auf der Grenze unverändert', () => {
		expect(clampTranslation({ x: 20, y: 5 }, baseSize, containerSize, 2)).toEqual({ x: 20, y: 5 });
		expect(clampTranslation({ x: -50, y: 10 }, baseSize, containerSize, 2)).toEqual({
			x: -50,
			y: 10
		});
	});
	it('behandelt Nullgrößen und negative Zoomstufen ohne negative Grenzen', () => {
		expect(
			withoutNegativeZero(
				clampTranslation({ x: 5, y: 5 }, { width: 0, height: 0 }, containerSize, 3)
			)
		).toEqual({ x: 0, y: 0 });
		expect(
			withoutNegativeZero(clampTranslation({ x: 5, y: -5 }, baseSize, containerSize, -1))
		).toEqual({ x: 0, y: 0 });
	});
});

describe('anchoredTranslation', () => {
	it('lässt die Verschiebung bei gleicher Zoomstufe unverändert', () => {
		expect(anchoredTranslation({ x: 7, y: -3 }, { x: 20, y: 10 }, 2, 2)).toEqual({ x: 7, y: -3 });
	});
	it('hält den Mittelpunkt als Anker ortsfest', () => {
		expect(anchoredTranslation({ x: 0, y: 0 }, { x: 0, y: 0 }, 1, 3)).toEqual({ x: 0, y: 0 });
	});
	it('verschiebt gegen den Anker beim Hineinzoomen', () => {
		expect(anchoredTranslation({ x: 0, y: 0 }, { x: 10, y: -20 }, 1, 2)).toEqual({
			x: -10,
			y: 20
		});
	});
});

describe('wheelZoomFactor', () => {
	it('liefert 1 ohne Scrollen', () => {
		expect(wheelZoomFactor(0, false)).toBe(1);
	});
	it('zoomt bei negativem deltaY hinein, bei positivem heraus', () => {
		expect(wheelZoomFactor(-100, false)).toBeGreaterThan(1);
		expect(wheelZoomFactor(100, false)).toBeLessThan(1);
	});
	it('ist beim Trackpad-Pinch doppelt so empfindlich', () => {
		expect(wheelZoomFactor(-10, true)).toBeCloseTo(Math.exp(0.2));
		expect(wheelZoomFactor(-10, false)).toBeCloseTo(Math.exp(0.1));
	});
});

describe('pointDistance und pointMidpoint', () => {
	it('berechnet den Abstand symmetrisch', () => {
		expect(pointDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
		expect(pointDistance({ x: 3, y: 4 }, { x: 0, y: 0 })).toBe(5);
	});
	it('liefert 0 für identische Punkte', () => {
		expect(pointDistance({ x: 2, y: 2 }, { x: 2, y: 2 })).toBe(0);
	});
	it('berechnet den Mittelpunkt, auch bei negativen Koordinaten', () => {
		expect(pointMidpoint({ x: -4, y: 2 }, { x: 6, y: 8 })).toEqual({ x: 1, y: 5 });
	});
});

describe('pinchScaleRatio', () => {
	it('liefert das Verhältnis der Abstände', () => {
		expect(pinchScaleRatio(150, 100)).toBe(1.5);
		expect(pinchScaleRatio(50, 100)).toBe(0.5);
	});
	it('lässt die Stufe bei ungültigem vorherigem Abstand unverändert', () => {
		expect(pinchScaleRatio(100, 0)).toBe(1);
		expect(pinchScaleRatio(100, -5)).toBe(1);
	});
});

describe('rectangleBetween', () => {
	it('ist unabhängig von der Reihenfolge der Eckpunkte', () => {
		const expected = { left: 10, top: 20, width: 30, height: 40 };
		expect(rectangleBetween({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(expected);
		expect(rectangleBetween({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(expected);
		expect(rectangleBetween({ x: 40, y: 20 }, { x: 10, y: 60 })).toEqual(expected);
	});
	it('liefert Größe 0 für identische Punkte', () => {
		expect(rectangleBetween({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({
			left: 5,
			top: 5,
			width: 0,
			height: 0
		});
	});
});

describe('keyboardPanTranslation', () => {
	const baseSize = { width: 400, height: 300 };
	const containerSize = { width: 400, height: 300 };
	const pan = (key: Parameters<typeof keyboardPanTranslation>[1], x = 0, y = 0) =>
		keyboardPanTranslation({ x, y }, key, baseSize, containerSize, 3);

	it('schiebt das Foto entgegen der Pfeilrichtung', () => {
		expect(pan('ArrowLeft')).toEqual({ x: KEYBOARD_PAN_STEP, y: 0 });
		expect(pan('ArrowRight')).toEqual({ x: -KEYBOARD_PAN_STEP, y: 0 });
		expect(pan('ArrowUp')).toEqual({ x: 0, y: KEYBOARD_PAN_STEP });
		expect(pan('ArrowDown')).toEqual({ x: 0, y: -KEYBOARD_PAN_STEP });
	});

	it('hält die Verschiebung innerhalb der Grenzen', () => {
		// Bei Zoom 3 sind 400 px Spielraum je Seite in x und 300 px in y.
		expect(pan('ArrowLeft', 380)).toEqual({ x: 400, y: 0 });
		expect(pan('ArrowDown', 0, -290)).toEqual({ x: 0, y: -300 });
	});

	it('bleibt ohne Spielraum bei 0', () => {
		const result = keyboardPanTranslation({ x: 0, y: 0 }, 'ArrowLeft', baseSize, containerSize, 1);
		expect(result.x).toBeCloseTo(0);
	});

	it('nutzt eine übergebene Schrittweite', () => {
		expect(
			keyboardPanTranslation({ x: 0, y: 0 }, 'ArrowLeft', baseSize, containerSize, 3, 10)
		).toEqual({ x: 10, y: 0 });
	});
});

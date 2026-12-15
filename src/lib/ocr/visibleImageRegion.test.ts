import { describe, expect, it } from 'vitest';
import { visibleImageRegion, type ViewState } from './visibleImageRegion';

const view = (overrides: Partial<ViewState> = {}): ViewState => ({
	container: { width: 400, height: 400 },
	image: { width: 2000, height: 1000 },
	scale: 1,
	translateX: 0,
	translateY: 0,
	...overrides
});

describe('visibleImageRegion', () => {
	it('liefert ohne Zoom das ganze Foto, auch mit Rändern oben und unten', () => {
		const { rectangle, coverage } = visibleImageRegion(view());

		expect(rectangle).toEqual({ x: 0, y: 0, width: 2000, height: 1000 });
		expect(coverage).toBeCloseTo(1);
	});

	it('liefert bei exakt passender Fläche ebenfalls das ganze Foto', () => {
		const { rectangle } = visibleImageRegion(
			view({ container: { width: 400, height: 200 }, image: { width: 2000, height: 1000 } })
		);

		expect(rectangle).toEqual({ x: 0, y: 0, width: 2000, height: 1000 });
	});

	it('zeigt bei Zoom 2 die mittlere Hälfte der Breite', () => {
		// Fläche 400 px breit, Foto 400 px eingepasst: bei Zoom 2 sind die mittleren 200 px sichtbar.
		const { rectangle, coverage } = visibleImageRegion(view({ scale: 2 }));

		expect(rectangle.x).toBeCloseTo(500);
		expect(rectangle.width).toBeCloseTo(1000);
		// Höhe: Fläche 400 px entspricht bei Zoom 2 200 Flächenpixeln um die Mitte; das Foto ist nur
		// 200 px hoch eingepasst, also bleibt die Höhe vollständig sichtbar (100 px beidseits Rand).
		expect(rectangle.y).toBeCloseTo(0);
		expect(rectangle.height).toBeCloseTo(1000);
		expect(coverage).toBeCloseTo(0.5);
	});

	it('verschiebt den Ausschnitt mit dem Pan', () => {
		// Das Bild wird nach links geschoben (translateX < 0): rechts davon wird sichtbar.
		const { rectangle } = visibleImageRegion(view({ scale: 2, translateX: -200 }));

		expect(rectangle.x).toBeCloseTo(1000);
		expect(rectangle.width).toBeCloseTo(1000);
	});

	it('klemmt auf die Fotogrenzen, wenn der Pan über den Rand hinausgeht', () => {
		const { rectangle } = visibleImageRegion(view({ scale: 2, translateX: 250 }));

		// Erlaubt wären höchstens 200 px Pan; bei 250 ragt das Bild links über den Fotorand hinaus.
		expect(rectangle.x).toBe(0);
		expect(rectangle.width).toBeCloseTo(875);
	});

	it('zieht Letterbox-Ränder beim Zoomen ab', () => {
		// Hochformat-Fläche, Querformat-Foto: oben und unten je 150 px leer. Zoom 2 zeigt in der
		// Höhe 200 Flächenpixel um die Mitte, das Foto füllt davon die mittleren 100 px.
		const { rectangle } = visibleImageRegion(
			view({ container: { width: 400, height: 500 }, scale: 2 })
		);

		expect(rectangle.y).toBeCloseTo(0);
		expect(rectangle.height).toBeCloseTo(1000);
		expect(rectangle.width).toBeCloseTo(1000);
	});

	it('zoomt hoch genug heran, um ein kleines Detail zu liefern', () => {
		const { rectangle, coverage } = visibleImageRegion(view({ scale: 5 }));

		expect(rectangle.width).toBeCloseTo(400);
		expect(rectangle.x).toBeCloseTo(800);
		expect(coverage).toBeLessThan(0.2);
	});

	it('fällt auf das ganze Foto zurück, wenn nichts davon sichtbar ist', () => {
		const { rectangle, coverage } = visibleImageRegion(view({ scale: 2, translateX: 1e6 }));

		expect(rectangle).toEqual({ x: 0, y: 0, width: 2000, height: 1000 });
		expect(coverage).toBe(1);
	});
});

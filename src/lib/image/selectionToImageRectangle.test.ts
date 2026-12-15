import { describe, expect, it } from 'vitest';
import type { ViewState } from '#lib/ocr/visibleImageRegion.ts';
import { MINIMUM_SELECTION_SIZE, selectionToImageRectangle } from './selectionToImageRectangle';

const view = (overrides: Partial<ViewState> = {}): ViewState => ({
	container: { width: 400, height: 400 },
	image: { width: 2000, height: 1000 },
	scale: 1,
	translateX: 0,
	translateY: 0,
	...overrides
});

describe('selectionToImageRectangle', () => {
	it('rechnet ohne Zoom über die Einpassung in Bildpunkte um', () => {
		// Foto 400 × 200 eingepasst, 100 px Rand oben: Faktor 5.
		const rectangle = selectionToImageRectangle(view(), { x: 40, y: 120 }, { x: 80, y: 160 });

		expect(rectangle).toEqual({ x: 200, y: 100, width: 200, height: 200 });
	});

	it('akzeptiert Eckpunkte in beliebiger Reihenfolge', () => {
		const rectangle = selectionToImageRectangle(view(), { x: 80, y: 160 }, { x: 40, y: 120 });

		expect(rectangle).toEqual({ x: 200, y: 100, width: 200, height: 200 });
	});

	it('berücksichtigt Zoom und Verschiebung', () => {
		// Zoom 2 um die Mitte (200/200), 100 px nach links verschoben.
		const rectangle = selectionToImageRectangle(
			view({ scale: 2, translateX: -100 }),
			{ x: 200, y: 200 },
			{ x: 240, y: 220 }
		);

		// Bildschirm 200 → Fläche 200 + 100/2 = 250 → Bild 1250; 240 → 270 → 1350.
		expect(rectangle).toEqual({ x: 1250, y: 500, width: 100, height: 50 });
	});

	it('begrenzt die Auswahl auf das Foto', () => {
		const rectangle = selectionToImageRectangle(view(), { x: -20, y: 0 }, { x: 40, y: 120 });

		expect(rectangle).toEqual({ x: 0, y: 0, width: 200, height: 100 });
	});

	it('ignoriert versehentlich winzige Auswahlen', () => {
		const tiny = MINIMUM_SELECTION_SIZE - 1;

		expect(selectionToImageRectangle(view(), { x: 50, y: 150 }, { x: 50 + tiny, y: 190 })).toBe(
			null
		);
		expect(selectionToImageRectangle(view(), { x: 50, y: 150 }, { x: 90, y: 150 + tiny })).toBe(
			null
		);
	});

	it('liefert null, wenn die Auswahl nur den leeren Rand trifft', () => {
		expect(selectionToImageRectangle(view(), { x: 10, y: 10 }, { x: 90, y: 90 })).toBe(null);
	});
});

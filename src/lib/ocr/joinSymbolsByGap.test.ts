import { describe, expect, it } from 'vitest';
import { joinSymbolsByGap, type PositionedSymbol } from './joinSymbolsByGap';

const symbol = (text: string, x0: number, x1: number): PositionedSymbol => ({
	text,
	x0,
	x1,
	y0: 0,
	y1: 60
});

describe('joinSymbolsByGap', () => {
	it('lässt dicht stehende Zeichen zusammen', () => {
		expect(
			joinSymbolsByGap([[symbol('K', 0, 40), symbol('-', 48, 70), symbol('A', 78, 120)]])
		).toBe('K-A');
	});

	it('trennt ein abgesetztes Zeichen wie das D der Euro-Plakette ab', () => {
		expect(
			joinSymbolsByGap([[symbol('3', 0, 23), symbol('K', 62, 120), symbol('-', 128, 150)]])
		).toBe('3 K-');
	});

	it('trennt ein deutlich kleineres Zeichen auch ohne Lücke ab', () => {
		const small = { text: 'S', x0: 0, x1: 23, y0: 20, y1: 45 };
		const tall = (text: string, x0: number): PositionedSymbol => ({
			text,
			x0,
			x1: x0 + 40,
			y0: 0,
			y1: 100
		});
		expect(joinSymbolsByGap([[small, tall('K', 24), tall('A', 64), tall('B', 104)]])).toBe('S KAB');
	});

	it('lässt einen niedrigen Bindestrich zwischen großen Zeichen unberührt', () => {
		const hyphen = { text: '-', x0: 40, x1: 60, y0: 40, y1: 50 };
		const tall = (text: string, x0: number): PositionedSymbol => ({
			text,
			x0,
			x1: x0 + 40,
			y0: 0,
			y1: 100
		});
		expect(joinSymbolsByGap([[tall('K', 0), hyphen, tall('A', 60), tall('B', 100)]])).toBe('K-AB');
	});

	it('trennt an Wortanfängen der Erkennung, auch ohne Lücke', () => {
		const symbols = [
			{ ...symbol('B', 0, 40), startsWord: true },
			{ ...symbol('N', 41, 80) },
			{ ...symbol('K', 82, 120), startsWord: true }
		];

		expect(joinSymbolsByGap([symbols])).toBe('BN K');
	});

	it('behandelt Zeilen getrennt und überspringt leere', () => {
		expect(joinSymbolsByGap([[symbol('K', 0, 40)], [], [symbol('1', 0, 20)]])).toBe('K\n\n1');
	});

	it('liefert für gar keine Zeilen einen leeren Text', () => {
		expect(joinSymbolsByGap([])).toBe('');
	});

	it('nutzt bei gerader Zeichenzahl den Mittelwert der beiden mittleren Höhen', () => {
		const tall = { ...symbol('K', 0, 40), y1: 100 };
		const small = { ...symbol('-', 48, 70), y1: 20 };
		// Mittelwert 60 → Lücke ab 27; Abstand 30 trennt.
		expect(joinSymbolsByGap([[tall, { ...small, x0: 70, x1: 90 }]])).toBe('K -');
	});
});

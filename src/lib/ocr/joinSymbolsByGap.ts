/** Ein erkanntes Zeichen mit seinem Rahmen im Bild (Bildpunkte). */
export interface PositionedSymbol {
	text: string;
	x0: number;
	x1: number;
	y0: number;
	y1: number;
	/** Die Erkennung hat vor diesem Zeichen ein neues Wort begonnen. */
	startsWord?: boolean;
}

// Ab diesem Abstand (in Zeichenhöhen) zwischen zwei Zeichen gilt eine Lücke als Wortgrenze. Der
// Abstand zwischen Zeichen einer Schrift liegt weit darunter, der zur Euro-Plakette („D“) darüber.
const WORD_GAP_IN_HEIGHTS = 0.45;

// Das „D“ der Euro-Plakette ist deutlich kleiner als die Zeichen des Kennzeichens. In Bildern mit
// viel Umgebung liefert die Erkennung unzuverlässige Zeichenrahmen und fast keine Lücke; die
// Größe trennt es dann trotzdem ab. Bindestriche sind von Natur aus niedrig und zählen nicht.
const SMALL_GLYPH_IN_HEIGHTS = 0.6;

const median = (values: number[]): number => {
	const sorted = [...values].sort((first, second) => first - second);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};

const joinLine = (symbols: readonly PositionedSymbol[]): string => {
	if (symbols.length === 0) return '';
	const medianHeight = median(symbols.map((symbol) => symbol.y1 - symbol.y0));
	const wordGap = WORD_GAP_IN_HEIGHTS * medianHeight;
	const isSmallGlyph = (symbol: PositionedSymbol): boolean =>
		/^[A-Z0-9]$/i.test(symbol.text) &&
		symbol.y1 - symbol.y0 < SMALL_GLYPH_IN_HEIGHTS * medianHeight;

	return symbols
		.map((symbol, index) => {
			const previous = symbols[index - 1];
			if (previous === undefined) return symbol.text;
			const hasGap = symbol.x0 - previous.x1 > wordGap;
			const sizeChanges = isSmallGlyph(symbol) !== isSmallGlyph(previous);
			return hasGap || sizeChanges || symbol.startsWord ? ` ${symbol.text}` : symbol.text;
		})
		.join('');
};

/**
 * Setzt den Text aus einzelnen Zeichen zusammen und fügt bei jedem Wortanfang der Erkennung und
 * bei jeder großen Lücke ein Leerzeichen ein. Die Texterkennung liest das „D“ der Euro-Plakette oft ohne Lücke an das Kennzeichen
 * angeklebt („3K-AB 1234“); die Lücke im Bild trennt es wieder ab.
 */
export const joinSymbolsByGap = (lines: readonly (readonly PositionedSymbol[])[]): string =>
	lines.map(joinLine).join('\n');

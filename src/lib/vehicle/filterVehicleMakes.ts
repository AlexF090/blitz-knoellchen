/** Normalisiert für den Vergleich: klein geschrieben, ohne Akzente und Diakritika. */
const normalizeForSearch = (text: string): string =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim();

/**
 * Filtert Marken nach einer Eingabe, unabhängig von Groß-/Kleinschreibung und Akzenten
 * („skoda" findet „Škoda", „citroen" findet „Citroën"). Treffer am Wortanfang stehen vor
 * Treffern mitten im Namen; innerhalb beider Gruppen bleibt die Reihenfolge der Eingabeliste.
 * Eine leere Eingabe liefert alle Marken.
 */
export const filterVehicleMakes = (query: string, makes: readonly string[]): string[] => {
	const needle = normalizeForSearch(query);
	if (!needle) return [...makes];

	const prefixMatches: string[] = [];
	const substringMatches: string[] = [];
	for (const make of makes) {
		const haystack = normalizeForSearch(make);
		if (haystack.startsWith(needle)) prefixMatches.push(make);
		else if (haystack.includes(needle)) substringMatches.push(make);
	}
	return [...prefixMatches, ...substringMatches];
};

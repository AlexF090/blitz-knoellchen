/**
 * Liefert den Wert zu einem eigenen Schlüssel der Tabelle, sonst `null`. Geerbte Schlüssel wie
 * `toString` oder `constructor` zählen nicht, denn Schlüssel stammen häufig von außen (Formular,
 * Entwurf, Sicherung).
 */
export const findOwnValue = <Value>(
	table: Readonly<Record<string, Value>>,
	key: string
): Value | null => (Object.hasOwn(table, key) ? table[key] : null);

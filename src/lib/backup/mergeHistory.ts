import type { HistoryEntry } from '#lib/history/db.ts';

/** Ergebnis des Zusammenführens: nur die zu schreibenden Einträge und die Zahl der Duplikate. */
export interface HistoryMerge {
	added: HistoryEntry[];
	alreadyPresent: number;
}

/**
 * Führt eingelesene Einträge mit der lokalen Historie zusammen. Vorhandene Einträge bleiben
 * unverändert, nur Einträge mit unbekannter id kommen hinzu.
 */
export const mergeHistory = (existing: HistoryEntry[], incoming: HistoryEntry[]): HistoryMerge => {
	const knownIds = new Set(existing.map((entry) => entry.id));
	const added: HistoryEntry[] = [];
	for (const entry of incoming) {
		// Auch doppelte ids innerhalb der Datei zählen nur einmal.
		if (knownIds.has(entry.id)) continue;
		knownIds.add(entry.id);
		added.push(entry);
	}
	return { added, alreadyPresent: incoming.length - added.length };
};

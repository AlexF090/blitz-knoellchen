import type { HistoryEntry } from '#lib/history/db.ts';
import { plateIdentityKey } from '#lib/history/plateIdentity.ts';
import { diffHistoryEntries, type HistoryFieldDiff } from '#lib/backup/compareHistoryEntries.ts';

/** Gleiche id in App und Sicherung, aber abweichender Inhalt. */
export interface HistoryConflict {
	local: HistoryEntry;
	incoming: HistoryEntry;
	differences: HistoryFieldDiff[];
}

/** Andere id, aber derselbe Vorfall (Kennzeichen, Tatdatum, Tatzeit) wie ein Eintrag der App. */
export interface HistoryDuplicate {
	local: HistoryEntry;
	incoming: HistoryEntry;
}

/** Ergebnis des Abgleichs einer Sicherung mit der lokalen Historie. */
export interface HistoryMerge {
	/** Unbekannte Einträge ohne Verdacht auf Dublette; sie kommen ohne Rückfrage hinzu. */
	added: HistoryEntry[];
	/** Einträge, die es inhaltsgleich schon gibt, plus doppelte ids innerhalb der Datei. */
	alreadyPresent: number;
	conflicts: HistoryConflict[];
	possibleDuplicates: HistoryDuplicate[];
}

// Ältere Einträge ohne Vorfall haben weder Tatdatum noch Tatzeit; ohne sicheren Schlüssel gelten
// sie nie als Dublette.
const incidentKey = (entry: HistoryEntry): string | undefined => {
	if (!entry.incident) return undefined;
	const plateKey = plateIdentityKey(
		entry.incident.licensePlate,
		entry.incident.licensePlateCountry
	);
	if (!plateKey) return undefined;
	return `${plateKey}|${entry.incident.date}|${entry.incident.time}`;
};

/**
 * Gleicht eingelesene Einträge mit der lokalen Historie ab. Die id ist die Identität: Unbekannte
 * ids kommen hinzu, bekannte mit gleichem Inhalt werden übersprungen, bekannte mit anderem
 * Inhalt und unbekannte mit gleichem Vorfall landen zur Entscheidung beim Nutzer.
 */
export const mergeHistory = async (
	existing: HistoryEntry[],
	incoming: HistoryEntry[]
): Promise<HistoryMerge> => {
	const localById = new Map(existing.map((entry) => [entry.id, entry]));
	const localByIncident = new Map<string, HistoryEntry>();
	for (const entry of existing) {
		const key = incidentKey(entry);
		if (key && !localByIncident.has(key)) localByIncident.set(key, entry);
	}

	const seenIds = new Set<string>();
	const merge: HistoryMerge = {
		added: [],
		alreadyPresent: 0,
		conflicts: [],
		possibleDuplicates: []
	};
	for (const entry of incoming) {
		// Auch doppelte ids innerhalb der Datei zählen nur einmal.
		if (seenIds.has(entry.id)) {
			merge.alreadyPresent += 1;
			continue;
		}
		seenIds.add(entry.id);

		const local = localById.get(entry.id);
		if (local) {
			const differences = await diffHistoryEntries(local, entry);
			if (differences.length === 0) merge.alreadyPresent += 1;
			else merge.conflicts.push({ local, incoming: entry, differences });
			continue;
		}

		const key = incidentKey(entry);
		const sameIncident = key ? localByIncident.get(key) : undefined;
		if (sameIncident) merge.possibleDuplicates.push({ local: sameIncident, incoming: entry });
		else merge.added.push(entry);
	}
	return merge;
};

/** Ob der Nutzer vor dem Einspielen entscheiden muss. */
export const needsDecision = (merge: HistoryMerge): boolean =>
	merge.conflicts.length > 0 || merge.possibleDuplicates.length > 0;

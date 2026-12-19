import type { HistoryEntry } from '#lib/history/db.ts';
import type { HistoryMerge } from '#lib/backup/mergeHistory.ts';

/** Wahl bei abweichendem Inhalt derselben Meldung. */
export type ConflictResolution = 'keepLocal' | 'useBackup';
/** Wahl bei einer möglichen Dublette mit anderer id. */
export type DuplicateResolution = 'skip' | 'keepBoth';

/** Entscheidungen des Nutzers, jeweils nach id des Eintrags aus der Sicherung. */
export interface MergeDecisions {
	conflicts: ReadonlyMap<string, ConflictResolution>;
	duplicates: ReadonlyMap<string, DuplicateResolution>;
}

/** Was nach den Entscheidungen geschrieben wird, und die Zahlen für die Ergebnismeldung. */
export interface WritePlan {
	entries: HistoryEntry[];
	added: number;
	alreadyPresent: number;
	replaced: number;
	keptLocal: number;
	skippedDuplicates: number;
}

/** Standard ohne Entscheidung: Nichts in der App geht verloren, nichts kommt doppelt hinzu. */
export const DEFAULT_CONFLICT_RESOLUTION: ConflictResolution = 'keepLocal';
export const DEFAULT_DUPLICATE_RESOLUTION: DuplicateResolution = 'skip';

/**
 * Baut aus Abgleich und Entscheidungen die Liste der zu schreibenden Einträge. Ein Eintrag mit
 * bekannter id ersetzt beim Schreiben den lokalen (`addEntry` speichert per `put`).
 */
export const buildWritePlan = (merge: HistoryMerge, decisions: MergeDecisions): WritePlan => {
	const replacements = merge.conflicts
		.filter(
			({ incoming }) =>
				(decisions.conflicts.get(incoming.id) ?? DEFAULT_CONFLICT_RESOLUTION) === 'useBackup'
		)
		.map(({ incoming }) => incoming);
	const acceptedDuplicates = merge.possibleDuplicates
		.filter(
			({ incoming }) =>
				(decisions.duplicates.get(incoming.id) ?? DEFAULT_DUPLICATE_RESOLUTION) === 'keepBoth'
		)
		.map(({ incoming }) => incoming);
	const newEntries = [...merge.added, ...acceptedDuplicates];
	return {
		entries: [...newEntries, ...replacements],
		added: newEntries.length,
		alreadyPresent: merge.alreadyPresent,
		replaced: replacements.length,
		keptLocal: merge.conflicts.length - replacements.length,
		skippedDuplicates: merge.possibleDuplicates.length - acceptedDuplicates.length
	};
};

const countMessages = (count: number): string =>
	`${count} ${count === 1 ? 'Meldung' : 'Meldungen'}`;

/** Ergebnismeldung nach dem Einspielen; Zusatzangaben erscheinen nur, wenn sie vorkommen. */
export const describeWritePlan = (plan: WritePlan): string => {
	const parts = [
		`${plan.added} ${plan.added === 1 ? 'neue Meldung' : 'neue Meldungen'} übernommen`,
		`${plan.alreadyPresent} bereits vorhanden`
	];
	if (plan.replaced > 0)
		parts.push(`${countMessages(plan.replaced)} aus der Sicherung aktualisiert`);
	if (plan.keptLocal > 0) parts.push(`${countMessages(plan.keptLocal)} wie in der App behalten`);
	if (plan.skippedDuplicates > 0) {
		parts.push(
			`${plan.skippedDuplicates} ${plan.skippedDuplicates === 1 ? 'mögliche Dublette' : 'mögliche Dubletten'} nicht übernommen`
		);
	}
	return `${parts.join(', ')}.`;
};

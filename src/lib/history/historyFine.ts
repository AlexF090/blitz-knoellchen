import type { IncidentType } from '#lib/config/cities.ts';
import { estimateFine, type FineRange } from '#lib/fines/estimateFine.ts';
import type { HistoryEntry } from './db';

/**
 * Liefert das geschätzte Bußgeld eines Historien-Eintrags. Einträge älterer Versionen haben keine
 * gespeicherte Schätzung; sie wird dann über die gespeicherten Labels rekonstruiert.
 */
// Ältere Einträge speichern weder ids noch Halte-/Parkverstoß. Labels sind daher der einzige
// Schlüssel, und ohne Zeitmodus gilt der Park-Satz.
export const estimateHistoryEntryFine = (
	entry: HistoryEntry,
	incidentTypes: IncidentType[]
): FineRange | null => {
	if (entry.fineEstimate) return entry.fineEstimate;
	const matchedTypes = incidentTypes.filter((type) =>
		entry.incidentTypeLabels.includes(type.label)
	);
	if (matchedTypes.length !== entry.incidentTypeLabels.length) return null;
	return estimateFine({
		incidentTypes: matchedTypes,
		isStopping: false,
		hasObstruction: (entry.impairmentLabels?.length ?? 0) > 0,
		hasEndangerment: (entry.endangeredPersonLabels?.length ?? 0) > 0
	});
};

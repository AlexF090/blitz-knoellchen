import type { IncidentType } from '#lib/config/cities.ts';

/** Kurzer Grund unter einem Auffangtatbestand, der wegen der übrigen Auswahl entfällt. */
export const OBSTRUCTION_FALLBACK_COVERED_REASON =
	'Entfällt, weil die gewählten Verstöße die Behinderung schon erfassen.';

const hasObstructionTier = (type: IncidentType): boolean =>
	type.fines.stopping?.obstruction !== undefined || type.fines.parking.obstruction !== undefined;

/**
 * Liefert die ids der Auffangtatbestände für Behinderung (`obstructionFallback`), die entfallen,
 * weil mindestens ein anderer gewählter Verstoß eine eigene Behinderungsstufe hat. § 1 Abs. 2 StVO
 * tritt hinter den spezielleren Verstoß zurück; ohne dessen Behinderungsstufe (z. B. Parkscheibe)
 * bleibt er wählbar.
 */
export const findCoveredObstructionFallbackIds = (
	selectedIds: string[],
	incidentTypes: IncidentType[]
): string[] => {
	const isCovered = incidentTypes.some(
		(type) => !type.obstructionFallback && selectedIds.includes(type.id) && hasObstructionTier(type)
	);
	if (!isCovered) return [];
	return incidentTypes.filter((type) => type.obstructionFallback).map((type) => type.id);
};

/** Entfernt aus der Auswahl die Auffangtatbestände, die die übrigen Verstöße schon abdecken. */
export const withoutCoveredObstructionFallbacks = (
	selectedIds: string[],
	incidentTypes: IncidentType[]
): string[] => {
	const coveredIds = findCoveredObstructionFallbackIds(selectedIds, incidentTypes);
	return selectedIds.filter((id) => !coveredIds.includes(id));
};

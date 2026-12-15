import type { IncidentType } from '#lib/config/cities.ts';

/** Regelsätze eines Verstoßes nach Bußgeldkatalog in Euro, je nach Folge gestaffelt. */
export interface FineSchedule {
	base: number;
	/** Regelsatz „mit Behinderung“; fehlt, wenn der Katalog keine eigene Stufe kennt. */
	obstruction?: number;
	/** Regelsatz „mit Gefährdung“; fehlt, wenn der Katalog keine eigene Stufe kennt. */
	endangerment?: number;
}

/** Regelsätze einer Verstoßart, getrennt nach Halten und Parken. */
export interface IncidentFines {
	/** Fehlt, wenn schon das Halten erlaubt ist (reiner Parkverstoß). */
	stopping?: FineSchedule;
	parking: FineSchedule;
}

/** Geschätzte Spanne eines Bußgelds in Euro. */
export interface FineRange {
	min: number;
	max: number;
}

/** Was in die Schätzung für ein Fahrzeug einfließt. */
export interface FineEstimateInput {
	incidentTypes: Pick<IncidentType, 'fines'>[];
	isStopping: boolean;
	hasObstruction: boolean;
	hasEndangerment: boolean;
}

const pickSchedule = (fines: IncidentFines, isStopping: boolean): FineSchedule =>
	(isStopping && fines.stopping) || fines.parking;

/** Höchster Regelsatz, den die gewählten Folgen bei diesem Verstoß erreichen können. */
const escalatedAmount = (
	schedule: FineSchedule,
	{ hasObstruction, hasEndangerment }: Pick<FineEstimateInput, 'hasObstruction' | 'hasEndangerment'>
): number => {
	if (hasEndangerment) return schedule.endangerment ?? schedule.obstruction ?? schedule.base;
	if (hasObstruction) return schedule.obstruction ?? schedule.base;
	return schedule.base;
};

/**
 * Schätzt das Bußgeld für ein Fahrzeug. Mehrere Verstöße zur selben Zeit gelten als Tateinheit
 * (§ 19 OWiG): Es zählt der höchste Einzelbetrag, nicht die Summe. `min` ist der Grundbetrag,
 * `max` der Satz der gewählten Folge, weil offen ist, ob die Behörde Behinderung oder Gefährdung
 * anerkennt. Ohne Verstoß gibt es keine Schätzung.
 */
export const estimateFine = (input: FineEstimateInput): FineRange | null => {
	if (input.incidentTypes.length === 0) return null;
	const schedules = input.incidentTypes.map((type) => pickSchedule(type.fines, input.isStopping));
	return {
		min: Math.max(...schedules.map((schedule) => schedule.base)),
		max: Math.max(...schedules.map((schedule) => escalatedAmount(schedule, input)))
	};
};

/** Spanne, die eine Verstoßart über Halten, Parken und alle Folgen hinweg abdeckt. */
export const incidentFineRange = (fines: IncidentFines): FineRange => {
	const amounts = [fines.stopping, fines.parking]
		.filter((schedule): schedule is FineSchedule => schedule !== undefined)
		.flatMap((schedule) => [schedule.base, schedule.obstruction, schedule.endangerment])
		.filter((amount): amount is number => amount !== undefined);
	return { min: Math.min(...amounts), max: Math.max(...amounts) };
};

/** Spanne der Aufschläge, die eine Folge (Behinderung oder Gefährdung) über alle Verstoßarten bewirkt. */
export const surchargeRange = (
	incidentTypes: Pick<IncidentType, 'fines'>[],
	effect: 'obstruction' | 'endangerment'
): FineRange | null => {
	const surcharges = incidentTypes
		.flatMap((type) => [type.fines.stopping, type.fines.parking])
		.filter((schedule): schedule is FineSchedule => schedule !== undefined)
		.map((schedule) => {
			const escalated = schedule[effect];
			return escalated === undefined ? undefined : escalated - schedule.base;
		})
		.filter((surcharge): surcharge is number => surcharge !== undefined && surcharge > 0);
	if (surcharges.length === 0) return null;
	return { min: Math.min(...surcharges), max: Math.max(...surcharges) };
};

/** Summiert die Schätzungen mehrerer Meldungen; Einträge ohne Schätzung zählen nicht mit. */
export const sumFineRanges = (ranges: (FineRange | null | undefined)[]): FineRange => ({
	min: ranges.reduce((sum, range) => sum + (range?.min ?? 0), 0),
	max: ranges.reduce((sum, range) => sum + (range?.max ?? 0), 0)
});

const euroNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

/** Formatiert eine Spanne als „ca. 25 €“ bzw. „ca. 25–40 €“. */
export const formatFineRange = ({ min, max }: FineRange): string =>
	min === max
		? `ca. ${euroNumber.format(min)} €`
		: `ca. ${euroNumber.format(min)}–${euroNumber.format(max)} €`;

/** Formatiert die Spanne eines Aufschlags als „ca. +5–45 €“. */
export const formatFineSurcharge = ({ min, max }: FineRange): string =>
	min === max
		? `ca. +${euroNumber.format(min)} €`
		: `ca. +${euroNumber.format(min)}–${euroNumber.format(max)} €`;

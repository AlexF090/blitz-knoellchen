import type { IncidentType } from '#lib/config/cities.ts';

/** Tatbestandsnummern (TBNR) der Stufen eines Regelsatzes, sechsstellig nach Bußgeldkatalog. */
export interface CatalogNumbers {
	base: string;
	obstruction?: string;
	endangerment?: string;
}

/** Regelsätze eines Verstoßes nach Bußgeldkatalog in Euro, je nach Folge gestaffelt. */
export interface FineSchedule {
	base: number;
	/** Regelsatz „mit Behinderung“; fehlt, wenn der Katalog keine eigene Stufe kennt. */
	obstruction?: number;
	/** Regelsatz „mit Gefährdung“; fehlt, wenn der Katalog keine eigene Stufe kennt. */
	endangerment?: number;
	/** TBNR je Stufe; jede Stufe mit Betrag hat eine eigene Nummer. */
	catalogNumbers: CatalogNumbers;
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

/** Die Umstände eines Fahrzeugs, nach denen sich Regelsatz und TBNR richten. */
export interface FineCircumstances {
	isStopping: boolean;
	hasObstruction: boolean;
	hasEndangerment: boolean;
}

/** Was in die Schätzung für ein Fahrzeug einfließt. */
export interface FineEstimateInput extends FineCircumstances {
	incidentTypes: Pick<IncidentType, 'fines'>[];
}

/** Stufe eines Regelsatzes. */
export type FineTier = 'base' | 'obstruction' | 'endangerment';

const pickSchedule = (fines: IncidentFines, isStopping: boolean): FineSchedule =>
	(isStopping && fines.stopping) || fines.parking;

/**
 * Höchste Stufe, die die gewählten Folgen bei diesem Verstoß erreichen. Kennt der Katalog keine
 * eigene Gefährdungs- oder Behinderungsstufe, gilt die nächstniedrigere.
 */
export const pickFineTier = (
	schedule: FineSchedule,
	{ hasObstruction, hasEndangerment }: Pick<FineCircumstances, 'hasObstruction' | 'hasEndangerment'>
): FineTier => {
	if (hasEndangerment && schedule.endangerment !== undefined) return 'endangerment';
	if ((hasEndangerment || hasObstruction) && schedule.obstruction !== undefined) {
		return 'obstruction';
	}
	return 'base';
};

const escalatedAmount = (
	schedule: FineSchedule,
	circumstances: Pick<FineCircumstances, 'hasObstruction' | 'hasEndangerment'>
): number => schedule[pickFineTier(schedule, circumstances)] ?? schedule.base;

/**
 * TBNR einer Verstoßart unter den Umständen des Fahrzeugs. Nutzt dieselbe Stufenwahl wie die
 * Schätzung, damit Betrag und Nummer nie verschiedene Stufen zeigen.
 */
export const findCatalogNumber = (
	fines: IncidentFines,
	circumstances: FineCircumstances
): string => {
	const schedule = pickSchedule(fines, circumstances.isStopping);
	const tier = pickFineTier(schedule, circumstances);
	return schedule.catalogNumbers[tier] ?? schedule.catalogNumbers.base;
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

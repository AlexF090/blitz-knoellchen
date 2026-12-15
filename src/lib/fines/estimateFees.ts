import { PROCEEDING_COSTS } from './fineCatalog.ts';
import type { FineRange } from './estimateFine.ts';

/** Spanne eines Betrags in Cent. */
export interface CentRange {
	min: number;
	max: number;
}

/** Bußgeld, Gebühr, Auslagen und Gesamtbetrag eines oder mehrerer Bescheide, jeweils in Cent. */
export interface FineEstimateWithFees {
	fine: CentRange;
	fee: CentRange;
	expenses: CentRange;
	total: CentRange;
	/** Anzahl der Anzeigen, über die summiert wurde; fehlt bei der Schätzung einer einzelnen Anzeige. */
	reportCount?: number;
}

interface ProceedingCosts {
	feeCents: number;
	expensesCents: number;
}

/**
 * Gebühr und Auslagen für eine Geldbuße. Bis 55 € (Verwarnungsgeld) gibt es keinen Bescheid und
 * damit keine Kosten. Darüber gilt max(25 €, 5 %), gedeckelt bei 7.500 €, kaufmännisch auf ganze
 * Cent gerundet, plus die Zustellpauschale.
 */
export const calculateProceedingCosts = (fineCents: number): ProceedingCosts => {
	if (fineCents <= PROCEEDING_COSTS.warningFineLimitCents) return { feeCents: 0, expensesCents: 0 };
	// Ganzzahlig gerundet (halbe Cent nach oben), weil Fließkomma bei x,5 Cent unsicher rundet.
	const percentageFeeCents = Math.floor((fineCents * PROCEEDING_COSTS.feePercent + 50) / 100);
	const feeCents = Math.min(
		PROCEEDING_COSTS.maximumFeeCents,
		Math.max(PROCEEDING_COSTS.minimumFeeCents, percentageFeeCents)
	);
	return { feeCents, expensesCents: PROCEEDING_COSTS.deliveryExpensesCents };
};

const toCentRange = ({ min, max }: FineRange): CentRange => ({
	min: Math.round(min * 100),
	max: Math.round(max * 100)
});

/**
 * Ergänzt eine Bußgeld-Spanne um Gebühr, Auslagen und Gesamtbetrag. Die Kosten wachsen mit dem
 * Bußgeld, darum gehören zur unteren Grenze die niedrigsten und zur oberen die höchsten Kosten
 * (die untere Grenze kann gebührenfrei sein, die obere nicht).
 */
export const estimateFees = (range: FineRange | null): FineEstimateWithFees | null => {
	if (!range) return null;
	const fine = toCentRange(range);
	const minimumCosts = calculateProceedingCosts(fine.min);
	const maximumCosts = calculateProceedingCosts(fine.max);
	return {
		fine,
		fee: { min: minimumCosts.feeCents, max: maximumCosts.feeCents },
		expenses: { min: minimumCosts.expensesCents, max: maximumCosts.expensesCents },
		total: {
			min: fine.min + minimumCosts.feeCents + minimumCosts.expensesCents,
			max: fine.max + maximumCosts.feeCents + maximumCosts.expensesCents
		}
	};
};

const sumCentRanges = (ranges: CentRange[]): CentRange => ({
	min: ranges.reduce((sum, range) => sum + range.min, 0),
	max: ranges.reduce((sum, range) => sum + range.max, 0)
});

/**
 * Summiert mehrere Schätzungen. Jede Anzeige ist ein eigenes Verfahren mit eigenem Bescheid, die
 * Gebühren addieren sich also je Bescheid. Einträge ohne Schätzung zählen nicht mit.
 */
export const sumFineEstimatesWithFees = (
	estimates: (FineEstimateWithFees | null | undefined)[]
): FineEstimateWithFees => {
	const present = estimates.filter((estimate): estimate is FineEstimateWithFees => !!estimate);
	return {
		fine: sumCentRanges(present.map((estimate) => estimate.fine)),
		fee: sumCentRanges(present.map((estimate) => estimate.fee)),
		expenses: sumCentRanges(present.map((estimate) => estimate.expenses)),
		total: sumCentRanges(present.map((estimate) => estimate.total)),
		reportCount: present.length
	};
};

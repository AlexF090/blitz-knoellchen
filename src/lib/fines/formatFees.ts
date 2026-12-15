import { PROCEEDING_COSTS } from './fineCatalog.ts';
import type { CentRange, FineEstimateWithFees } from './estimateFees.ts';

const wholeEuro = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const euroWithCents = new Intl.NumberFormat('de-DE', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});

/** Formatiert Cent ohne Währung: „25“ bei vollen Euro, sonst „28,50“. */
const formatCentAmount = (cents: number): string =>
	cents % 100 === 0 ? wholeEuro.format(cents / 100) : euroWithCents.format(cents / 100);

/** Formatiert eine Cent-Spanne als „28,50 €“ bzw. „0–28,50 €“. */
export const formatCentRange = ({ min, max }: CentRange): string =>
	min === max
		? `${formatCentAmount(min)} €`
		: `${formatCentAmount(min)}–${formatCentAmount(max)} €`;

/** Wie `formatCentRange`, mit vorangestelltem „ca. “. */
export const formatApproximateCentRange = (range: CentRange): string =>
	`ca. ${formatCentRange(range)}`;

/** Textzeilen der Aufstellung aus Bußgeld, Gebühren und Gesamtbetrag. */
export interface FineBreakdownText {
	fine: string;
	fees: string;
	/** Erklärung bei gemischter Spanne, in der die untere Grenze gebührenfrei ist. */
	feesNote?: string;
	total: string;
}

const WARNING_FINE_LIMIT = formatCentAmount(PROCEEDING_COSTS.warningFineLimitCents);

/** Rechnung „Gebühr + Auslagen = Summe“ oder „Summe“ bei gemischter Spanne. */
const formatFees = (
	estimate: FineEstimateWithFees
): Pick<FineBreakdownText, 'fees' | 'feesNote'> => {
	const { fee, expenses } = estimate;
	const costs: CentRange = {
		min: fee.min + expenses.min,
		max: fee.max + expenses.max
	};
	if (costs.max === 0) return { fees: `keine (Verwarnungsgeld bis ${WARNING_FINE_LIMIT} €)` };
	if (costs.min === 0) {
		const maximumFee = formatCentRange({ min: fee.max, max: fee.max });
		const maximumExpenses = formatCentRange({ min: expenses.max, max: expenses.max });
		// Bei mehreren Anzeigen sind fee.max und expenses.max Summen über alle Bescheide.
		const isSum = (estimate.reportCount ?? 1) > 1;
		return {
			fees: formatCentRange(costs),
			feesNote: isSum
				? `Gebührenfrei bis ${WARNING_FINE_LIMIT} € Bußgeld je Anzeige; liegen alle Anzeigen darüber, insgesamt bis zu ${maximumFee} + ${maximumExpenses}.`
				: `Gebührenfrei bis ${WARNING_FINE_LIMIT} € Bußgeld je Anzeige, darüber bis zu ${maximumFee} + ${maximumExpenses}.`
		};
	}
	return {
		fees: `${formatCentRange(fee)} + ${formatCentRange(expenses)} = ${formatCentRange(costs)}`
	};
};

/** Bereitet die Aufstellung eines Bescheids oder einer Summe als Text auf. */
export const formatFineBreakdown = (estimate: FineEstimateWithFees): FineBreakdownText => ({
	fine: formatApproximateCentRange(estimate.fine),
	...formatFees(estimate),
	total: formatApproximateCentRange(estimate.total)
});

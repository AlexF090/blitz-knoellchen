import { describe, expect, it } from 'vitest';
import { estimateFees, sumFineEstimatesWithFees } from './estimateFees.ts';
import { formatApproximateCentRange, formatCentRange, formatFineBreakdown } from './formatFees.ts';

describe('formatCentRange', () => {
	it('zeigt volle Euro ohne und krumme Beträge mit Cent', () => {
		expect(formatCentRange({ min: 2_500, max: 2_500 })).toBe('25 €');
		expect(formatCentRange({ min: 2_850, max: 2_850 })).toBe('28,50 €');
	});

	it('zeigt Spannen mit Bindestrich und tausender Punkt', () => {
		expect(formatCentRange({ min: 0, max: 2_850 })).toBe('0–28,50 €');
		expect(formatCentRange({ min: 100_000, max: 100_050 })).toBe('1.000–1.000,50 €');
	});

	it('stellt „ca.“ voran', () => {
		expect(formatApproximateCentRange({ min: 5_000, max: 9_850 })).toBe('ca. 50–98,50 €');
	});
});

describe('formatFineBreakdown', () => {
	it('benennt Verwarnungsgeld als gebührenfrei', () => {
		const text = formatFineBreakdown(estimateFees({ min: 25, max: 55 })!);
		expect(text).toEqual({
			fine: 'ca. 25–55 €',
			fees: 'keine (Verwarnungsgeld bis 55 €)',
			total: 'ca. 25–55 €'
		});
	});

	it('zeigt die Rechnung bei Bescheid', () => {
		const text = formatFineBreakdown(estimateFees({ min: 70, max: 70 })!);
		expect(text).toEqual({
			fine: 'ca. 70 €',
			fees: '25 € + 3,50 € = 28,50 €',
			total: 'ca. 98,50 €'
		});
	});

	it('erklärt die gemischte Spanne', () => {
		const text = formatFineBreakdown(estimateFees({ min: 50, max: 70 })!);
		expect(text.fine).toBe('ca. 50–70 €');
		expect(text.fees).toBe('0–28,50 €');
		expect(text.feesNote).toBe(
			'Gebührenfrei bis 55 € Bußgeld je Anzeige, darüber bis zu 25 € + 3,50 €.'
		);
		expect(text.total).toBe('ca. 50–98,50 €');
	});

	it('nennt bei der Summe mehrerer Anzeigen die Gesamtsumme statt „je Anzeige“', () => {
		const text = formatFineBreakdown(
			sumFineEstimatesWithFees([
				estimateFees({ min: 50, max: 70 }),
				estimateFees({ min: 50, max: 70 })
			])
		);
		expect(text.fees).toBe('0–57 €');
		expect(text.feesNote).toBe(
			'Gebührenfrei bis 55 € Bußgeld je Anzeige; liegen alle Anzeigen darüber, insgesamt bis zu 50 € + 7 €.'
		);
	});
});

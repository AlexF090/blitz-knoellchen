import { describe, expect, it } from 'vitest';
import {
	calculateProceedingCosts,
	estimateFees,
	sumFineEstimatesWithFees
} from './estimateFees.ts';

describe('calculateProceedingCosts', () => {
	it.each([0, 1_000, 5_000, 5_500])(
		'ist bei %i Cent Bußgeld gebührenfrei (Verwarnungsgeld)',
		(cents) => {
			expect(calculateProceedingCosts(cents)).toEqual({ feeCents: 0, expensesCents: 0 });
		}
	);

	it.each([5_600, 6_000, 11_000])(
		'nimmt ab 56 € die Mindestgebühr plus Zustellung (%i Cent)',
		(cents) => {
			expect(calculateProceedingCosts(cents)).toEqual({ feeCents: 2_500, expensesCents: 350 });
		}
	);

	it('nimmt bei 500 € noch die Mindestgebühr, weil 5 % genau 25 € sind', () => {
		expect(calculateProceedingCosts(50_000).feeCents).toBe(2_500);
	});

	it('nimmt ab 600 € die 5 %', () => {
		expect(calculateProceedingCosts(60_000).feeCents).toBe(3_000);
	});

	it('rundet halbe Cent kaufmännisch nach oben', () => {
		// 5 % von 500,10 € sind 25,005 €.
		expect(calculateProceedingCosts(50_010).feeCents).toBe(2_501);
		// 5 % von 500,09 € sind 25,0045 €.
		expect(calculateProceedingCosts(50_009).feeCents).toBe(2_500);
	});

	it('deckelt die Gebühr bei 7.500 €', () => {
		expect(calculateProceedingCosts(20_000_000).feeCents).toBe(750_000);
	});
});

describe('estimateFees', () => {
	it('liefert ohne Schätzung nichts', () => {
		expect(estimateFees(null)).toBeNull();
	});

	it('rechnet ein reines Verwarnungsgeld ohne Kosten', () => {
		expect(estimateFees({ min: 25, max: 55 })).toEqual({
			fine: { min: 2_500, max: 5_500 },
			fee: { min: 0, max: 0 },
			expenses: { min: 0, max: 0 },
			total: { min: 2_500, max: 5_500 }
		});
	});

	it('rechnet 56 € mit Gebühr und Auslagen', () => {
		expect(estimateFees({ min: 56, max: 56 })?.total).toEqual({ min: 8_450, max: 8_450 });
	});

	it('rechnet 70 € zu 98,50 €', () => {
		expect(estimateFees({ min: 70, max: 70 })).toEqual({
			fine: { min: 7_000, max: 7_000 },
			fee: { min: 2_500, max: 2_500 },
			expenses: { min: 350, max: 350 },
			total: { min: 9_850, max: 9_850 }
		});
	});

	it('lässt bei gemischter Spanne die untere Grenze gebührenfrei', () => {
		const estimate = estimateFees({ min: 50, max: 70 });
		expect(estimate?.fee).toEqual({ min: 0, max: 2_500 });
		expect(estimate?.expenses).toEqual({ min: 0, max: 350 });
		expect(estimate?.total).toEqual({ min: 5_000, max: 9_850 });
	});

	it('nimmt ab 600 € die 5 % als Gebühr', () => {
		expect(estimateFees({ min: 600, max: 600 })?.total).toEqual({ min: 63_350, max: 63_350 });
	});
});

describe('sumFineEstimatesWithFees', () => {
	it('addiert Bußgeld, Gebühren und Gesamtbetrag je Bescheid', () => {
		const sum = sumFineEstimatesWithFees([
			estimateFees({ min: 70, max: 70 }),
			estimateFees({ min: 25, max: 25 }),
			null,
			undefined
		]);
		expect(sum).toEqual({
			fine: { min: 9_500, max: 9_500 },
			fee: { min: 2_500, max: 2_500 },
			expenses: { min: 350, max: 350 },
			total: { min: 12_350, max: 12_350 },
			reportCount: 2
		});
	});

	it('liefert ohne Einträge eine leere Summe', () => {
		expect(sumFineEstimatesWithFees([]).total).toEqual({ min: 0, max: 0 });
	});
});

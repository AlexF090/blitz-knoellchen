import { describe, expect, it } from 'vitest';
import { describeCitySelect, describeCitySwitchForPostcode } from './citySelection';

describe('describeCitySwitchForPostcode', () => {
	it('meldet den Wechsel, wenn die PLZ in einer anderen Stadt als die manuelle Wahl liegt', () => {
		expect(describeCitySwitchForPostcode({ locationPostcode: '53721', cityId: 'bonn' })).toBe(
			'Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.'
		);
	});

	it('ignoriert Leerzeichen um die PLZ', () => {
		expect(describeCitySwitchForPostcode({ locationPostcode: ' 50667 ', cityId: 'bonn' })).toBe(
			'Bußgeldstelle wegen der PLZ auf Köln gewechselt.'
		);
	});

	it('ändert nichts, wenn die PLZ zur manuell gewählten Stadt gehört', () => {
		expect(describeCitySwitchForPostcode({ locationPostcode: '53111', cityId: 'bonn' })).toBeNull();
	});

	it('ändert nichts ohne manuelle Wahl', () => {
		expect(describeCitySwitchForPostcode({ locationPostcode: '53721' })).toBeNull();
	});

	it.each(['', '537', '53', '99999', 'abcde'])(
		'ändert nichts bei unvollständiger oder unbekannter PLZ „%s“',
		(locationPostcode) => {
			expect(describeCitySwitchForPostcode({ locationPostcode, cityId: 'bonn' })).toBeNull();
		}
	);

	it('wechselt bei einer unbekannten manuellen Wahl zur Stadt der PLZ', () => {
		expect(describeCitySwitchForPostcode({ locationPostcode: '53111', cityId: 'berlin' })).toBe(
			'Bußgeldstelle wegen der PLZ auf Bonn gewechselt.'
		);
	});
});

describe('describeCitySelect', () => {
	it('liefert undefined ohne sichtbare Meldung', () => {
		expect(
			describeCitySelect('v1', { hasError: false, hasMismatchHint: false, hasSwitchNotice: false })
		).toBeUndefined();
	});

	it('verweist auf alle sichtbaren Meldungen in fester Reihenfolge', () => {
		expect(
			describeCitySelect('v1', { hasError: true, hasMismatchHint: true, hasSwitchNotice: true })
		).toBe('cityId-v1-error cityId-v1-hint cityId-v1-switched');
		expect(
			describeCitySelect('v1', { hasError: false, hasMismatchHint: false, hasSwitchNotice: true })
		).toBe('cityId-v1-switched');
	});
});

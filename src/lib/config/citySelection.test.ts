import { describe, expect, it } from 'vitest';
import {
	applyPostcodeChange,
	citySelectMessageIds,
	describeCityOverrideMismatch,
	describeCitySelect,
	describeCitySwitchForPostcode
} from './citySelection';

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

describe('applyPostcodeChange', () => {
	const notice = 'Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.';

	it('ändert nichts, solange die PLZ gleich bleibt, und behält den Hinweis', () => {
		expect(
			applyPostcodeChange({ locationPostcode: '53721', cityId: 'siegburg' }, '53721', notice)
		).toEqual({ postcode: '53721', cityId: 'siegburg', notice });
	});

	it('verwirft die Wahl und meldet den Wechsel, wenn die neue PLZ zu einer anderen Stadt gehört', () => {
		expect(
			applyPostcodeChange({ locationPostcode: '53721', cityId: 'koeln' }, '53111', null)
		).toEqual({ postcode: '53721', cityId: undefined, notice });
	});

	it('behält die Wahl bei passender oder unvollständiger PLZ und nimmt einen alten Hinweis zurück', () => {
		expect(
			applyPostcodeChange({ locationPostcode: '53113', cityId: 'bonn' }, '53111', notice)
		).toEqual({ postcode: '53113', cityId: 'bonn', notice: null });
		expect(
			applyPostcodeChange({ locationPostcode: '537', cityId: 'bonn' }, '5372', notice)
		).toEqual({ postcode: '537', cityId: 'bonn', notice: null });
	});

	it('meldet nichts ohne manuelle Wahl', () => {
		expect(applyPostcodeChange({ locationPostcode: '53721' }, '53111', null)).toEqual({
			postcode: '53721',
			cityId: undefined,
			notice: null
		});
	});
});

describe('describeCityOverrideMismatch', () => {
	it('weist darauf hin, wenn die gewählte Stadt nicht zur PLZ passt', () => {
		expect(describeCityOverrideMismatch({ locationPostcode: ' 53111 ', cityId: 'siegburg' })).toBe(
			'Die PLZ 53111 gehört zu Bonn. Die Anzeige geht trotzdem an die Bußgeldstelle Siegburg.'
		);
	});

	it('schweigt ohne Auswahl, bei passender Auswahl und bei PLZ außerhalb aller Städte', () => {
		expect(describeCityOverrideMismatch({ locationPostcode: '53111' })).toBeNull();
		expect(describeCityOverrideMismatch({ locationPostcode: '53111', cityId: 'bonn' })).toBeNull();
		expect(describeCityOverrideMismatch({ locationPostcode: '50354', cityId: 'koeln' })).toBeNull();
	});

	it('schweigt bei unbekannter Auswahl, die meldet die Validierung', () => {
		expect(
			describeCityOverrideMismatch({ locationPostcode: '53111', cityId: 'berlin' })
		).toBeNull();
	});
});

describe('citySelectMessageIds', () => {
	it('leitet alle ids aus der id des Auswahlfelds ab', () => {
		expect(citySelectMessageIds('v1')).toEqual({
			select: 'cityId-v1',
			error: 'cityId-v1-error',
			hint: 'cityId-v1-hint',
			switched: 'cityId-v1-switched'
		});
	});
});

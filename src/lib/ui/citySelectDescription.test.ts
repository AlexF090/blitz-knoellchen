import { describe, expect, it } from 'vitest';
import { citySelectMessageIds, describeCitySelect } from './citySelectDescription';

const none = {
	hasError: false,
	hasMismatchHint: false,
	hasSwitchNotice: false,
	hasMissingRecipientNotice: false
};

describe('describeCitySelect', () => {
	it('liefert undefined ohne sichtbare Meldung', () => {
		expect(describeCitySelect('v1', none)).toBeUndefined();
	});

	it('verweist auf alle sichtbaren Meldungen in fester Reihenfolge', () => {
		expect(
			describeCitySelect('v1', {
				hasError: true,
				hasMismatchHint: true,
				hasSwitchNotice: true,
				hasMissingRecipientNotice: true
			})
		).toBe('cityId-v1-error cityId-v1-hint cityId-v1-switched cityId-v1-missing-recipient');
		expect(describeCitySelect('v1', { ...none, hasSwitchNotice: true })).toBe('cityId-v1-switched');
		expect(describeCitySelect('v1', { ...none, hasMissingRecipientNotice: true })).toBe(
			'cityId-v1-missing-recipient'
		);
	});
});

describe('citySelectMessageIds', () => {
	it('leitet alle ids aus der id des Auswahlfelds ab', () => {
		expect(citySelectMessageIds('v1')).toEqual({
			select: 'cityId-v1',
			error: 'cityId-v1-error',
			hint: 'cityId-v1-hint',
			switched: 'cityId-v1-switched',
			missingRecipient: 'cityId-v1-missing-recipient'
		});
	});
});

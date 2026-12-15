import { describe, expect, it } from 'vitest';
import type { UserProfile } from '#lib/history/db.ts';
import { isSameProfile } from './isSameProfile.ts';

const profile: UserProfile = {
	firstName: 'Max',
	lastName: 'Mustermann',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'max@example.com'
};

describe('isSameProfile', () => {
	it('behandelt eine fehlende Telefonnummer wie eine leere', () => {
		expect(isSameProfile(profile, { ...profile, phone: '' })).toBe(true);
	});

	it('erkennt jede abweichende Angabe', () => {
		expect(isSameProfile(profile, { ...profile, phone: '0221 1' })).toBe(false);
		expect(isSameProfile(profile, { ...profile, email: 'anders@example.com' })).toBe(false);
	});
});

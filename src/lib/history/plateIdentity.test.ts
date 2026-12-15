import { describe, expect, it } from 'vitest';
import { plateIdentityKey } from './plateIdentity.ts';

describe('plateIdentityKey', () => {
	it('ignoriert Schreibweise, Leerzeichen und die Deutschland-Kurzformen', () => {
		expect(plateIdentityKey('b ab 123', 'D')).toBe(plateIdentityKey('B-AB 123', ''));
		expect(plateIdentityKey('B AB 123', 'DE')).toBe(plateIdentityKey('B AB 123', 'D'));
	});

	it('unterscheidet Kennzeichen und Länder', () => {
		expect(plateIdentityKey('B AB 123', 'D')).not.toBe(plateIdentityKey('B AB 124', 'D'));
		expect(plateIdentityKey('B AB 123', 'D')).not.toBe(plateIdentityKey('B AB 123', 'A'));
	});

	it('ignoriert Leerzeichen und Bindestriche bei ausländischen Kennzeichen', () => {
		expect(plateIdentityKey('AB 123', 'NL')).toBe(plateIdentityKey('ab-123', 'nl'));
	});

	it('liefert für ein leeres Kennzeichen einen leeren Schlüssel', () => {
		expect(plateIdentityKey('  ', 'D')).toBe('');
	});
});

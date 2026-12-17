import { describe, expect, it } from 'vitest';
import { findRecipientEmail, type RecipientEmails } from './recipientEmails.ts';

const recipientEmails: RecipientEmails = {
	koeln: { demo: 'demo@example.org', live: 'koeln@example.org' },
	bonn: { demo: 'demo@example.org', live: 'bonn@example.org' }
};

describe('findRecipientEmail', () => {
	it('liefert den Empfänger der Stadt im jeweiligen Modus', () => {
		expect(findRecipientEmail(recipientEmails, 'bonn', 'live')).toBe('bonn@example.org');
		expect(findRecipientEmail(recipientEmails, 'bonn', 'demo')).toBe('demo@example.org');
	});

	it('liefert für unbekannte Städte und geerbte Schlüssel null', () => {
		expect(findRecipientEmail(recipientEmails, 'siegburg', 'live')).toBeNull();
		expect(findRecipientEmail(recipientEmails, 'toString', 'live')).toBeNull();
	});
});

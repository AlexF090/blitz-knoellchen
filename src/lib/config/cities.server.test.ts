import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({
	RECIPIENT_EMAIL_DEMO: 'demo@example.com',
	RECIPIENT_EMAIL_LIVE_KOELN: 'live-koeln@example.com',
	RECIPIENT_EMAIL_LIVE_BONN: 'live-bonn@example.com',
	RECIPIENT_EMAIL_LIVE_SIEGBURG: 'live-siegburg@example.com',
	RECIPIENT_EMAIL_LIVE_OLDENBURG: 'live-oldenburg@example.com',
	RECIPIENT_EMAIL_LIVE_STUTTGART: 'live-stuttgart@example.com'
}));

describe('getRecipientEmail', () => {
	it('liefert die Demo-Empfänger-E-Mail für eine bekannte Stadt', async () => {
		const { getRecipientEmail } = await import('./cities.server');
		expect(getRecipientEmail('koeln', 'demo')).toBe('demo@example.com');
	});

	it.each([
		['koeln', 'live-koeln@example.com'],
		['bonn', 'live-bonn@example.com'],
		['siegburg', 'live-siegburg@example.com'],
		['oldenburg', 'live-oldenburg@example.com'],
		['stuttgart', 'live-stuttgart@example.com']
	])('liefert im Live-Modus für %s die eigene Bußgeldstelle', async (cityId, email) => {
		const { getRecipientEmail } = await import('./cities.server');
		expect(getRecipientEmail(cityId, 'live')).toBe(email);
	});

	it('schickt im Demo-Modus jede Stadt an die Test-Adresse', async () => {
		const { getRecipientEmail } = await import('./cities.server');
		for (const cityId of ['koeln', 'bonn', 'siegburg', 'oldenburg', 'stuttgart']) {
			expect(getRecipientEmail(cityId, 'demo')).toBe('demo@example.com');
		}
	});

	it('liefert null bei geerbten Objekt-Schlüsseln statt sie als Stadt zu behandeln', async () => {
		const { getRecipientEmail } = await import('./cities.server');
		expect(getRecipientEmail('toString', 'live')).toBeNull();
	});

	it.each(['demo', 'live'] as const)(
		'liefert null bei einer unbekannten Stadt (%s)',
		async (mode) => {
			const { getRecipientEmail } = await import('./cities.server');
			expect(getRecipientEmail('unbekannt', mode)).toBeNull();
		}
	);
});

describe('getRecipientEmail mit leerer Variable', () => {
	it('liefert null für die Stadt mit leerem Wert und weiter die Adresse der anderen', async () => {
		vi.resetModules();
		vi.doMock('$app/env/private', () => ({
			RECIPIENT_EMAIL_DEMO: 'demo@example.com',
			RECIPIENT_EMAIL_LIVE_KOELN: 'live-koeln@example.com',
			RECIPIENT_EMAIL_LIVE_BONN: '',
			RECIPIENT_EMAIL_LIVE_SIEGBURG: 'live-siegburg@example.com',
			RECIPIENT_EMAIL_LIVE_OLDENBURG: 'live-oldenburg@example.com',
			RECIPIENT_EMAIL_LIVE_STUTTGART: 'live-stuttgart@example.com'
		}));
		const { getRecipientEmail } = await import('./cities.server');
		expect(getRecipientEmail('bonn', 'live')).toBeNull();
		expect(getRecipientEmail('koeln', 'live')).toBe('live-koeln@example.com');
		expect(getRecipientEmail('bonn', 'demo')).toBe('demo@example.com');
	});
});

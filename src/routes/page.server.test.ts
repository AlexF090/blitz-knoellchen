import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ EMAIL_FROM: 'absender@example.com' }));

const getRecipientEmailMock = vi.fn(
	(cityId: string, mode: string) => `${mode}@${cityId}.example.com`
);
vi.mock('#lib/config/cities.server.ts', () => ({
	getRecipientEmail: (cityId: string, mode: string) => getRecipientEmailMock(cityId, mode)
}));

describe('+page.server.ts load', () => {
	it('liefert die Empfänger jeder Stadt je Modus und den Absender', async () => {
		const { load } = await import('./+page.server');
		const result = load({} as never);

		expect(result).toEqual({
			recipientEmails: {
				koeln: { demo: 'demo@koeln.example.com', live: 'live@koeln.example.com' },
				bonn: { demo: 'demo@bonn.example.com', live: 'live@bonn.example.com' },
				siegburg: { demo: 'demo@siegburg.example.com', live: 'live@siegburg.example.com' }
			},
			senderEmail: 'absender@example.com'
		});
	});
});

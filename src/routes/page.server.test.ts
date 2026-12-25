import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ EMAIL_FROM: 'absender@example.com' }));

const getRecipientEmailMock = vi.fn((cityId: string, mode: string): string | null => {
	return `${mode}@${cityId}.example.com`;
});
vi.mock('#lib/config/cities.server.ts', () => ({
	getRecipientEmail: (cityId: string, mode: string) => getRecipientEmailMock(cityId, mode)
}));

describe('+page.server.ts load', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('liefert die Empfänger jeder Stadt je Modus und den Absender', async () => {
		const { load } = await import('./+page.server');
		const result = load();

		expect(result).toEqual({
			recipientEmails: {
				koeln: { demo: 'demo@koeln.example.com', live: 'live@koeln.example.com' },
				bonn: { demo: 'demo@bonn.example.com', live: 'live@bonn.example.com' },
				siegburg: { demo: 'demo@siegburg.example.com', live: 'live@siegburg.example.com' },
				oldenburg: { demo: 'demo@oldenburg.example.com', live: 'live@oldenburg.example.com' },
				stuttgart: { demo: 'demo@stuttgart.example.com', live: 'live@stuttgart.example.com' }
			},
			senderEmail: 'absender@example.com'
		});
	});

	it('sperrt nur die Stadt mit fehlendem Empfänger und loggt Stadt und Modus', async () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		getRecipientEmailMock.mockImplementation((cityId, mode) =>
			cityId === 'bonn' && mode === 'live' ? null : `${mode}@${cityId}.example.com`
		);
		const { load } = await import('./+page.server');
		const result = load();

		expect(result.recipientEmails).toEqual({
			koeln: { demo: 'demo@koeln.example.com', live: 'live@koeln.example.com' },
			bonn: { demo: 'demo@bonn.example.com', live: null },
			siegburg: { demo: 'demo@siegburg.example.com', live: 'live@siegburg.example.com' },
			oldenburg: { demo: 'demo@oldenburg.example.com', live: 'live@oldenburg.example.com' },
			stuttgart: { demo: 'demo@stuttgart.example.com', live: 'live@stuttgart.example.com' }
		});
		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('nicht konfiguriert'), {
			cityId: 'bonn',
			mode: 'live'
		});
	});
});

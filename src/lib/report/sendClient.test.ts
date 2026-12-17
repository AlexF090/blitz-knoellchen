import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendVehicleReport } from './sendClient.ts';

const stubFetch = (response: Partial<Response> | Error) =>
	vi.stubGlobal(
		'fetch',
		response instanceof Error
			? vi.fn().mockRejectedValue(response)
			: vi.fn().mockResolvedValue(response)
	);

describe('sendVehicleReport', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('meldet Erfolg, wenn die Antwort ok ist', async () => {
		stubFetch({ ok: true });
		expect(await sendVehicleReport(new FormData())).toEqual({ ok: true });
	});

	it('meldet Misserfolg ohne Grund bei einem anderen Fehlerstatus', async () => {
		stubFetch({ ok: false, status: 502, json: async () => ({ error: 'Versand fehlgeschlagen.' }) });
		expect(await sendVehicleReport(new FormData())).toEqual({ ok: false });
	});

	it('übernimmt den Grund aus der 503-Antwort', async () => {
		stubFetch({
			ok: false,
			status: 503,
			json: async () => ({ error: 'Für die Bußgeldstelle Bonn ist kein Empfänger hinterlegt.' })
		});
		expect(await sendVehicleReport(new FormData())).toEqual({
			ok: false,
			blockedReason: 'Für die Bußgeldstelle Bonn ist kein Empfänger hinterlegt.'
		});
	});

	it('meldet bei einer 503-Antwort ohne verwertbaren Grund keinen Grund', async () => {
		for (const body of [{ error: 7 }, { error: '' }, { message: 'x' }, null, 'text']) {
			stubFetch({ ok: false, status: 503, json: async () => body });
			expect(await sendVehicleReport(new FormData())).toEqual({
				ok: false,
				blockedReason: undefined
			});
		}
	});

	it('meldet bei einer 503-Antwort mit unlesbarem Body keinen Grund', async () => {
		stubFetch({
			ok: false,
			status: 503,
			json: async () => {
				throw new SyntaxError('kein JSON');
			}
		});
		expect(await sendVehicleReport(new FormData())).toEqual({
			ok: false,
			blockedReason: undefined
		});
	});

	it('wirft bei einem Netzwerkfehler nicht, sondern meldet Misserfolg', async () => {
		stubFetch(new Error('offline'));
		expect(await sendVehicleReport(new FormData())).toEqual({ ok: false });
	});
});

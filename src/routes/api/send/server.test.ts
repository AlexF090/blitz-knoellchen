import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from './$types';
// Statisch importiert: Der erste Import kostet unter Coverage-Instrumentierung und Last Sekunden
// und würde als dynamischer Import im ersten Testfall gegen dessen Timeout laufen.
import { POST } from './+server';

vi.mock('$app/env/private', () => ({
	BREVO_API_KEY: 'test-brevo-key',
	BREVO_API_URL: undefined,
	EMAIL_FROM: 'absender@example.com'
}));

const tryConsumeMock = vi.fn(async (key: string) => {
	void key;
	return true;
});
vi.mock('#lib/server/rateLimiters.ts', () => ({
	getSendRateLimiter: () => ({ tryConsume: (key: string) => tryConsumeMock(key) })
}));

const getRecipientEmailMock = vi.fn((cityId: string, mode: string): string | null => {
	void cityId;
	void mode;
	return 'empfaenger@example.com';
});
vi.mock('#lib/config/cities.server.ts', () => ({
	getRecipientEmail: (cityId: string, mode: string) => getRecipientEmailMock(cityId, mode)
}));

const VALID_FIELDS: Record<string, string> = {
	firstName: 'Max',
	lastName: 'Mustermann',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'max@example.com',
	date: '2020-01-05',
	time: '12:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationPostcode: '50667',
	locationCity: 'Köln',
	vehicleIndex: '1',
	vehicleTotal: '1',
	licensePlate: 'K-AB 1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'BMW',
	color: 'Rot',
	mode: 'demo'
};

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

const buildFormData = (
	overrides: Record<string, string | null> = {},
	withPhoto = true
): FormData => {
	const formData = new FormData();
	for (const [key, value] of Object.entries({ ...VALID_FIELDS, ...overrides })) {
		if (value === null) continue;
		formData.set(key, value);
	}
	formData.append('incidentTypeIds', 'gehweg');
	if (withPhoto) {
		formData.append('photos', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'foto.jpg');
	}
	return formData;
};

// Der Handler liest nur `request.formData()` und `getClientAddress()`. Ein vollständiges
// `RequestEvent` (Plattform, Cookies, Locals ...) nachzubauen brächte keinen Testwert; deshalb ist
// dies der einzige Ort mit einer Typzusicherung.
const buildEvent = (formData: FormData, clientAddress = '10.0.0.1'): RequestEvent => {
	const narrowEvent = {
		request: new Request('http://localhost/api/send', { method: 'POST', body: formData }),
		getClientAddress: () => clientAddress
	};
	return narrowEvent as unknown as RequestEvent;
};

/** Liest den JSON-Body des ersten Brevo-Aufrufs; wirft, wenn er kein String ist. */
const readSentPayload = (fetchMock: {
	mock: { calls: ReadonlyArray<readonly [string, RequestInit]> };
}) => {
	const body = fetchMock.mock.calls[0][1].body;
	if (typeof body !== 'string') {
		throw new Error('Der Brevo-Aufruf hat keinen String-Body gesendet.');
	}
	return JSON.parse(body);
};

describe('POST /api/send', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('liefert 400 mit Fehlern bei ungültigen Formulardaten', async () => {
		const response = await POST(buildEvent(buildFormData({ firstName: '' })));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error).toBe('Formulardaten sind ungültig.');
		expect(body.errors.firstName).toBeDefined();
	});

	it('liefert 400 bei unbekannter Verstoßart', async () => {
		const formData = buildFormData();
		formData.delete('incidentTypeIds');
		formData.append('incidentTypeIds', 'unbekannte-art');

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0].incidentTypeIds).toBe('Unbekannte Verstoßart.');
	});

	it.each(['kreuzung', 'fussgaengerueberweg', 'radweg'])(
		'lehnt die veraltete Verstoßart %s ab und sendet nicht',
		async (legacyId) => {
			const fetchMock = vi.fn();
			vi.stubGlobal('fetch', fetchMock);
			const formData = buildFormData();
			formData.delete('incidentTypeIds');
			formData.append('incidentTypeIds', legacyId);

			const response = await POST(buildEvent(formData));

			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.errors.vehicles[0].incidentTypeIds).toBe('Unbekannte Verstoßart.');
			expect(fetchMock).not.toHaveBeenCalled();
		}
	);

	it.each([
		['impairmentIds', 'unbekannte-behinderung'],
		['endangeredPersonIds', 'unbekannte-person']
	])('liefert 400 und sendet nicht bei unbekannter id in %s', async (field, id) => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const formData = buildFormData();
		formData.append(field, id);

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0][field]).toBeDefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('liefert 400 und sendet nicht bei reinem Parkverstoß als Halteverstoß', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const formData = buildFormData({ timeMode: 'halteverstoss' });
		formData.append('incidentTypeIds', 'parkverbot');

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0].timeMode).toBeDefined();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each(['notes', 'endangeredPersonsNote'])(
		'liefert 400 und sendet nicht bei zu langem Freitext in %s',
		async (field) => {
			const fetchMock = vi.fn();
			vi.stubGlobal('fetch', fetchMock);

			const formData = buildFormData({ [field]: 'a'.repeat(2001) });
			// Die Beschreibung gefährdeter Personen zählt nur mit gewählter Personengruppe.
			formData.append('endangeredPersonIds', 'fussgaenger');
			const response = await POST(buildEvent(formData));

			expect(response.status).toBe(400);
			const body = await response.json();
			expect(body.errors.vehicles[0][field]).toBeDefined();
			expect(fetchMock).not.toHaveBeenCalled();
		}
	);

	it('liefert 400, wenn Personengruppen ohne Beschreibung kommen', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const formData = buildFormData();
		formData.append('endangeredPersonIds', 'fussgaenger');

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0].endangeredPersonsNote).toBe(
			'Bitte beschreibe kurz, wer gefährdet wurde.'
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('übernimmt eine Beschreibung ohne Personengruppe nicht in den E-Mail-Text', async () => {
		const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
			void url;
			void init;
			return new Response(null, { status: 201 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const response = await POST(
			buildEvent(buildFormData({ endangeredPersonsNote: 'Stehengebliebener Text' }))
		);

		expect(response.status).toBe(200);
		const payload = readSentPayload(fetchMock);
		expect(payload.textContent).not.toContain('Stehengebliebener Text');
	});

	it('übernimmt Behinderung, gefährdete Personen und Notiz in den E-Mail-Text', async () => {
		const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
			void url;
			void init;
			return new Response(null, { status: 201 });
		});
		vi.stubGlobal('fetch', fetchMock);
		const formData = buildFormData({ endangeredPersonsNote: 'Schule in der Nähe' });
		formData.append('impairmentIds', 'gehweg-blockiert');
		formData.append('endangeredPersonIds', 'kinder-schulweg');
		formData.append('endangeredPersonIds', 'radfahrende');

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(200);
		const payload = readSentPayload(fetchMock);
		const text: string = payload.textContent;
		expect(text).toContain('- Der Gehweg war vollständig blockiert.');
		expect(text).toContain(
			'Gefährdete Personen: Durch das Fahrzeug wurden insbesondere Kinder auf dem Schulweg und Radfahrende gefährdet bzw. behindert.\nSchule in der Nähe'
		);
		expect(text).toContain('Das Fahrzeug hielt auf dem Gehweg.');
		expect(text.endsWith('\n\n\n')).toBe(true);
	});

	it('liefert 400, wenn ein Foto kein JPEG ist', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		const formData = buildFormData({}, false);
		formData.append(
			'photos',
			new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/jpeg' }),
			'foto.jpg'
		);

		const response = await POST(buildEvent(formData));

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual({ error: 'Nur JPEG-Fotos sind erlaubt.' });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('liefert 429, wenn der Rate-Limiter die IP blockiert', async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		tryConsumeMock.mockResolvedValueOnce(false);

		const blocked = await POST(buildEvent(buildFormData(), '192.0.2.1'));

		expect(blocked.status).toBe(429);
		expect(tryConsumeMock).toHaveBeenCalledWith('192.0.2.1');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('normalisiert das Kennzeichen im Mailtext', async () => {
		const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
			void url;
			void init;
			return new Response(null, { status: 201 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const response = await POST(buildEvent(buildFormData({ licensePlate: 'k ab 1234' })));

		expect(response.status).toBe(200);
		const payload = readSentPayload(fetchMock);
		expect(payload.textContent).toContain('K-AB1234');
	});

	it('sendet bei gültigen Daten an Brevo und liefert ok:true', async () => {
		const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
			void url;
			void init;
			return new Response(null, { status: 201 });
		});
		vi.stubGlobal('fetch', fetchMock);

		const response = await POST(buildEvent(buildFormData()));

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ ok: true });

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe('https://api.brevo.com/v3/smtp/email');
		expect(new Headers(init.headers).get('api-key')).toBe('test-brevo-key');

		const payload = readSentPayload(fetchMock);
		expect(payload.sender).toEqual({ email: 'absender@example.com' });
		expect(payload.to).toEqual([{ email: 'empfaenger@example.com' }]);
		expect(payload.replyTo).toEqual({ email: 'max@example.com' });
		expect(payload.bcc).toEqual([{ email: 'max@example.com' }]);
		expect(payload.attachment).toHaveLength(1);
		expect(payload.attachment[0].name).toBe('beweisfoto-1.jpg');
		expect(getRecipientEmailMock).toHaveBeenCalledWith('koeln', 'demo');
	});

	it('liefert 502, wenn Brevo mit einem Fehlerstatus antwortet', async () => {
		const fetchMock = vi.fn(
			async () => new Response('Bad request', { status: 400, statusText: 'Bad Request' })
		);
		vi.stubGlobal('fetch', fetchMock);
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const response = await POST(buildEvent(buildFormData()));

		expect(response.status).toBe(502);
		await expect(response.json()).resolves.toEqual({ error: 'Versand fehlgeschlagen.' });
	});

	it('liefert 502, wenn der Brevo-Request eine Exception wirft', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('Netzwerkfehler');
			})
		);

		const response = await POST(buildEvent(buildFormData()));

		expect(response.status).toBe(502);
		await expect(response.json()).resolves.toEqual({ error: 'Versand fehlgeschlagen.' });
	});
});

describe('POST /api/send: zuständige Stadt', () => {
	const stubBrevo = () => {
		const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
			void url;
			void init;
			return new Response(null, { status: 201 });
		});
		vi.stubGlobal('fetch', fetchMock);
		return fetchMock;
	};

	afterEach(() => {
		vi.unstubAllGlobals();
		getRecipientEmailMock.mockClear();
	});

	it.each([
		['50667', 'Köln', 'koeln'],
		['53111', 'Bonn', 'bonn']
	])('sendet einen Tatort mit PLZ %s an die Bußgeldstelle %s', async (postcode, city, cityId) => {
		stubBrevo();
		const response = await POST(
			buildEvent(buildFormData({ locationPostcode: postcode, locationCity: city }))
		);

		expect(response.status).toBe(200);
		expect(getRecipientEmailMock).toHaveBeenCalledWith(cityId, 'demo');
	});

	it('antwortet 503 und sendet nicht, wenn die Stadt keinen Empfänger hat', async () => {
		const fetchMock = stubBrevo();
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		getRecipientEmailMock.mockReturnValueOnce(null);

		const response = await POST(
			buildEvent(buildFormData({ locationPostcode: '53111', locationCity: 'Bonn' }))
		);

		expect(response.status).toBe(503);
		await expect(response.json()).resolves.toEqual({
			error: 'Für die Bußgeldstelle Bonn ist kein Empfänger hinterlegt.'
		});
		expect(fetchMock).not.toHaveBeenCalled();
		expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('nicht konfiguriert'), {
			cityId: 'bonn',
			mode: 'demo'
		});
		errorSpy.mockRestore();
	});

	it('nennt bei Köln keine Belehrung in der Mail', async () => {
		const fetchMock = stubBrevo();
		await POST(buildEvent(buildFormData()));
		const payload = readSentPayload(fetchMock);
		expect(payload.textContent).not.toContain('§ 469 StPO');
	});

	it('sendet nach Siegburg mit bestätigter Belehrung und nennt sie in der Mail', async () => {
		const fetchMock = stubBrevo();
		const response = await POST(
			buildEvent(
				buildFormData({
					locationPostcode: '53721',
					locationCity: 'Siegburg',
					legalDeclarationConfirmed: 'true'
				})
			)
		);

		expect(response.status).toBe(200);
		expect(getRecipientEmailMock).toHaveBeenCalledWith('siegburg', 'demo');
		const payload = readSentPayload(fetchMock);
		expect(payload.textContent).toContain('§ 105 Abs. 1 OWiG in Verbindung mit § 469 StPO');
	});

	it('lehnt Siegburg ohne bestätigte Belehrung ab und sendet nicht', async () => {
		const fetchMock = stubBrevo();
		const response = await POST(
			buildEvent(buildFormData({ locationPostcode: '53721', locationCity: 'Siegburg' }))
		);

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.legalDeclarationConfirmed).toBe('Bitte bestätige die Belehrung.');
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('lehnt einen Tatort außerhalb aller Städte ab und sendet nicht', async () => {
		const fetchMock = stubBrevo();
		const response = await POST(
			buildEvent(buildFormData({ locationPostcode: '50354', locationCity: 'Hürth' }))
		);

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0].locationPostcode).toContain(
			'Köln, Bonn, Siegburg, Oldenburg (Oldb) und Stuttgart'
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('folgt einer manuell gewählten Stadt statt der PLZ', async () => {
		stubBrevo();
		const response = await POST(
			buildEvent(
				buildFormData({ locationPostcode: '51467', locationCity: 'Köln', cityId: 'koeln' })
			)
		);

		expect(response.status).toBe(200);
		expect(getRecipientEmailMock).toHaveBeenCalledWith('koeln', 'demo');
	});

	it('lehnt eine unbekannte Stadt-Auswahl ab und sendet nicht', async () => {
		const fetchMock = stubBrevo();
		const response = await POST(buildEvent(buildFormData({ cityId: 'muenchen' })));

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.errors.vehicles[0].cityId).toBe('Diese Bußgeldstelle gibt es nicht.');
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

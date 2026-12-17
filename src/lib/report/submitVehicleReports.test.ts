import { CITIES, INCIDENT_TYPES } from '#lib/config/cities.ts';
import type { HistoryEntry } from '#lib/history/db.ts';
import { createEmptyForm, createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { PhotoEntry, ReportFormData } from '#lib/validation/formSchema.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SendOutcome } from './sendClient.ts';
import { submitVehicleReports, type SubmitVehicleReportsInput } from './submitVehicleReports';

const photo = (id: string): PhotoEntry => ({
	id,
	blob: new Blob([id]),
	fileName: `${id}.jpg`,
	gps: null,
	date: null,
	time: null
});

const vehicleWith = (id: string, licensePlate: string, photoIds: string[]) => ({
	...createEmptyVehicle(id),
	licensePlate,
	photoIds,
	incidentTypeIds: ['gehweg'],
	locationPostcode: '50667'
});

const DEMO_RECIPIENTS: Record<string, string> = {
	koeln: 'demo@example.org',
	bonn: 'demo@example.org',
	siegburg: 'demo@example.org'
};
const demoRecipientFor = (cityId: string) => DEMO_RECIPIENTS[cityId] ?? null;

const formWith = (vehicles: ReportFormData['vehicles'], photos: PhotoEntry[]): ReportFormData => ({
	...createEmptyForm(),
	firstName: 'Max',
	lastName: 'Mustermann',
	email: 'max@example.org',
	vehicles,
	photos
});

const run = (
	form: ReportFormData,
	send: (body: FormData) => Promise<SendOutcome>,
	findPreviousReports?: SubmitVehicleReportsInput['findPreviousReports']
) => {
	const saved: HistoryEntry[] = [];
	let nextId = 0;

	const results = submitVehicleReports({
		form,
		mode: 'demo',
		send,
		saveHistoryEntry: async (entry) => {
			saved.push(entry);
		},
		createId: () => `entry-${++nextId}`,
		now: () => 1700000000000,
		recipientEmailFor: demoRecipientFor,
		findPreviousReports
	});

	return { results, saved };
};

describe('submitVehicleReports', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('sendet eine Anzeige pro Fahrzeug und schreibt jeden Erfolg in die Historie', async () => {
		const send = vi.fn().mockResolvedValue({ ok: true });
		const form = formWith(
			[vehicleWith('v1', 'K AB 1234', ['p1']), vehicleWith('v2', 'K-CD-5678', ['p2'])],
			[photo('p1'), photo('p2')]
		);

		const { results, saved } = run(form, send);
		const resolved = await results;

		expect(send).toHaveBeenCalledTimes(2);
		expect(resolved.map((r) => r.ok)).toEqual([true, true]);
		// Kanonisches Format, nicht die Roheingabe — dieselbe Normalisierung wie beim Server.
		expect(resolved.map((r) => r.licensePlate)).toEqual(['K-AB1234', 'K-CD5678']);
		expect(saved).toHaveLength(2);
		expect(saved.map((entry) => entry.id)).toEqual(['entry-1', 'entry-2']);
	});

	it('nummeriert jedes Fahrzeug innerhalb der Gesamtzahl, damit der Empfänger die Mails zuordnen kann', async () => {
		const bodies: FormData[] = [];
		const send = vi.fn(async (body: FormData) => {
			bodies.push(body);
			return { ok: true };
		});
		const form = formWith(
			[vehicleWith('v1', 'K-AB1234', []), vehicleWith('v2', 'K-CD5678', [])],
			[]
		);

		await run(form, send).results;

		expect(bodies.map((b) => b.get('vehicleIndex'))).toEqual(['1', '2']);
		expect(bodies.map((b) => b.get('vehicleTotal'))).toEqual(['2', '2']);
	});

	it('nummeriert je Bußgeldstelle; Fahrzeuge anderer Stellen und übersprungene zählen nicht mit', async () => {
		const bodies: FormData[] = [];
		const send = vi.fn(async (body: FormData) => {
			bodies.push(body);
			return { ok: true };
		});
		const inCity = (id: string, locationPostcode: string) => ({
			...vehicleWith(id, `K-${id.toUpperCase()}1`, []),
			locationPostcode
		});
		const form = formWith(
			[
				inCity('a', '50667'),
				inCity('b', '53721'),
				inCity('c', '10115'),
				inCity('d', '50667'),
				inCity('e', '53111')
			],
			[]
		);

		const { results, saved } = run(form, send);
		await results;

		// a, d: Köln; b: Siegburg; e: Bonn; c ohne Stadt wird übersprungen.
		expect(bodies.map((b) => [b.get('vehicleIndex'), b.get('vehicleTotal')])).toEqual([
			['1', '2'],
			['1', '1'],
			['2', '2'],
			['1', '1']
		]);
		// Der gespeicherte Betreff trägt dieselbe Nummer wie die versendete Mail.
		expect(
			saved.map((entry) => entry.incident?.email?.subject.match(/\(Fahrzeug [^)]+\)/)?.[0])
		).toEqual(['(Fahrzeug 1/2)', undefined, '(Fahrzeug 2/2)', undefined]);
	});

	it('hängt nur die dem jeweiligen Fahrzeug zugeordneten Fotos an', async () => {
		const bodies: FormData[] = [];
		const send = vi.fn(async (body: FormData) => {
			bodies.push(body);
			return { ok: true };
		});
		const form = formWith(
			[vehicleWith('v1', 'K-AB1234', ['p1', 'p3']), vehicleWith('v2', 'K-CD5678', ['p2'])],
			[photo('p1'), photo('p2'), photo('p3')]
		);

		await run(form, send).results;

		expect(bodies[0].getAll('photos')).toHaveLength(2);
		expect(bodies[1].getAll('photos')).toHaveLength(1);
	});

	it('ignoriert Foto-IDs, die nicht mehr im Pool liegen', async () => {
		const bodies: FormData[] = [];
		const send = vi.fn(async (body: FormData) => {
			bodies.push(body);
			return { ok: true };
		});
		const form = formWith([vehicleWith('v1', 'K-AB1234', ['p1', 'geloescht'])], [photo('p1')]);

		await run(form, send).results;

		expect(bodies[0].getAll('photos')).toHaveLength(1);
	});

	it('schreibt keinen Historien-Eintrag, wenn der Versand fehlschlägt', async () => {
		const send = vi.fn().mockResolvedValue({ ok: false });
		const form = formWith([vehicleWith('v1', 'K-AB1234', ['p1'])], [photo('p1')]);

		const { results, saved } = run(form, send);

		expect((await results)[0].ok).toBe(false);
		expect(saved).toEqual([]);
	});

	it('übernimmt den Grund, den der Server für eine Ablehnung nennt, und speichert nichts', async () => {
		const reason = 'Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt.';
		const send = vi.fn().mockResolvedValue({ ok: false, blockedReason: reason });
		const form = formWith([vehicleWith('v1', 'K-AB1234', [])], []);

		const { results, saved } = run(form, send);
		const [result] = await results;

		expect(result.ok).toBe(false);
		expect(result.skipReason).toBe(reason);
		expect(saved).toEqual([]);
	});

	it('sendet nach einem Fehlschlag die übrigen Fahrzeuge weiter', async () => {
		const send = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
		const form = formWith(
			[vehicleWith('v1', 'K-AB1234', []), vehicleWith('v2', 'K-CD5678', [])],
			[]
		);

		const { results, saved } = run(form, send);
		const resolved = await results;

		expect(resolved.map((r) => r.ok)).toEqual([false, true]);
		expect(resolved.map((r) => r.vehicleId)).toEqual(['v1', 'v2']);
		// Nur der erfolgreiche Vorgang landet in der Historie.
		expect(saved).toHaveLength(1);
	});

	it('löst die Bezeichnungen der Verstoßarten aus der Stadt-Konfiguration auf', async () => {
		const send = vi.fn().mockResolvedValue({ ok: true });
		const form = formWith([vehicleWith('v1', 'K-AB1234', [])], []);
		const expectedLabel = INCIDENT_TYPES.find((type) => type.id === 'gehweg')?.label;

		const { results, saved } = run(form, send);
		await results;

		expect(saved[0].incidentTypeLabels).toEqual([expectedLabel]);
	});

	it('meldet den Versand als erfolgreich, auch wenn das Schreiben der Historie scheitert', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const send = vi.fn().mockResolvedValue({ ok: true });
		const form = formWith(
			[vehicleWith('v1', 'K-AB1234', []), vehicleWith('v2', 'K-CD5678', [])],
			[]
		);

		const results = await submitVehicleReports({
			form,
			mode: 'demo',
			send,
			saveHistoryEntry: vi.fn().mockRejectedValue(new Error('QuotaExceededError')),
			createId: () => 'entry',
			now: () => 1700000000000,
			recipientEmailFor: demoRecipientFor
		});

		expect(results.map((r) => r.ok)).toEqual([true, true]);
		expect(send).toHaveBeenCalledTimes(2);
		expect(consoleError).toHaveBeenCalledTimes(2);
	});

	it('schreibt die Historie direkt nach jedem Versand, vor dem nächsten Fahrzeug', async () => {
		const calls: string[] = [];
		const form = formWith(
			[vehicleWith('v1', 'K-AB1234', []), vehicleWith('v2', 'K-CD5678', [])],
			[]
		);

		await submitVehicleReports({
			form,
			mode: 'demo',
			send: async (body) => {
				calls.push(`send:${body.get('vehicleIndex')}`);
				return { ok: true };
			},
			saveHistoryEntry: async (entry) => {
				calls.push(`history:${entry.licensePlate}`);
			},
			createId: () => 'entry',
			now: () => 1700000000000,
			recipientEmailFor: demoRecipientFor
		});

		expect(calls).toEqual(['send:1', 'history:K-AB1234', 'send:2', 'history:K-CD5678']);
	});

	it('liefert eine leere Ergebnisliste ohne Fahrzeug', async () => {
		const send = vi.fn();
		const { results, saved } = run(formWith([], []), send);

		expect(await results).toEqual([]);
		expect(send).not.toHaveBeenCalled();
		expect(saved).toEqual([]);
	});

	it('sendet nur die dem Fahrzeug zugeordneten Fotos, nicht den ganzen Pool', async () => {
		const bodies: FormData[] = [];
		const send = vi.fn(async (body: FormData) => {
			bodies.push(body);
			return { ok: true };
		});
		const pool = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(photo);
		const form = formWith([vehicleWith('v1', 'K-AB1234', ['p2', 'p5'])], pool);

		await run(form, send).results;

		const sent = bodies[0].getAll('photos');
		expect(sent).toHaveLength(2);
		// Der Blob-Inhalt entspricht der Foto-id (siehe `photo`), so sind die Fotos identifizierbar.
		const contents = await Promise.all(
			sent.filter((file): file is File => file instanceof File).map((file) => file.text())
		);
		expect(contents).toEqual(['p2', 'p5']);
	});

	it('speichert den vollständigen Vorfall samt versendetem Mailtext in der Historie', async () => {
		const { results, saved } = run(
			formWith([vehicleWith('v1', 'K AB 1234', [])], []),
			vi.fn().mockResolvedValue({ ok: true })
		);
		await results;

		expect(saved[0].incident).toMatchObject({
			licensePlate: 'K-AB1234',
			email: { recipient: 'demo@example.org', mode: 'demo' }
		});
		expect(saved[0].incident?.email.body).toContain('Kennzeichen: K-AB1234');
		expect(saved[0].incident?.email.subject).toContain('Falschparken');
	});

	it('nennt frühere Meldungen nur mit Opt-in und schickt dieselben an den Server und in die Historie', async () => {
		const previous = [
			{
				date: '2026-12-03',
				time: '18:15',
				location: 'Domkloster 4, 50667 Köln',
				source: 'incident' as const
			}
		];
		const send = vi.fn().mockResolvedValue({ ok: true });
		const findPreviousReports = vi.fn().mockResolvedValue(previous);
		const optedIn = { ...vehicleWith('v1', 'K-AB1234', []), mentionPreviousReports: true };
		const notOptedIn = vehicleWith('v2', 'K-CD5678', []);

		const { results, saved } = run(formWith([optedIn, notOptedIn], []), send, findPreviousReports);
		await results;

		expect(findPreviousReports).toHaveBeenCalledTimes(1);
		const [first, second] = send.mock.calls.map(([body]) => body as FormData);
		expect(JSON.parse(String(first.get('previousReports')))).toEqual(previous);
		expect(second.get('previousReports')).toBeNull();
		expect(saved[0].incident?.email.body).toContain('am 03.12.2026 um 18:15 Uhr');
		expect(saved[1].incident?.email.body).not.toContain('bereits am');
		expect(saved[0].incident?.mentionPreviousReports).toBe(true);
	});

	it('sendet trotzdem, wenn die früheren Meldungen nicht ermittelt werden können', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('Datenbank nicht verfügbar');
		const send = vi.fn().mockResolvedValue({ ok: true });
		const findPreviousReports = vi.fn().mockRejectedValue(failure);
		const optedIn = { ...vehicleWith('v1', 'K-AB1234', []), mentionPreviousReports: true };

		const { results, saved } = run(formWith([optedIn], []), send, findPreviousReports);
		const resolved = await results;

		expect(resolved.map((r) => r.ok)).toEqual([true]);
		expect(consoleError).toHaveBeenCalledWith(
			'Frühere Meldungen konnten nicht ermittelt werden',
			failure
		);
		const body = send.mock.calls[0][0] as FormData;
		expect(body.get('previousReports')).toBeNull();
		expect(saved[0].incident?.email.body).not.toContain('bereits am');
	});

	it('baut den gespeicherten Text aus den bereinigten früheren Meldungen wie der Server', async () => {
		const previous = [
			{ date: '2026-12-03', time: '18:15', location: 'Domkloster\n   4', source: 'incident' },
			{ date: 'kein-datum', location: 'ungültig', source: 'incident' }
		];
		const optedIn = { ...vehicleWith('v1', 'K-AB1234', []), mentionPreviousReports: true };

		const { results, saved } = run(
			formWith([optedIn], []),
			vi.fn().mockResolvedValue({ ok: true }),
			vi.fn().mockResolvedValue(previous)
		);
		await results;

		const body = saved[0].incident?.email.body ?? '';
		expect(body).toContain('Domkloster 4');
		expect(body).not.toContain('ungültig');
	});

	it('trägt je Fahrzeug den Empfänger der Stadt seines Tatorts in die Historie ein', async () => {
		const saved: HistoryEntry[] = [];
		const form = formWith(
			[
				vehicleWith('v1', 'K-AB1234', []),
				{ ...vehicleWith('v2', 'BN-CD5678', []), locationPostcode: '53111' },
				{ ...vehicleWith('v3', 'SU-EF9012', []), locationPostcode: '50667', cityId: 'siegburg' }
			],
			[]
		);

		await submitVehicleReports({
			form: { ...form, legalDeclarationConfirmed: true },
			mode: 'live',
			send: vi.fn().mockResolvedValue({ ok: true }),
			saveHistoryEntry: async (entry) => {
				saved.push(entry);
			},
			createId: () => 'entry',
			now: () => 1700000000000,
			recipientEmailFor: (cityId) => `live-${cityId}@example.org`
		});

		expect(saved.map((entry) => entry.incident?.email.recipient)).toEqual([
			'live-koeln@example.org',
			'live-bonn@example.org',
			'live-siegburg@example.org'
		]);
		expect(saved.map((entry) => entry.incident?.cityId)).toEqual(['koeln', 'bonn', 'siegburg']);
		expect(saved[2].incident?.email.body).toContain('§ 105 Abs. 1 OWiG');
		expect(saved[0].incident?.email.body).not.toContain('§ 105 Abs. 1 OWiG');
	});

	it('sendet ein Fahrzeug ohne zuständige Stadt nicht, die übrigen schon', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const send = vi.fn().mockResolvedValue({ ok: true });
		const form = formWith(
			[
				{ ...vehicleWith('v1', 'BM-AB1234', []), locationPostcode: '50354' },
				vehicleWith('v2', 'K-CD5678', [])
			],
			[]
		);

		const { results, saved } = run(form, send);

		expect(await results).toEqual([
			{
				vehicleId: 'v1',
				licensePlate: 'BM-AB1234',
				ok: false,
				skipReason: 'Zur Tatort-PLZ gibt es keine zuständige Bußgeldstelle.'
			},
			expect.objectContaining({ vehicleId: 'v2', ok: true })
		]);
		expect(send).toHaveBeenCalledTimes(1);
		expect(saved.map((entry) => entry.licensePlate)).toEqual(['K-CD5678']);
	});

	it('sendet nicht, wenn für die Stadt kein Empfänger bekannt ist, und nennt den Grund', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const send = vi.fn().mockResolvedValue({ ok: true });

		const results = await submitVehicleReports({
			form: formWith([vehicleWith('v1', 'K-AB1234', [])], []),
			mode: 'live',
			send,
			saveHistoryEntry: vi.fn(),
			createId: () => 'entry',
			now: () => 1700000000000,
			recipientEmailFor: () => null
		});

		expect(results.map((result) => result.ok)).toEqual([false]);
		expect(results[0].skipReason).toBe('Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt.');
		expect(consoleError).toHaveBeenCalledOnce();
		expect(send).not.toHaveBeenCalled();
	});

	it('speichert den Eintrag mit Ersatztext, wenn der Mailtext nach dem Versand nicht aufgebaut werden kann', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('Vorlage kaputt');
		const saved: HistoryEntry[] = [];
		const form = formWith([vehicleWith('v1', 'K-AB1234', ['p1'])], [photo('p1')]);
		vi.spyOn(CITIES.koeln, 'buildEmailBody').mockImplementation(() => {
			throw failure;
		});

		const results = await submitVehicleReports({
			form,
			mode: 'live',
			send: vi.fn().mockResolvedValue({ ok: true }),
			saveHistoryEntry: async (entry) => {
				saved.push(entry);
			},
			createId: () => 'entry-1',
			now: () => 1700000000000,
			recipientEmailFor: () => 'amt@example.org'
		});

		expect(results.map((result) => result.ok)).toEqual([true]);
		expect(consoleError).toHaveBeenCalledWith(
			'Mailtext für die Historie konnte nicht aufgebaut werden',
			failure
		);
		expect(saved).toHaveLength(1);
		expect(saved[0].incident?.email).toMatchObject({
			recipient: 'amt@example.org',
			mode: 'live',
			subject: 'Anzeige versendet'
		});
		expect(saved[0].incident?.email.body).toContain('nicht rekonstruiert');
	});
});

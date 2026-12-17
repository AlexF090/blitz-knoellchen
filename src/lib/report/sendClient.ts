/**
 * Ergebnis eines Versandversuchs. `blockedReason` nennt einen dauerhaften Grund, den der Server
 * für den Melder formuliert hat (z. B. fehlender Empfänger); ein neuer Versuch ändert dann nichts.
 */
export type SendOutcome = { ok: true } | { ok: false; blockedReason?: string };

const SERVICE_UNAVAILABLE_STATUS = 503;

/** Liest den Grund aus der Antwort `{ error: string }`; `undefined`, wenn sie anders aussieht. */
const readErrorReason = async (response: Response): Promise<string | undefined> => {
	let body: unknown;
	try {
		body = await response.json();
	} catch {
		return undefined;
	}
	if (typeof body !== 'object' || body === null || !('error' in body)) return undefined;
	return typeof body.error === 'string' && body.error !== '' ? body.error : undefined;
};

/** Schickt die Anzeige eines Fahrzeugs an /api/send und meldet, ob der Versand geklappt hat. */
export const sendVehicleReport = async (body: FormData): Promise<SendOutcome> => {
	try {
		const response = await fetch('/api/send', { method: 'POST', body });
		if (response.ok) return { ok: true };
		// Nur 503 trägt einen Grund für den Melder (Empfänger der Stadt fehlt); andere Fehlerstatus
		// zeigen die allgemeine Meldung zum erneuten Versuch.
		if (response.status === SERVICE_UNAVAILABLE_STATUS) {
			return { ok: false, blockedReason: await readErrorReason(response) };
		}
		return { ok: false };
	} catch {
		// Netzwerkfehler (offline, DNS, CORS, ...) liefern dasselbe Ergebnis wie ein
		// HTTP-Fehlerstatus ohne Grund — der Aufrufer unterscheidet nicht zwischen beidem.
		return { ok: false };
	}
};

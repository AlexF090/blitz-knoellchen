import {
	RECIPIENT_EMAIL_DEMO,
	RECIPIENT_EMAIL_LIVE_BONN,
	RECIPIENT_EMAIL_LIVE_KOELN,
	RECIPIENT_EMAIL_LIVE_OLDENBURG,
	RECIPIENT_EMAIL_LIVE_SIEGBURG,
	RECIPIENT_EMAIL_LIVE_STUTTGART
} from '$app/env/private';
import type { AppMode } from '#lib/appMode.svelte.ts';
import type { CityId } from '#lib/config/cities.ts';
import { findOwnValue } from '#lib/config/findOwnValue.ts';

export type { AppMode };

// Getrennt von cities.ts, weil $app/env/private niemals von clientseitigem Code importiert
// werden darf (SvelteKit lehnt das beim Build ab). Im Demo-Modus gehen alle Städte an dieselbe
// Test-Adresse.
const DEMO_RECIPIENT_EMAILS: Record<CityId, string> = {
	koeln: RECIPIENT_EMAIL_DEMO,
	bonn: RECIPIENT_EMAIL_DEMO,
	siegburg: RECIPIENT_EMAIL_DEMO,
	oldenburg: RECIPIENT_EMAIL_DEMO,
	stuttgart: RECIPIENT_EMAIL_DEMO
};
const LIVE_RECIPIENT_EMAILS: Record<CityId, string> = {
	koeln: RECIPIENT_EMAIL_LIVE_KOELN,
	bonn: RECIPIENT_EMAIL_LIVE_BONN,
	siegburg: RECIPIENT_EMAIL_LIVE_SIEGBURG,
	oldenburg: RECIPIENT_EMAIL_LIVE_OLDENBURG,
	stuttgart: RECIPIENT_EMAIL_LIVE_STUTTGART
};

/**
 * Liefert die Empfänger-Adresse der Bußgeldstelle für eine Stadt im jeweiligen Modus, oder `null`,
 * wenn für die Kombination keine Adresse gesetzt ist (unbekannte Stadt oder leere Variable).
 * Ein leerer Wert sperrt nur diese Stadt; der Aufrufer meldet die fehlende Konfiguration.
 */
export const getRecipientEmail = (cityId: string, mode: AppMode): string | null => {
	const table = mode === 'live' ? LIVE_RECIPIENT_EMAILS : DEMO_RECIPIENT_EMAILS;
	return findOwnValue<string>(table, cityId) || null;
};

import {
	RECIPIENT_EMAIL_DEMO,
	RECIPIENT_EMAIL_LIVE_BONN,
	RECIPIENT_EMAIL_LIVE_KOELN,
	RECIPIENT_EMAIL_LIVE_SIEGBURG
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
	siegburg: RECIPIENT_EMAIL_DEMO
};
const LIVE_RECIPIENT_EMAILS: Record<CityId, string> = {
	koeln: RECIPIENT_EMAIL_LIVE_KOELN,
	bonn: RECIPIENT_EMAIL_LIVE_BONN,
	siegburg: RECIPIENT_EMAIL_LIVE_SIEGBURG
};

/**
 * Liefert die Empfänger-Adresse der Bußgeldstelle für eine Stadt im jeweiligen Modus.
 * Wirft, wenn für die Kombination keine Adresse konfiguriert ist.
 */
export const getRecipientEmail = (cityId: string, mode: AppMode): string => {
	const table = mode === 'live' ? LIVE_RECIPIENT_EMAILS : DEMO_RECIPIENT_EMAILS;
	const email = findOwnValue<string>(table, cityId);
	if (!email) throw new Error(`Keine ${mode}-Empfänger-E-Mail für Stadt "${cityId}" konfiguriert.`);
	return email;
};

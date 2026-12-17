import { EMAIL_FROM } from '$app/env/private';
import type { AppMode } from '#lib/appMode.svelte.ts';
import { CITIES, type CityId } from '#lib/config/cities.ts';
import { getRecipientEmail } from '#lib/config/cities.server.ts';
import type { RecipientEmails } from '#lib/config/recipientEmails.ts';
import type { PageServerLoad } from './$types';

// Eine leere Empfänger-Variable sperrt nur ihre Stadt: Sie landet als `null` in der Tabelle, der
// Fehler steht im Server-Log (ohne Adressen), und alle anderen Städte bleiben nutzbar.
const lookupRecipientEmail = (cityId: CityId, mode: AppMode): string | null => {
	const email = getRecipientEmail(cityId, mode);
	if (!email) {
		console.error('Empfänger-E-Mail nicht konfiguriert, Stadt ist gesperrt', { cityId, mode });
	}
	return email;
};

// Bewusster, expliziter Server->Client-Datenfluss über eine load-Funktion (statt eines direkten
// $app/env/private-Imports in Client-Code, den SvelteKit ohnehin ablehnt) — die E-Mail-Vorschau
// zeigt je Fahrzeug den echten Empfänger seiner Stadt an, damit Nutzer vor dem Absenden sehen,
// wohin die Anzeige tatsächlich geht. Der Erfolgsdialog nach dem Absenden zeigt aus demselben
// Grund den echten Absender (`EMAIL_FROM`, der in `api/send/+server.ts` als `sender.email`
// verschickt wird), damit Nutzer wissen, nach welcher Adresse sie in Postfach/Spam-Ordner suchen
// müssen.
export const load = (() => {
	const recipientEmails: RecipientEmails = {};
	for (const city of Object.values(CITIES)) {
		recipientEmails[city.id] = {
			demo: lookupRecipientEmail(city.id, 'demo'),
			live: lookupRecipientEmail(city.id, 'live')
		};
	}
	return { recipientEmails, senderEmail: EMAIL_FROM };
}) satisfies PageServerLoad;

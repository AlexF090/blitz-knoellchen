import { EMAIL_FROM } from '$app/env/private';
import { CITIES } from '#lib/config/cities.ts';
import { getRecipientEmail } from '#lib/config/cities.server.ts';
import type { RecipientEmails } from '#lib/config/recipientEmails.ts';
import type { PageServerLoad } from './$types';

// Bewusster, expliziter Server->Client-Datenfluss über eine load-Funktion (statt eines direkten
// $app/env/private-Imports in Client-Code, den SvelteKit ohnehin ablehnt) — die E-Mail-Vorschau
// zeigt je Fahrzeug den echten Empfänger seiner Stadt an, damit Nutzer vor dem Absenden sehen,
// wohin die Anzeige tatsächlich geht. Der Erfolgsdialog nach dem Absenden zeigt aus demselben
// Grund den echten Absender (`EMAIL_FROM`, der in `api/send/+server.ts` als `sender.email`
// verschickt wird), damit Nutzer wissen, nach welcher Adresse sie in Postfach/Spam-Ordner suchen
// müssen.
export const load: PageServerLoad = () => {
	const recipientEmails: RecipientEmails = Object.fromEntries(
		Object.values(CITIES).map((city) => [
			city.id,
			{ demo: getRecipientEmail(city.id, 'demo'), live: getRecipientEmail(city.id, 'live') }
		])
	);
	return { recipientEmails, senderEmail: EMAIL_FROM };
};

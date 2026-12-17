import type { AppMode } from '#lib/appMode.svelte.ts';
import { findOwnValue } from './findOwnValue.ts';

/** Empfänger einer Stadt je Modus; `null`, wenn die Adresse nicht konfiguriert ist. */
export interface RecipientEmailPair {
	demo: string | null;
	live: string | null;
}

/** Empfänger aller Städte, nachschlagbar per `city.id`; vom Server an die Seite übergeben. */
export type RecipientEmails = Record<string, RecipientEmailPair>;

/** Liefert den Empfänger einer Stadt im Modus, oder `null`, wenn die Stadt keinen hat. */
export const findRecipientEmail = (
	recipientEmails: RecipientEmails,
	cityId: string,
	mode: AppMode
): string | null => findOwnValue(recipientEmails, cityId)?.[mode] ?? null;

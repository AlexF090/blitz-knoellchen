import type { AppMode } from '#lib/appMode.svelte.ts';
import type { CityId } from './cities.ts';

/** Empfänger einer Stadt je Modus; `null`, wenn die Adresse nicht konfiguriert ist. */
export interface RecipientEmailPair {
	demo: string | null;
	live: string | null;
}

/** Empfänger der Städte, nachschlagbar per `city.id`; vom Server an die Seite übergeben. */
export type RecipientEmails = Partial<Record<CityId, RecipientEmailPair>>;

/** Liefert den Empfänger einer Stadt im Modus, oder `null`, wenn die Stadt keinen hat. */
export const findRecipientEmail = (
	recipientEmails: RecipientEmails,
	cityId: CityId,
	mode: AppMode
): string | null => recipientEmails[cityId]?.[mode] ?? null;

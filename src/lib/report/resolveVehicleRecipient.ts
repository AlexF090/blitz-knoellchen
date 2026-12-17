import type { City, CityId } from '#lib/config/cities.ts';
import { resolveVehicleCity, type CityResolutionFields } from '#lib/config/resolveCity.ts';

/** Zuständige Stadt eines Fahrzeugs und der Empfänger ihrer Bußgeldstelle; je `null`, wenn es sie nicht gibt. */
export interface VehicleRecipient {
	city: City | null;
	email: string | null;
}

/**
 * Bestimmt Stadt und Empfänger eines Fahrzeugs an einer Stelle, damit Vorschau, Bestätigungsdialog
 * und Versand dieselbe Zuordnung verwenden. Ohne Stadt gibt es keinen Empfänger.
 */
export const resolveVehicleRecipient = (
	vehicle: CityResolutionFields,
	recipientEmailFor: (cityId: CityId) => string | null
): VehicleRecipient => {
	const city = resolveVehicleCity(vehicle);
	return { city, email: city ? recipientEmailFor(city.id) : null };
};

/**
 * Der eine Satz, der überall steht, wo eine Stadt ohne Empfänger genannt wird (Tatort-Block,
 * Vorschau, Rückfrage, Versandergebnis, Server-Antwort). Kontextabhängige Zusätze hängt der
 * Aufrufer getrennt an. Ohne Stadtnamen bleibt der Satz allgemein.
 */
export const describeCitiesWithoutRecipient = (cityLabels: string[]): string => {
	if (cityLabels.length === 0) return 'Es ist kein Empfänger hinterlegt.';
	const noun = cityLabels.length === 1 ? 'Bußgeldstelle' : 'Bußgeldstellen';
	return `Für die ${noun} ${cityLabels.join(', ')} ist kein Empfänger hinterlegt.`;
};

/**
 * Hinweis für den Tatort-Block, wenn die zuständige Stadt keinen Empfänger hat und die Anzeige
 * deshalb nicht gesendet werden kann; sonst `null`. Ohne Stadt meldet die Validierung.
 */
export const describeMissingRecipient = ({ city, email }: VehicleRecipient): string | null =>
	city && !email
		? `${describeCitiesWithoutRecipient([city.label])} Diese Anzeige kann nicht gesendet werden.`
		: null;

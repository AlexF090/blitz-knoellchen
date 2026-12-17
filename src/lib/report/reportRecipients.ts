import type { CityId } from '#lib/config/cities.ts';
import type { CityResolutionFields } from '#lib/config/resolveCity.ts';
import { resolveVehicleRecipient } from './resolveVehicleRecipient.ts';

/** Eine Empfänger-Adresse und die Städte, deren Anzeigen an sie gehen. */
export interface ReportRecipient {
	email: string;
	cityLabels: string[];
}

/**
 * Fasst die Empfänger aller Fahrzeuge zusammen, je Adresse einmal in der Reihenfolge der
 * Fahrzeuge. Im Demo-Modus teilen sich alle Städte eine Adresse und erscheinen gemeinsam.
 * Fahrzeuge ohne zuständige Stadt oder Empfänger fehlen; sie scheitern ohnehin an der Validierung.
 */
export const listReportRecipients = (
	vehicles: CityResolutionFields[],
	recipientEmailFor: (cityId: CityId) => string | null
): ReportRecipient[] => {
	const recipients = new Map<string, ReportRecipient>();
	for (const vehicle of vehicles) {
		const { city, email } = resolveVehicleRecipient(vehicle, recipientEmailFor);
		if (!city || !email) continue;
		const recipient = recipients.get(email) ?? { email, cityLabels: [] };
		if (!recipient.cityLabels.includes(city.label)) recipient.cityLabels.push(city.label);
		recipients.set(email, recipient);
	}
	return [...recipients.values()];
};

/**
 * Nennt die Bußgeldstellen, für die ein Fahrzeug zuständig ist, die aber keinen Empfänger haben
 * (leere Umgebungsvariable). Deren Fahrzeuge sendet `submitVehicleReports` nicht.
 */
export const listCitiesWithoutRecipient = (
	vehicles: CityResolutionFields[],
	recipientEmailFor: (cityId: CityId) => string | null
): string[] => {
	const labels = new Set<string>();
	for (const vehicle of vehicles) {
		const { city, email } = resolveVehicleRecipient(vehicle, recipientEmailFor);
		if (city && !email) labels.add(city.label);
	}
	return [...labels];
};

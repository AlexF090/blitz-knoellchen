/** Ergebnis eines einzelnen Fahrzeug-Sendeversuchs. */
// Enthält sowohl die Anzeige-Felder (licensePlate, ok) als auch die vehicleId zum Herausfiltern
// bereits gesendeter Fahrzeuge — dadurch entfällt ein Remap am Ende von onSubmit.
export interface VehicleSendResult {
	vehicleId: string;
	licensePlate: string;
	ok: boolean;
	/** Warum das Fahrzeug dauerhaft nicht gesendet werden kann (eigene Sperre oder Ablehnung des Servers); fehlt bei Versandfehlern, die ein neuer Versuch beheben kann. */
	skipReason?: string;
}

/** Fasst die Gründe übersprungener Fahrzeuge für die Anzeige zusammen; leer, wenn keines übersprungen wurde. */
export const describeSkippedVehicles = (results: VehicleSendResult[]): string =>
	results
		.filter((result) => result.skipReason)
		.map((result) => `${result.licensePlate}: ${result.skipReason}`)
		.join(' ');

/**
 * Meldung, wenn kein Fahrzeug gesendet wurde. Scheiterten nur der Versand, hilft ein neuer
 * Versuch; wurden alle Fahrzeuge übersprungen (dauerhafte Sperre wie ein fehlender Empfänger),
 * nennt die Meldung stattdessen den Grund, weil ein Wiederholen nichts ändert.
 */
export const describeNothingSent = (results: VehicleSendResult[]): string => {
	const skipped = describeSkippedVehicles(results);
	if (results.every((result) => result.skipReason)) return `Es wurde nichts gesendet. ${skipped}`;
	return [
		'Der Versand ist fehlgeschlagen. Deine Angaben bleiben erhalten — bitte erneut versuchen.',
		skipped
	]
		.filter(Boolean)
		.join(' ');
};

/**
 * Meldung bei teilweisem Erfolg. Die Aufforderung zum erneuten Versuch gilt nur Fahrzeugen, deren
 * Versand scheiterte; übersprungene Fahrzeuge erscheinen mit ihrem Grund.
 */
export const describePartialSend = (results: VehicleSendResult[]): string => {
	const failedPlates = results
		.filter((result) => !result.ok && !result.skipReason)
		.map((result) => result.licensePlate);
	const parts = [
		`${results.filter((result) => result.ok).length} von ${results.length} Anzeigen erfolgreich versendet.`
	];
	if (failedPlates.length > 0) {
		parts.push(
			`Fehlgeschlagen: ${failedPlates.join(', ')}. Bitte erneut auf „Absenden" klicken, um es für die verbleibenden Fahrzeuge erneut zu versuchen.`
		);
	}
	const skipped = describeSkippedVehicles(results);
	if (skipped) parts.push(`Nicht gesendet: ${skipped}`);
	return parts.join(' ');
};

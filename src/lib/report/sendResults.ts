/** Ergebnis eines einzelnen Fahrzeug-Sendeversuchs. */
// Enthält sowohl die Anzeige-Felder (licensePlate, ok) als auch die vehicleId zum Herausfiltern
// bereits gesendeter Fahrzeuge — dadurch entfällt ein Remap am Ende von onSubmit.
export interface VehicleSendResult {
	vehicleId: string;
	licensePlate: string;
	ok: boolean;
	/** Warum das Fahrzeug gar nicht erst gesendet wurde; fehlt bei Versand- und Speicherergebnissen. */
	skipReason?: string;
}

/** Fasst die Gründe übersprungener Fahrzeuge für die Anzeige zusammen; leer, wenn keines übersprungen wurde. */
export const describeSkippedVehicles = (results: VehicleSendResult[]): string =>
	results
		.filter((result) => result.skipReason)
		.map((result) => `${result.licensePlate}: ${result.skipReason}`)
		.join(' ');

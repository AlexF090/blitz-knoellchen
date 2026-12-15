import { isGermanLicensePlateCountry, normalizeLicensePlate } from '#lib/validation/formSchema.ts';

/**
 * Schlüssel, der ein Fahrzeug anhand von Kennzeichen und Land identifiziert; leeres Land gilt als
 * Deutschland, ein leeres Kennzeichen ergibt einen leeren Schlüssel. Bei ausländischen
 * Kennzeichen zählen Leerzeichen und Bindestriche nicht („AB 123“ = „AB-123“).
 */
// Das kanonische deutsche Format ist bereits eindeutig; ausländische Kennzeichen kennt die
// Normalisierung nicht, ihre Trennzeichen sind reine Schreibweise. Nur der Schlüssel wird so
// gebildet, Anzeige und Versand behalten die Eingabe.
export const plateIdentityKey = (licensePlate: string, country: string): string => {
	if (!licensePlate.trim()) return '';
	const isGerman = isGermanLicensePlateCountry(country);
	const countryKey = isGerman ? 'D' : country.trim().toUpperCase();
	const normalizedPlate = normalizeLicensePlate(licensePlate, countryKey);
	const plateKey = isGerman ? normalizedPlate : normalizedPlate.replace(/[\s-]+/g, '');
	return `${countryKey}|${plateKey}`;
};

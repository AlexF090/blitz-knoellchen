/**
 * Häufige internationale Unterscheidungszeichen (Wiener Übereinkommen) als Vorschläge für das
 * Feld „Land“. Andere Zeichen bleiben erlaubt, solange sie das Format erfüllen.
 */
// Auswahl nach Nähe zu Köln: Deutschland, Nachbarländer, dann übriges Europa.
export const COMMON_LICENSE_PLATE_COUNTRIES = [
	'D',
	'NL',
	'B',
	'L',
	'F',
	'CH',
	'A',
	'PL',
	'CZ',
	'DK',
	'I',
	'E',
	'GB',
	'TR',
	'RO',
	'BG',
	'UA'
] as const;

/** Ein Unterscheidungszeichen besteht aus 1 bis 3 lateinischen Großbuchstaben. */
export const LICENSE_PLATE_COUNTRY_PATTERN = /^[A-Z]{1,3}$/;

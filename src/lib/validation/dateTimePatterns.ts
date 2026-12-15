/** Kalenderdatum im ISO-Format `JJJJ-MM-TT`; ob der Tag existiert, prüft das Muster nicht. */
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Uhrzeit im 24-Stunden-Format `HH:MM`. */
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

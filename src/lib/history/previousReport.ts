import { formatIsoDateDMY } from '#lib/format/germanDate.ts';
import { ISO_DATE_PATTERN, TIME_OF_DAY_PATTERN } from '#lib/validation/dateTimePatterns.ts';

/** Woher der Zeitpunkt einer früheren Meldung stammt. */
export type PreviousReportTimeSource = 'incident' | 'photo' | 'submission';

/** Eine frühere Meldung gegen dasselbe Fahrzeug, wie sie dem Nutzer und der Behörde genannt wird. */
export interface PreviousReport {
	/** ISO-Datum (JJJJ-MM-TT): Tatdatum, bei der Quelle `submission` der Versandtag. */
	date: string;
	/** Tatuhrzeit (HH:MM); fehlt bei der Quelle `submission`. */
	time?: string;
	/** Ende der Tatzeit (HH:MM); nur bei einem Parkverstoß. */
	endTime?: string;
	/** Tatort als Anschrift; kann leer sein. */
	location: string;
	source: PreviousReportTimeSource;
}

/** Obergrenze für Meldungen, die der Server entgegennimmt. */
export const MAX_PREVIOUS_REPORTS_ACCEPTED = 50;
/** Obergrenze für Einträge, die der Server überhaupt prüft. */
const MAX_PREVIOUS_REPORTS_INSPECTED = 500;
const MAX_LOCATION_LENGTH = 200;
const isSource = (value: unknown): value is PreviousReportTimeSource =>
	value === 'incident' || value === 'photo' || value === 'submission';

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isIsoCalendarDate = (value: unknown): value is string => {
	if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
	const [year, month, day] = value.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
};

const isTime = (value: unknown): value is string =>
	typeof value === 'string' && TIME_OF_DAY_PATTERN.test(value);

/** Chronologischer Sortierschlüssel: Datum, dann Uhrzeit. */
const sortKey = (report: PreviousReport): string => `${report.date}T${report.time ?? '00:00'}`;

/** Sortiert aufsteigend nach Tatzeit (älteste zuerst); ändert das Original nicht. */
export const sortPreviousReports = (reports: PreviousReport[]): PreviousReport[] =>
	[...reports].sort((a, b) => sortKey(a).localeCompare(sortKey(b)));

/**
 * Prüft ungeprüfte Eingaben (z. B. vom Client) an der Trust-Boundary: Ungültige Einträge
 * fallen weg, Freitext wird auf eine Zeile und begrenzte Länge gekürzt, die Anzahl ist
 * begrenzt (die neuesten bleiben). Das Ergebnis ist chronologisch sortiert.
 */
export const sanitizePreviousReports = (raw: unknown): PreviousReport[] => {
	if (!Array.isArray(raw)) return [];
	const reports: PreviousReport[] = [];
	// Die Eingabe stammt vom Client: Ihre Länge begrenzt den Prüfaufwand, bevor sortiert wird. Der
	// Client sendet chronologisch, die neuesten stehen also am Ende.
	for (const item of raw.slice(-MAX_PREVIOUS_REPORTS_INSPECTED)) {
		if (!isRecord(item) || !isIsoCalendarDate(item.date)) continue;
		if (!isSource(item.source)) continue;
		const time = isTime(item.time) ? item.time : undefined;
		const endTime = time && isTime(item.endTime) ? item.endTime : undefined;
		const location =
			typeof item.location === 'string'
				? item.location.replace(/\s+/g, ' ').trim().slice(0, MAX_LOCATION_LENGTH)
				: '';
		reports.push({
			date: item.date,
			...(time ? { time } : {}),
			...(endTime ? { endTime } : {}),
			location,
			source: item.source
		});
	}
	// Erst sortieren, dann kappen: Bei Überschreitung bleiben die neuesten Meldungen erhalten.
	return sortPreviousReports(reports).slice(-MAX_PREVIOUS_REPORTS_ACCEPTED);
};

/** Zeitangabe einer Meldung für die Anzeige: „18:15 Uhr“ bzw. „18:15–19:40 Uhr“. */
const formatTimeOfDay = (report: PreviousReport): string | undefined => {
	if (!report.time) return undefined;
	return report.endTime ? `${report.time}–${report.endTime} Uhr` : `${report.time} Uhr`;
};

/**
 * Eine Zeile für die Formular-Anzeige: „03.12.2026, 18:15 Uhr · Ort“; ohne bekannte Tatzeit
 * „gemeldet am 03.12.2026 · Ort“.
 */
export const formatPreviousReportLine = (report: PreviousReport): string => {
	const date = formatIsoDateDMY(report.date);
	const timeOfDay = formatTimeOfDay(report);
	const when = timeOfDay ? `${date}, ${timeOfDay}` : `gemeldet am ${date}`;
	return report.location ? `${when} · ${report.location}` : when;
};

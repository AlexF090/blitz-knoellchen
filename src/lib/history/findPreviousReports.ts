import { parseExif } from '#lib/exif/parseExif.ts';
import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
import type { HistoryEntry } from './db';
import { sortPreviousReports, type PreviousReport } from './previousReport';

const BERLIN_DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Europe/Berlin',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** ISO-Datum (JJJJ-MM-TT) eines Zeitstempels in Berliner Zeit. */
const toBerlinIsoDate = (timestamp: number): string => {
	const parts = Object.fromEntries(
		BERLIN_DAY_FORMAT.formatToParts(timestamp).map((part) => [part.type, part.value])
	);
	return `${parts.year}-${parts.month}-${parts.day}`;
};

/** Vergleichsschlüssel eines Kennzeichens; leeres Land gilt als Deutschland. */
const toPlateKey = (licensePlate: string, country: string): string | undefined => {
	if (!licensePlate.trim()) return undefined;
	const normalizedCountry = country.trim().toUpperCase() || 'D';
	const countryKey = normalizedCountry === 'DE' ? 'D' : normalizedCountry;
	return `${countryKey}|${normalizeLicensePlate(licensePlate, normalizedCountry)}`;
};

/** Liefert die Historie-Einträge zum selben Fahrzeug; leeres Kennzeichen ergibt keine Treffer. */
export const findEntriesForVehicle = (
	entries: HistoryEntry[],
	licensePlate: string,
	country: string
): HistoryEntry[] => {
	const wanted = toPlateKey(licensePlate, country);
	if (!wanted) return [];
	return entries.filter(
		(entry) => toPlateKey(entry.licensePlate ?? '', entry.licensePlateCountry ?? '') === wanted
	);
};

type ExifReader = (photo: Blob) => Promise<{ date: string | null; time: string | null }>;

/** Frühestes Aufnahmedatum der gespeicherten Fotos; Lesefehler führen zu `undefined`. */
const readEarliestPhotoTime = async (
	photos: Blob[],
	readExif: ExifReader
): Promise<{ date: string; time: string } | undefined> => {
	const results = await Promise.all(
		photos.map((photo) => readExif(photo).catch(() => ({ date: null, time: null })))
	);
	const dated = results
		.filter((result): result is { date: string; time: string } => !!result.date && !!result.time)
		.sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
	return dated[0];
};

const resolveReport = async (
	entry: HistoryEntry,
	readExif: ExifReader
): Promise<PreviousReport> => {
	if (entry.incident) {
		const { incident } = entry;
		return {
			date: incident.date,
			time: incident.time,
			...(incident.endTime ? { endTime: incident.endTime } : {}),
			location: entry.locationAddress,
			source: 'incident'
		};
	}
	const photoTime = await readEarliestPhotoTime(entry.thumbnails, readExif);
	if (photoTime) {
		return { ...photoTime, location: entry.locationAddress, source: 'photo' };
	}
	return {
		date: toBerlinIsoDate(entry.timestamp),
		location: entry.locationAddress,
		source: 'submission'
	};
};

/** Sucht frühere Meldungen und hält die aufgelösten Zeitpunkte, solange das Objekt lebt. */
export interface PreviousReportFinder {
	/** Frühere Meldungen zum Fahrzeug, chronologisch (älteste zuerst). */
	find: (
		entries: HistoryEntry[],
		licensePlate: string,
		country: string
	) => Promise<PreviousReport[]>;
}

/**
 * Erzeugt einen Finder. Zeitpunkt der Meldung in dieser Reihenfolge: gespeicherter Vorfall,
 * EXIF-Aufnahmezeit der gespeicherten Fotos, Versandtag. EXIF wird nur für Treffer gelesen
 * und je Eintrag nur einmal.
 */
export const createPreviousReportFinder = (
	readExif: ExifReader = parseExif
): PreviousReportFinder => {
	const cache = new Map<string, Promise<PreviousReport>>();
	return {
		find: async (entries, licensePlate, country) => {
			const matches = findEntriesForVehicle(entries, licensePlate, country);
			const reports = await Promise.all(
				matches.map((entry) => {
					const cached = cache.get(entry.id);
					if (cached) return cached;
					const resolved = resolveReport(entry, readExif);
					cache.set(entry.id, resolved);
					return resolved;
				})
			);
			return sortPreviousReports(reports);
		}
	};
};

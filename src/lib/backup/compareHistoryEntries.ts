import { CITY_ID_OF_ENTRIES_WITHOUT_CITY } from '#lib/config/cities.ts';
import { describeHistoryCity } from '#lib/config/resolveCity.ts';
import { formatIsoDateDMY, formatTimeRange, formatTimestampDE } from '#lib/format/germanDate.ts';
import type { HistoryEntry } from '#lib/history/db.ts';

/** Ein Feld, in dem sich der Eintrag der App und der aus der Sicherung unterscheiden. */
export interface HistoryFieldDiff {
	label: string;
	localValue: string;
	incomingValue: string;
}

const EMPTY_VALUE = '–';

interface FieldDescriptor {
	label: string;
	read: (entry: HistoryEntry) => string;
}

const text = (value: string | undefined): string => value?.trim() || EMPTY_VALUE;

const list = (values: string[] | undefined): string =>
	values && values.length > 0 ? values.join(', ') : EMPTY_VALUE;

// Die flachen Felder stammen aus derselben Eingabe wie der Vorfall; Abweichungen dort zeigen die
// flachen Zeilen, der Vorfall ergänzt nur, was es flach nicht gibt.
const FIELDS: FieldDescriptor[] = [
	{ label: 'Gesendet am', read: (entry) => formatTimestampDE(entry.timestamp) },
	{ label: 'Name', read: (entry) => text(`${entry.firstName} ${entry.lastName}`) },
	{ label: 'Tatort', read: (entry) => text(entry.locationAddress) },
	{
		label: 'Kennzeichen',
		read: (entry) =>
			entry.licensePlate?.trim()
				? `${entry.licensePlate} (${text(entry.licensePlateCountry)})`
				: EMPTY_VALUE
	},
	{ label: 'Fahrzeugart', read: (entry) => text(entry.vehicleType) },
	{ label: 'Marke', read: (entry) => text(entry.make) },
	{ label: 'Farbe', read: (entry) => text(entry.color) },
	{ label: 'Verstöße', read: (entry) => list(entry.incidentTypeLabels) },
	{ label: 'Behinderung', read: (entry) => list(entry.impairmentLabels) },
	{ label: 'Gefährdete Personen', read: (entry) => list(entry.endangeredPersonLabels) },
	{ label: 'Hinweis zu Gefährdeten', read: (entry) => text(entry.endangeredPersonsNote) },
	{ label: 'Notizen', read: (entry) => text(entry.notes) },
	{
		label: 'Bußgeld',
		read: (entry) =>
			entry.fineEstimate ? `${entry.fineEstimate.min}–${entry.fineEstimate.max} €` : EMPTY_VALUE
	},
	{
		label: 'Bußgeldstelle',
		read: (entry) =>
			entry.incident
				? describeHistoryCity(entry.incident.cityId || CITY_ID_OF_ENTRIES_WITHOUT_CITY)
				: EMPTY_VALUE
	},
	{
		label: 'Tatzeit',
		read: (entry) =>
			entry.incident
				? `${formatIsoDateDMY(entry.incident.date)}, ${formatTimeRange(entry.incident)}`
				: EMPTY_VALUE
	},
	{ label: 'Empfänger', read: (entry) => text(entry.incident?.email.recipient) },
	{ label: 'Betreff', read: (entry) => text(entry.incident?.email.subject) },
	{ label: 'E-Mail-Text', read: (entry) => text(entry.incident?.email.body) }
];

/**
 * Bringt einen Wert in eine vergleichbare Form: Fehlende, leere Texte und leere Listen gelten als
 * gleich, die Reihenfolge der Objektschlüssel zählt nicht.
 */
const normalize = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.length > 0 ? value.map(normalize) : undefined;
	if (typeof value === 'string') return value === '' ? undefined : value;
	if (typeof value !== 'object' || value === null) return value;
	const normalized: Record<string, unknown> = {};
	const sortedEntries = Object.entries(value).sort(([first], [second]) =>
		first.localeCompare(second)
	);
	for (const [key, child] of sortedEntries) {
		const normalizedChild = normalize(child);
		if (normalizedChild !== undefined) normalized[key] = normalizedChild;
	}
	return normalized;
};

const comparableContent = ({ thumbnails, incident, ...entry }: HistoryEntry): string => {
	void thumbnails;
	const comparable = incident
		? {
				...entry,
				incident: { ...incident, cityId: incident.cityId || CITY_ID_OF_ENTRIES_WITHOUT_CITY }
			}
		: entry;
	return JSON.stringify(normalize(comparable));
};

const isSameBlob = async (first: Blob, second: Blob): Promise<boolean> => {
	if (first.type !== second.type || first.size !== second.size) return false;
	const [firstBytes, secondBytes] = await Promise.all([
		first.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
		second.arrayBuffer().then((buffer) => new Uint8Array(buffer))
	]);
	return firstBytes.every((byte, index) => byte === secondBytes[index]);
};

const isSameThumbnails = async (first: Blob[], second: Blob[]): Promise<boolean> => {
	if (first.length !== second.length) return false;
	const results = await Promise.all(first.map((blob, index) => isSameBlob(blob, second[index])));
	return results.every(Boolean);
};

const describePhotoCount = (count: number): string => `${count} ${count === 1 ? 'Foto' : 'Fotos'}`;

/**
 * Listet die Felder, in denen sich zwei Einträge unterscheiden; eine leere Liste heißt gleich.
 * Abweichungen in Angaben ohne eigene Zeile (z. B. GPS-Position) erscheinen als „Weitere
 * Angaben“, damit kein abweichender Eintrag ohne Zeile bleibt.
 */
export const diffHistoryEntries = async (
	local: HistoryEntry,
	incoming: HistoryEntry
): Promise<HistoryFieldDiff[]> => {
	const differences: HistoryFieldDiff[] = [];
	for (const field of FIELDS) {
		const localValue = field.read(local);
		const incomingValue = field.read(incoming);
		if (localValue !== incomingValue)
			differences.push({ label: field.label, localValue, incomingValue });
	}
	if (!(await isSameThumbnails(local.thumbnails, incoming.thumbnails))) {
		const sameCount = local.thumbnails.length === incoming.thumbnails.length;
		differences.push({
			label: 'Fotos',
			localValue: describePhotoCount(local.thumbnails.length),
			incomingValue: sameCount
				? `${describePhotoCount(incoming.thumbnails.length)}, andere Bilder`
				: describePhotoCount(incoming.thumbnails.length)
		});
	}
	if (differences.length === 0 && comparableContent(local) !== comparableContent(incoming)) {
		differences.push({
			label: 'Weitere Angaben',
			localValue: 'Stand der App',
			incomingValue: 'abweichend'
		});
	}
	return differences;
};

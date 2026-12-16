import type { IncidentType } from '#lib/config/cities.ts';
import {
	ENDANGERED_PERSON_OPTIONS,
	IMPAIRMENT_OPTIONS,
	resolveImpactOptions
} from '#lib/config/impactOptions.ts';
import { formatIsoDateDMY, formatTimeRange } from '#lib/format/germanDate.ts';
import { formatAddress } from '#lib/geocode/formatAddress.ts';
import { estimateFees } from '#lib/fines/estimateFees.ts';
import { formatFineBreakdown } from '#lib/fines/formatFees.ts';
import { estimateVehicleFine } from '#lib/fines/estimateVehicleFine.ts';
import { effectiveEndangeredPersonsNote } from '#lib/validation/formSchema.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';

/** Zeilen für Bußgeld, Gebühren samt Auslagen und Gesamtbetrag; leer ohne gewählten Verstoß. */
const buildFineRows = (vehicle: VehicleEntry, incidentTypes: IncidentType[]): SummaryRow[] => {
	const estimate = estimateFees(estimateVehicleFine(vehicle, incidentTypes));
	if (!estimate) return [];
	const breakdown = formatFineBreakdown(estimate);
	return [
		{ label: 'Geschätztes Bußgeld', value: breakdown.fine },
		{ label: 'Gebühren und Auslagen', value: breakdown.fees },
		{ label: 'Geschätzt insgesamt', value: `${breakdown.total} (ohne Gewähr)` }
	];
};

/** Eine Beschriftung/Wert-Zeile der Fahrzeug-Zusammenfassung. */
export interface SummaryRow {
	label: string;
	value: string;
}

interface BuildVehicleSummaryRowsOptions {
	// s. VehicleBlock.svelte, zwei <dl>-Blöcke mit identischer Semantik.
	includeEmpty: boolean;
}

/**
 * Baut die Übersichtszeilen einer Fahrzeug-Karte.
 *
 * @param includeEmpty `true` zeigt jede Zeile mit „—"-Fallback (eingeklappte Karte), `false`
 * blendet leere Zeilen ganz aus (Lösch-Dialog).
 */
export const buildVehicleSummaryRows = (
	vehicle: VehicleEntry,
	incidentTypes: IncidentType[],
	{ includeEmpty }: BuildVehicleSummaryRowsOptions
): SummaryRow[] => {
	const address = vehicle.locationStreet
		? formatAddress({
				street: vehicle.locationStreet,
				houseNumber: vehicle.locationHouseNumber,
				postcode: vehicle.locationPostcode,
				city: vehicle.locationCity
			})
		: [vehicle.locationPostcode, vehicle.locationCity].filter(Boolean).join(' ');
	const vehicleDescription = includeEmpty
		? `${vehicle.vehicleType || '—'} · ${vehicle.make} · ${vehicle.color || '—'}`
		: vehicle.vehicleType || vehicle.make || vehicle.color
			? [vehicle.vehicleType, vehicle.make, vehicle.color].filter(Boolean).join(' · ')
			: '';
	const incidentLabels = incidentTypes
		.filter((type) => vehicle.incidentTypeIds.includes(type.id))
		.map((type) => type.label)
		.join(', ');
	const dateTime = vehicle.date
		? vehicle.time
			? `${formatIsoDateDMY(vehicle.date)}, ${formatTimeRange(vehicle)} Uhr`
			: formatIsoDateDMY(vehicle.date)
		: vehicle.time
			? `${formatTimeRange(vehicle)} Uhr`
			: '';

	const rows: SummaryRow[] = [];
	const push = (label: string, value: string) => {
		if (value || includeEmpty) rows.push({ label, value: value || '—' });
	};
	push('Kennzeichen', vehicle.licensePlate);
	push('Fahrzeug', vehicleDescription);
	push('Tatort', address);
	push('Datum / Uhrzeit', dateTime);
	push('Art des Verstoßes', incidentLabels);
	// Optionale Zeilen erscheinen auch bei includeEmpty nur mit Inhalt, ohne „—"-Platzhalter.
	const impairmentLabels = resolveImpactOptions(IMPAIRMENT_OPTIONS, vehicle.impairmentIds).map(
		(option) => option.label
	);
	if (impairmentLabels.length > 0)
		rows.push({ label: 'Ausmaß der Behinderung', value: impairmentLabels.join(', ') });
	const endangeredPersonLabels = resolveImpactOptions(
		ENDANGERED_PERSON_OPTIONS,
		vehicle.endangeredPersonIds
	).map((option) => option.label);
	const endangeredPersons = [
		endangeredPersonLabels.join(', '),
		effectiveEndangeredPersonsNote(vehicle)
	]
		.filter(Boolean)
		.join(' – ');
	if (endangeredPersons) rows.push({ label: 'Gefährdete Personen', value: endangeredPersons });
	if (vehicle.notes) rows.push({ label: 'Weitere Angaben', value: vehicle.notes });

	return rows;
};

/** Wählt Zeilen der Fahrzeug-Zusammenfassung in der Reihenfolge von `labels` aus. */
const pickSummaryRows = (rows: SummaryRow[], labels: string[]): SummaryRow[] =>
	labels.flatMap((label) => rows.filter((row) => row.label === label));

const formatPhotoCount = (count: number): string => (count === 1 ? '1 Foto' : `${count} Fotos`);

/** Kurzfassung eines Fahrzeugs für die Rückfrage vor dem Absenden. */
// Nur was man vor dem Absenden gegenprüfen muss, damit die Rückfrage kurz bleibt.
export const buildSubmitSummaryRows = (
	vehicle: VehicleEntry,
	incidentTypes: IncidentType[]
): SummaryRow[] => [
	...pickSummaryRows(buildVehicleSummaryRows(vehicle, incidentTypes, { includeEmpty: false }), [
		'Kennzeichen',
		'Tatort',
		'Datum / Uhrzeit',
		'Art des Verstoßes'
	]),
	...buildFineRows(vehicle, incidentTypes),
	{ label: 'Fotos', value: formatPhotoCount(vehicle.photoIds.length) }
];

/** Tatort und Tatzeit für die Kompaktzeile des zugeklappten Abschnitts „Tatort“. */
export interface LocationSummary {
	address: SummaryRow;
	dateTime: SummaryRow;
}

/** Fasst Tatort und Tatzeit zusammen; fehlende Angaben stehen als „—“. */
export const buildLocationSummary = (vehicle: VehicleEntry): LocationSummary => {
	const rows = buildVehicleSummaryRows(vehicle, [], { includeEmpty: true });
	const findRow = (label: string): SummaryRow =>
		rows.find((row) => row.label === label) ?? { label, value: '—' };
	return { address: findRow('Tatort'), dateTime: findRow('Datum / Uhrzeit') };
};

/** Zeilen für den zugeklappten Abschnitt „Fahrzeug“. */
export const buildVehicleDetailsSummaryRows = (vehicle: VehicleEntry): SummaryRow[] =>
	pickSummaryRows(buildVehicleSummaryRows(vehicle, [], { includeEmpty: true }), [
		'Kennzeichen',
		'Fahrzeug'
	]);

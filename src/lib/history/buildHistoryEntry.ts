import type { IncidentType } from '#lib/config/cities.ts';
import {
	ENDANGERED_PERSON_OPTIONS,
	IMPAIRMENT_OPTIONS,
	resolveImpactOptions
} from '#lib/config/impactOptions.ts';
import { estimateVehicleFine } from '#lib/fines/estimateVehicleFine.ts';
import { formatAddress } from '#lib/geocode/formatAddress.ts';
import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import type { HistoryEntry, HistoryIncident, HistorySentEmail } from './db';

/** Rohdaten einer gerade versendeten Anzeige. */
export interface BuildHistoryEntryInput {
	// id/timestamp als Parameter statt intern per crypto.randomUUID()/Date.now() erzeugt — hält
	// die Funktion rein und ohne Mocking testbar.
	id: string;
	timestamp: number;
	firstName: string;
	lastName: string;
	vehicle: VehicleEntry;
	incidentTypes: IncidentType[];
	photos: PhotoEntry[];
	/** Die tatsächlich versendete E-Mail; ohne sie bleibt der Eintrag ohne `incident`. */
	sentEmail?: HistorySentEmail;
}

/** Verdichtet eine versendete Anzeige zu dem in der Historie gespeicherten Eintrag. */
export const buildHistoryEntry = ({
	id,
	timestamp,
	firstName,
	lastName,
	vehicle,
	incidentTypes,
	photos,
	sentEmail
}: BuildHistoryEntryInput): HistoryEntry => {
	const fineEstimate = estimateVehicleFine(vehicle, incidentTypes);
	const impairments = resolveImpactOptions(IMPAIRMENT_OPTIONS, vehicle.impairmentIds);
	const endangeredPersons = resolveImpactOptions(
		ENDANGERED_PERSON_OPTIONS,
		vehicle.endangeredPersonIds
	);
	const firstPhotoGps = photos[0]?.gps;
	const incident: HistoryIncident | undefined = sentEmail && {
		timeMode: vehicle.timeMode,
		date: vehicle.date,
		time: vehicle.time,
		// Ein Halteverstoß hat keine Endzeit, auch wenn das Feld noch einen Rest vom Umschalten trägt.
		...(vehicle.timeMode === 'parkverstoss' && vehicle.endTime ? { endTime: vehicle.endTime } : {}),
		location: {
			street: vehicle.locationStreet,
			...(vehicle.locationHouseNumber ? { houseNumber: vehicle.locationHouseNumber } : {}),
			postcode: vehicle.locationPostcode,
			city: vehicle.locationCity,
			// Kopie statt Referenz: Die Foto-Position ist ein reaktiver Proxy, den IndexedDB nicht klonen kann.
			...(firstPhotoGps ? { gps: { lat: firstPhotoGps.lat, lon: firstPhotoGps.lon } } : {})
		},
		licensePlateCountry: vehicle.licensePlateCountry,
		licensePlate: normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry),
		vehicleType: vehicle.vehicleType,
		make: vehicle.make,
		color: vehicle.color,
		incidentTypeIds: incidentTypes.map((type) => type.id),
		incidentTypeLabels: incidentTypes.map((type) => type.label),
		impairmentIds: impairments.map((option) => option.id),
		impairmentLabels: impairments.map((option) => option.label),
		endangeredPersonIds: endangeredPersons.map((option) => option.id),
		endangeredPersonLabels: endangeredPersons.map((option) => option.label),
		...(vehicle.notes ? { notes: vehicle.notes } : {}),
		...(vehicle.endangeredPersonsNote
			? { endangeredPersonsNote: vehicle.endangeredPersonsNote }
			: {}),
		mentionPreviousReports: vehicle.mentionPreviousReports === true,
		email: sentEmail
	};
	return {
		id,
		timestamp,
		firstName,
		lastName,
		locationAddress: formatAddress({
			street: vehicle.locationStreet,
			houseNumber: vehicle.locationHouseNumber,
			postcode: vehicle.locationPostcode,
			city: vehicle.locationCity
		}),
		incidentTypeLabels: incidentTypes.map((type) => type.label),
		licensePlate: normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry),
		licensePlateCountry: vehicle.licensePlateCountry,
		vehicleType: vehicle.vehicleType,
		make: vehicle.make,
		color: vehicle.color,
		notes: vehicle.notes,
		impairmentLabels: resolveImpactOptions(IMPAIRMENT_OPTIONS, vehicle.impairmentIds).map(
			(option) => option.label
		),
		endangeredPersonLabels: resolveImpactOptions(
			ENDANGERED_PERSON_OPTIONS,
			vehicle.endangeredPersonIds
		).map((option) => option.label),
		endangeredPersonsNote: vehicle.endangeredPersonsNote,
		...(fineEstimate ? { fineEstimate } : {}),
		...(incident ? { incident } : {}),
		thumbnails: photos.map((photo) => photo.blob)
	};
};

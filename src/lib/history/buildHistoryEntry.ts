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
import type { HistoryEntry } from './db';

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
}

/** Verdichtet eine versendete Anzeige zu dem in der Historie gespeicherten Eintrag. */
export const buildHistoryEntry = ({
	id,
	timestamp,
	firstName,
	lastName,
	vehicle,
	incidentTypes,
	photos
}: BuildHistoryEntryInput): HistoryEntry => {
	const fineEstimate = estimateVehicleFine(vehicle, incidentTypes);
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
		thumbnails: photos.map((photo) => photo.blob)
	};
};

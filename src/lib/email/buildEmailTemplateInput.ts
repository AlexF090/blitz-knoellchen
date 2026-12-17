import { INCIDENT_TYPES } from '#lib/config/cities.ts';
import type { City, EmailTemplateInput, IncidentType } from '#lib/config/cities.ts';
import {
	ENDANGERED_PERSON_OPTIONS,
	IMPAIRMENT_OPTIONS,
	resolveImpactOptions
} from '#lib/config/impactOptions.ts';
import type { PreviousReport } from '#lib/history/previousReport.ts';
import { applyTimeModeWording } from '#lib/email/timeModeWording.ts';
import { findCatalogNumber } from '#lib/fines/estimateFine.ts';
import { vehicleFineCircumstances } from '#lib/fines/estimateVehicleFine.ts';
import {
	effectiveEndangeredPersonsNote,
	normalizeLicensePlate
} from '#lib/validation/formSchema.ts';
import type { ProfileFields, VehicleEntry } from '#lib/validation/formSchema.ts';

/** Bausteine einer Anzeige: Melderprofil, Fahrzeug und dessen Position in der Gesamtmeldung. */
export interface BuildEmailTemplateInputOptions {
	profile: Pick<
		ProfileFields,
		| 'firstName'
		| 'lastName'
		| 'addressStreet'
		| 'addressPostcode'
		| 'addressCity'
		| 'email'
		| 'phone'
	>;
	vehicle: VehicleEntry;
	incidentTypes: Pick<IncidentType, 'label' | 'emailLabel' | 'description' | 'fines'>[];
	photoCount: number;
	vehicleIndex: number;
	vehicleTotal: number;
	/** Frühere Meldungen, die in der E-Mail genannt werden sollen; leer = nicht erwähnen. */
	previousReports?: PreviousReport[];
	/** Zuständige Stadt; ihre Belehrung (sofern vorhanden) steht in der E-Mail. */
	city: City;
}

/** Flacht Profil- und Fahrzeugdaten zu der von der E-Mail-Vorlage erwarteten Struktur ab. */
export const buildEmailTemplateInput = (
	options: BuildEmailTemplateInputOptions
): EmailTemplateInput => {
	const circumstances = vehicleFineCircumstances(options.vehicle);
	return {
		firstName: options.profile.firstName,
		lastName: options.profile.lastName,
		addressStreet: options.profile.addressStreet,
		addressPostcode: options.profile.addressPostcode,
		addressCity: options.profile.addressCity,
		email: options.profile.email,
		phone: options.profile.phone,
		date: options.vehicle.date,
		time: options.vehicle.time,
		endTime: options.vehicle.endTime,
		locationStreet: options.vehicle.locationStreet,
		locationHouseNumber: options.vehicle.locationHouseNumber,
		locationPostcode: options.vehicle.locationPostcode,
		locationCity: options.vehicle.locationCity,
		incidentTypes: options.incidentTypes.map((t) => ({
			label: applyTimeModeWording(t.emailLabel ?? t.label, options.vehicle.timeMode),
			description: applyTimeModeWording(t.description, options.vehicle.timeMode),
			catalogNumber: findCatalogNumber(t.fines, circumstances)
		})),
		// Hier statt im Aufrufer: Client (Historie) und Server bauen den Text so aus derselben Quelle.
		licensePlate: normalizeLicensePlate(
			options.vehicle.licensePlate,
			options.vehicle.licensePlateCountry
		),
		licensePlateCountry: options.vehicle.licensePlateCountry,
		vehicleType: options.vehicle.vehicleType,
		make: options.vehicle.make,
		color: options.vehicle.color,
		notes: options.vehicle.notes,
		impairments: resolveImpactOptions(IMPAIRMENT_OPTIONS, options.vehicle.impairmentIds).map(
			(option) => option.emailText
		),
		endangeredPersons: resolveImpactOptions(
			ENDANGERED_PERSON_OPTIONS,
			options.vehicle.endangeredPersonIds
		).map((option) => option.emailText),
		endangeredPersonsNote: effectiveEndangeredPersonsNote(options.vehicle),
		previousReports: options.previousReports,
		legalDeclaration: options.city.legalDeclaration,
		photoCount: options.photoCount,
		vehicleIndex: options.vehicleIndex,
		vehicleTotal: options.vehicleTotal
	};
};

/** Löst die am Fahrzeug gespeicherten Verstoßart-Ids zu den auswählbaren Verstoßarten auf. */
export const resolveVehicleIncidentTypes = (vehicle: VehicleEntry): IncidentType[] =>
	INCIDENT_TYPES.filter((type) => vehicle.incidentTypeIds.includes(type.id));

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
	opts: BuildEmailTemplateInputOptions
): EmailTemplateInput => {
	const circumstances = vehicleFineCircumstances(opts.vehicle);
	return {
		firstName: opts.profile.firstName,
		lastName: opts.profile.lastName,
		addressStreet: opts.profile.addressStreet,
		addressPostcode: opts.profile.addressPostcode,
		addressCity: opts.profile.addressCity,
		email: opts.profile.email,
		phone: opts.profile.phone,
		date: opts.vehicle.date,
		time: opts.vehicle.time,
		endTime: opts.vehicle.endTime,
		locationStreet: opts.vehicle.locationStreet,
		locationHouseNumber: opts.vehicle.locationHouseNumber,
		locationPostcode: opts.vehicle.locationPostcode,
		locationCity: opts.vehicle.locationCity,
		incidentTypes: opts.incidentTypes.map((t) => ({
			label: applyTimeModeWording(t.emailLabel ?? t.label, opts.vehicle.timeMode),
			description: applyTimeModeWording(t.description, opts.vehicle.timeMode),
			catalogNumber: findCatalogNumber(t.fines, circumstances)
		})),
		// Hier statt im Aufrufer: Client (Historie) und Server bauen den Text so aus derselben Quelle.
		licensePlate: normalizeLicensePlate(
			opts.vehicle.licensePlate,
			opts.vehicle.licensePlateCountry
		),
		licensePlateCountry: opts.vehicle.licensePlateCountry,
		vehicleType: opts.vehicle.vehicleType,
		make: opts.vehicle.make,
		color: opts.vehicle.color,
		notes: opts.vehicle.notes,
		impairments: resolveImpactOptions(IMPAIRMENT_OPTIONS, opts.vehicle.impairmentIds).map(
			(option) => option.emailText
		),
		endangeredPersons: resolveImpactOptions(
			ENDANGERED_PERSON_OPTIONS,
			opts.vehicle.endangeredPersonIds
		).map((option) => option.emailText),
		endangeredPersonsNote: effectiveEndangeredPersonsNote(opts.vehicle),
		previousReports: opts.previousReports,
		legalDeclaration: opts.city.legalDeclaration,
		photoCount: opts.photoCount,
		vehicleIndex: opts.vehicleIndex,
		vehicleTotal: opts.vehicleTotal
	};
};

/** Löst die am Fahrzeug gespeicherten Verstoßart-Ids zu den auswählbaren Verstoßarten auf. */
export const resolveVehicleIncidentTypes = (vehicle: VehicleEntry): IncidentType[] =>
	INCIDENT_TYPES.filter((type) => vehicle.incidentTypeIds.includes(type.id));

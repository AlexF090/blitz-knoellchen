import type { ReportFormData, VehicleEntry } from './formSchema';

/**
 * Erzeugt ein leeres Fahrzeug mit den Formular-Defaults (Nationalitätszeichen „D",
 * Halteverstoß). Die Marke startet leer, damit sie bewusst gewählt wird.
 */
export const createEmptyVehicle = (id: string = crypto.randomUUID()): VehicleEntry => ({
	id,
	photoIds: [],
	licensePlate: '',
	licensePlateCountry: 'D',
	vehicleType: '',
	make: '',
	color: '',
	incidentTypeIds: [],
	notes: '',
	impairmentIds: [],
	endangeredPersonIds: [],
	endangeredPersonsNote: '',
	date: '',
	time: '',
	timeMode: 'halteverstoss',
	locationStreet: '',
	locationHouseNumber: '',
	locationPostcode: '',
	locationCity: '',
	mentionPreviousReports: false
});

/** Erzeugt ein leeres Anzeigen-Formular, noch ohne Fahrzeuge und Fotos. */
export const createEmptyForm = (): ReportFormData => ({
	firstName: '',
	lastName: '',
	addressStreet: '',
	addressPostcode: '',
	addressCity: '',
	email: '',
	phone: '',
	photos: [],
	vehicles: [],
	legalDeclarationConfirmed: false
});

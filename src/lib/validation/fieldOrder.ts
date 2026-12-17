import type { FormErrors, VehicleErrors } from './formSchema';

// Beide Listen folgen der visuellen Reihenfolge des Formulars von oben nach unten und
// entscheiden dadurch, welcher von mehreren gleichzeitigen Fehlern zuerst fokussiert wird.
export const PROFILE_FIELD_ORDER: (keyof FormErrors)[] = [
	'firstName',
	'lastName',
	'addressStreet',
	'addressPostcode',
	'addressCity',
	'email'
];

const VEHICLE_FIELD_ORDER: (keyof VehicleErrors)[] = [
	'photoIds',
	'timeMode',
	'date',
	'time',
	'endTime',
	'locationStreet',
	'locationPostcode',
	'locationCity',
	'cityId',
	'licensePlateCountry',
	'licensePlate',
	'vehicleType',
	'make',
	'color',
	'incidentTypeIds',
	'impairmentIds',
	'endangeredPersonIds',
	'endangeredPersonsNote',
	'notes'
];

/** Id der Checkbox, mit der der Melder die Belehrung einer Stadt bestätigt. */
export const LEGAL_DECLARATION_ELEMENT_ID = 'legalDeclarationConfirmed';

/** Id des Elements, das einen Vorfall umschließt; Sprungziel, wenn ein Feld fehlt. */
export const vehicleBlockElementId = (vehicleId: string): string => `vehicle-block-${vehicleId}`;

/** Wohin bei einem Validierungsfehler gescrollt und fokussiert werden soll. */
export type ErrorTarget =
	| { type: 'photos' }
	| { type: 'profileField'; elementId: string }
	// Ein Feld des ganzen Formulars unter den Vorfällen, z. B. die Bestätigung der Belehrung.
	| { type: 'formField'; elementId: string }
	// photoIds hat kein einzelnes fokussierbares Eingabefeld (Foto-Grid) — blockElementId ist der
	// Scroll-Fallback, wenn fieldElementId im DOM nicht existiert (der Aufrufer entscheidet das, da
	// nur er das DOM kennt). Checkbox-Gruppen und der Zeitmodus fokussieren ihr Fieldset.
	| { type: 'vehicleField'; fieldElementId: string; blockElementId: string };

/** Ermittelt den in der Formularreihenfolge obersten Fehler, oder `null`, wenn es keinen gibt. */
export const findFirstErrorTarget = (
	formErrors: FormErrors,
	vehicleIds: string[]
): ErrorTarget | null => {
	if (formErrors.photos) return { type: 'photos' };

	const profileField = PROFILE_FIELD_ORDER.find((field) => formErrors[field]);
	if (profileField) return { type: 'profileField', elementId: profileField };

	for (const [index, vehicleErrors] of (formErrors.vehicles ?? []).entries()) {
		const field = VEHICLE_FIELD_ORDER.find((f) => vehicleErrors[f]);
		if (!field) continue;
		const vehicleId = vehicleIds[index];
		// Fehlerliste und Fahrzeugliste sind auseinandergelaufen — ohne id lässt sich kein
		// Element adressieren, also lieber gar nicht springen als an die falsche Stelle.
		if (!vehicleId) return null;
		return {
			type: 'vehicleField',
			fieldElementId: `${field}-${vehicleId}`,
			blockElementId: vehicleBlockElementId(vehicleId)
		};
	}

	if (formErrors.legalDeclarationConfirmed) {
		return { type: 'formField', elementId: LEGAL_DECLARATION_ELEMENT_ID };
	}

	return null;
};

/** Ein fehlendes oder fehlerhaftes Feld eines Fahrzeugs samt Id seines Eingabefelds. */
export interface VehicleFieldIssue {
	message: string;
	elementId: string;
}

/**
 * Listet die Fehler eines Fahrzeugs in Formularreihenfolge mit dem Sprungziel ihres Felds. Die Id
 * folgt dem Muster `<feld>-<fahrzeug-id>`; für `photoIds` existiert kein solches Element, dann
 * entscheidet der Aufrufer über den Ersatz (z. B. den Fahrzeugblock).
 */
export const listVehicleFieldIssues = (
	vehicleErrors: VehicleErrors,
	vehicleId: string
): VehicleFieldIssue[] =>
	VEHICLE_FIELD_ORDER.flatMap((field) => {
		const message = vehicleErrors[field];
		return message ? [{ message, elementId: `${field}-${vehicleId}` }] : [];
	});

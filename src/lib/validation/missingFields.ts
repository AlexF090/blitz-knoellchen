import { PROFILE_FIELD_ORDER, listVehicleFieldIssues, type ErrorTarget } from './fieldOrder.ts';
import type { FormErrors } from './formSchema.ts';

/** Eine fehlende oder fehlerhafte Angabe des Formulars mit ihrem Sprungziel. */
export interface FormIssue {
	message: string;
	target: ErrorTarget;
}

/**
 * Listet alle Fehler des Formulars in der Reihenfolge, in der sie auf der Seite stehen: Fotos,
 * Angaben der meldenden Person, dann jedes Fahrzeug. Bei mehreren Fahrzeugen nennt jede Meldung
 * ihren Vorfall, damit sie in der Fehlerübersicht eindeutig bleibt.
 */
export const listFormIssues = (formErrors: FormErrors, vehicleIds: string[]): FormIssue[] => {
	const issues: FormIssue[] = [];
	if (formErrors.photos) issues.push({ message: formErrors.photos, target: { type: 'photos' } });

	for (const field of PROFILE_FIELD_ORDER) {
		const message = formErrors[field];
		if (typeof message === 'string' && message) {
			issues.push({ message, target: { type: 'profileField', elementId: field } });
		}
	}

	for (const [index, vehicleErrors] of (formErrors.vehicles ?? []).entries()) {
		const vehicleId = vehicleIds[index];
		// Ohne id lässt sich kein Element adressieren; die Meldung bliebe ohne Sprungziel.
		if (!vehicleId) continue;
		const prefix = vehicleIds.length > 1 ? `Vorfall ${index + 1}: ` : '';
		for (const issue of listVehicleFieldIssues(vehicleErrors, vehicleId)) {
			issues.push({
				message: `${prefix}${issue.message}`,
				target: {
					type: 'vehicleField',
					fieldElementId: issue.elementId,
					blockElementId: `vehicle-block-${vehicleId}`
				}
			});
		}
	}
	return issues;
};

/** Kurztext für die Aktionsleiste, z. B. „3 Angaben fehlen“. */
export const formatMissingCount = (count: number): string =>
	count === 1 ? '1 Angabe fehlt' : `${count} Angaben fehlen`;

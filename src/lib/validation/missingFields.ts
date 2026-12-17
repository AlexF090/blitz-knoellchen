import {
	LEGAL_DECLARATION_ELEMENT_ID,
	PROFILE_FIELD_ORDER,
	listVehicleFieldIssues,
	vehicleBlockElementId,
	type ErrorTarget
} from './fieldOrder.ts';
import {
	findRequiredLegalDeclarations,
	type CityResolutionFields
} from '#lib/config/resolveCity.ts';
import type { FormErrors, VehicleEntry } from './formSchema.ts';

/** Eine fehlende oder fehlerhafte Angabe des Formulars mit ihrem Sprungziel. */
export interface FormIssue {
	message: string;
	target: ErrorTarget;
}

/**
 * Listet alle Fehler des Formulars in der Reihenfolge, in der sie auf der Seite stehen: Fotos,
 * Angaben der meldenden Person, jedes Fahrzeug, zuletzt die Belehrung. Bei mehreren Fahrzeugen
 * nennt jede Meldung ihren Vorfall, damit sie in der Statuszeile eindeutig bleibt.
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
					blockElementId: vehicleBlockElementId(vehicleId)
				}
			});
		}
	}

	// Die Bestätigung steht unter den Vorfällen, also auch in der Liste danach.
	if (formErrors.legalDeclarationConfirmed) {
		issues.push({
			message: formErrors.legalDeclarationConfirmed,
			target: { type: 'formField', elementId: LEGAL_DECLARATION_ELEMENT_ID }
		});
	}
	return issues;
};

/**
 * Verlangt mindestens ein geprüfter Vorfall eine Belehrung? Nur dann mahnt das Formular sie an;
 * ein Vorfall, der erst nach dem Absende-Versuch hinzukam, startet auch hier ohne Warnung.
 */
export const isLegalDeclarationChecked = (
	vehicles: (CityResolutionFields & { id: string })[],
	checkedVehicleIds: ReadonlySet<string>
): boolean =>
	vehicles.some(
		(vehicle) =>
			checkedVehicleIds.has(vehicle.id) && findRequiredLegalDeclarations([vehicle]).length > 0
	);

/**
 * Die Angaben, die das Formular nach einem Absende-Versuch anmahnt: alle außer denen von Vorfällen,
 * die erst nach dem Versuch entstanden sind, und der Belehrung, solange kein geprüfter Vorfall sie
 * verlangt. Ein frisch hinzugekommener Vorfall startet so ohne Warnungen.
 */
export const selectCheckedIssues = (
	issues: FormIssue[],
	vehicles: (CityResolutionFields & { id: string })[],
	checkedVehicleIds: ReadonlySet<string>
): FormIssue[] => {
	const checkedBlockIds = new Set([...checkedVehicleIds].map(vehicleBlockElementId));
	const legalDeclarationChecked = isLegalDeclarationChecked(vehicles, checkedVehicleIds);
	return issues.filter(({ target }) => {
		if (target.type === 'vehicleField') return checkedBlockIds.has(target.blockElementId);
		if (target.type === 'formField' && target.elementId === LEGAL_DECLARATION_ELEMENT_ID) {
			return legalDeclarationChecked;
		}
		return true;
	});
};

/**
 * Beschränkt die Fehler der Fahrzeuge auf geprüfte Vorfälle, damit ein nach dem Absende-Versuch
 * hinzugekommener Vorfall auch in seinen Feldern ohne Fehlermeldungen bleibt.
 */
export const keepCheckedVehicleErrors = (
	formErrors: FormErrors,
	vehicleIds: string[],
	checkedVehicleIds: ReadonlySet<string>
): FormErrors => ({
	...formErrors,
	vehicles: formErrors.vehicles?.map((vehicleErrors, index) =>
		checkedVehicleIds.has(vehicleIds[index] ?? '') ? vehicleErrors : {}
	)
});

/** Kurztext für die Aktionsleiste, z. B. „3 Angaben fehlen“. */
export const formatMissingCount = (count: number): string =>
	count === 1 ? '1 Angabe fehlt' : `${count} Angaben fehlen`;

/** Kurzform für eine Zeile der Vorfall-Übersicht, z. B. „2 fehlen“. */
export const formatMissingCountShort = (count: number): string =>
	count === 1 ? '1 fehlt' : `${count} fehlen`;

/** Stand eines Vorfalls für die Übersicht in der Desktop-Zusammenfassung. */
export interface VehicleOverviewEntry {
	vehicleId: string;
	licensePlate: string;
	missingCount: number;
	/** Erste fehlende Angabe des Vorfalls; fehlt, wenn er vollständig ist. */
	firstIssue?: ErrorTarget;
	/**
	 * Bestand der Vorfall schon beim letzten Absende-Versuch? Nur dann nennt die Übersicht seine
	 * Lücken und springt zu ihnen; ein später hinzugekommener startet ohne Warnungen.
	 */
	isChecked: boolean;
}

/** Fasst je Vorfall Kennzeichen und Zahl der fehlenden Angaben zusammen, in Seitenreihenfolge. */
export const listVehicleOverview = (
	formErrors: FormErrors,
	vehicles: Pick<VehicleEntry, 'id' | 'licensePlate'>[],
	checkedVehicleIds: ReadonlySet<string>
): VehicleOverviewEntry[] =>
	vehicles.map((vehicle, index) => {
		const issues = listVehicleFieldIssues(formErrors.vehicles?.[index] ?? {}, vehicle.id);
		const [first] = issues;
		return {
			vehicleId: vehicle.id,
			licensePlate: vehicle.licensePlate.trim(),
			missingCount: issues.length,
			firstIssue: first && {
				type: 'vehicleField',
				fieldElementId: first.elementId,
				blockElementId: vehicleBlockElementId(vehicle.id)
			},
			isChecked: checkedVehicleIds.has(vehicle.id)
		};
	});

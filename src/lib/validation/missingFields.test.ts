import { describe, expect, it } from 'vitest';
import { createEmptyVehicle } from './emptyForm.ts';
import { findFirstErrorTarget } from './fieldOrder.ts';
import { validateReportForm, type ReportFormData } from './formSchema.ts';
import { formatMissingCount, listFormIssues } from './missingFields.ts';

describe('listFormIssues', () => {
	it('ist ohne Fehler leer', () => {
		expect(listFormIssues({}, ['v'])).toEqual([]);
	});

	it('ordnet Fotos, Profil und Fahrzeuge wie auf der Seite', () => {
		const issues = listFormIssues(
			{
				vehicles: [{ color: 'Farbe fehlt' }],
				email: 'E-Mail fehlt',
				photos: 'Foto fehlt',
				firstName: 'Vorname fehlt'
			},
			['v']
		);
		expect(issues.map((issue) => issue.message)).toEqual([
			'Foto fehlt',
			'Vorname fehlt',
			'E-Mail fehlt',
			'Farbe fehlt'
		]);
		expect(issues[3].target).toEqual({
			type: 'vehicleField',
			fieldElementId: 'color-v',
			blockElementId: 'vehicle-block-v'
		});
	});

	it('nennt bei mehreren Fahrzeugen den Vorfall', () => {
		const issues = listFormIssues({ vehicles: [{}, { make: 'Marke fehlt' }] }, ['a', 'b']);
		expect(issues).toEqual([
			{
				message: 'Vorfall 2: Marke fehlt',
				target: {
					type: 'vehicleField',
					fieldElementId: 'make-b',
					blockElementId: 'vehicle-block-b'
				}
			}
		]);
	});

	it('überspringt Fahrzeugfehler ohne passende Fahrzeug-Id', () => {
		expect(listFormIssues({ vehicles: [{ make: 'Marke fehlt' }] }, [])).toEqual([]);
	});

	it('beginnt mit demselben Ziel, auf das beim Absenden fokussiert wird', () => {
		const form = {
			firstName: '',
			lastName: 'Beispiel',
			addressStreet: 'Musterweg 7',
			addressPostcode: '50733',
			addressCity: 'Köln',
			email: 'alex@example.org',
			phone: '',
			photos: [],
			vehicles: [createEmptyVehicle('v')]
		} satisfies ReportFormData;
		const errors = validateReportForm(form);
		expect(listFormIssues(errors, ['v'])[0].target).toEqual(findFirstErrorTarget(errors, ['v']));
	});
});

describe('formatMissingCount', () => {
	it('unterscheidet Einzahl und Mehrzahl', () => {
		expect(formatMissingCount(1)).toBe('1 Angabe fehlt');
		expect(formatMissingCount(4)).toBe('4 Angaben fehlen');
	});
});

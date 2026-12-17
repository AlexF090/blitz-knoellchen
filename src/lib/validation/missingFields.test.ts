import { describe, expect, it } from 'vitest';
import { createEmptyVehicle } from './emptyForm.ts';
import { findFirstErrorTarget } from './fieldOrder.ts';
import { validateReportForm, type ReportFormData } from './formSchema.ts';
import {
	formatMissingCount,
	formatMissingCountShort,
	isLegalDeclarationChecked,
	keepCheckedVehicleErrors,
	listFormIssues,
	listVehicleOverview,
	selectCheckedIssues,
	type FormIssue
} from './missingFields.ts';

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

	it('nennt die fehlende Bestätigung der Belehrung nach den Fahrzeugen', () => {
		const issues = listFormIssues(
			{ legalDeclarationConfirmed: 'Bitte bestätige die Belehrung.', vehicles: [{ make: 'x' }] },
			['v1']
		);

		expect(issues.map((issue) => issue.target)).toEqual([
			expect.objectContaining({ type: 'vehicleField' }),
			{ type: 'formField', elementId: 'legalDeclarationConfirmed' }
		]);
		expect(issues[1].message).toBe('Bitte bestätige die Belehrung.');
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

	it('behält wortgleiche Meldungen von Profil und Tatort mit getrennten Zielen', () => {
		const issues = listFormIssues(
			{
				addressCity: 'Ort ist erforderlich.',
				vehicles: [{ locationCity: 'Ort ist erforderlich.' }]
			},
			['v']
		);
		expect(issues.map((issue) => issue.target)).toEqual([
			{ type: 'profileField', elementId: 'addressCity' },
			{ type: 'vehicleField', fieldElementId: 'locationCity-v', blockElementId: 'vehicle-block-v' }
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
			vehicles: [createEmptyVehicle('v')],
			legalDeclarationConfirmed: false
		} satisfies ReportFormData;
		const errors = validateReportForm(form);
		expect(listFormIssues(errors, ['v'])[0].target).toEqual(findFirstErrorTarget(errors, ['v']));
	});
});

const KOELN_POSTCODE = '50667';
const SIEGBURG_POSTCODE = '53721';

describe('selectCheckedIssues', () => {
	const vehicles = [
		{ id: 'old', locationPostcode: KOELN_POSTCODE },
		{ id: 'new', locationPostcode: KOELN_POSTCODE }
	];
	const issues = listFormIssues(
		{
			photos: 'Foto fehlt',
			firstName: 'Vorname fehlt',
			vehicles: [{ color: 'Farbe fehlt' }, { color: 'Farbe fehlt' }]
		},
		['old', 'new']
	);

	it('behält Profil, Fotos und geprüfte Vorfälle, lässt später entstandene weg', () => {
		expect(
			selectCheckedIssues(issues, vehicles, new Set(['old'])).map((issue) => issue.message)
		).toEqual(['Foto fehlt', 'Vorname fehlt', 'Vorfall 1: Farbe fehlt']);
	});

	it('lässt ohne geprüfte Vorfälle nur Profil und Fotos übrig', () => {
		expect(selectCheckedIssues(issues, vehicles, new Set()).map((issue) => issue.message)).toEqual([
			'Foto fehlt',
			'Vorname fehlt'
		]);
	});
});

describe('Belehrungs-Fehler nach dem Absende-Versuch', () => {
	const issues = listFormIssues(
		{ vehicles: [{ color: 'Farbe fehlt' }, {}], legalDeclarationConfirmed: 'Belehrung fehlt' },
		['koeln', 'siegburg']
	);
	const vehicles = [
		{ id: 'koeln', locationPostcode: KOELN_POSTCODE },
		{ id: 'siegburg', locationPostcode: SIEGBURG_POSTCODE }
	];

	it('zeigt ihn nicht, wenn nur ein später hinzugekommener Vorfall die Belehrung verlangt', () => {
		const checked = new Set(['koeln']);
		expect(isLegalDeclarationChecked(vehicles, checked)).toBe(false);
		expect(selectCheckedIssues(issues, vehicles, checked).map((issue) => issue.message)).toEqual([
			'Vorfall 1: Farbe fehlt'
		]);
	});

	it('zeigt ihn, sobald der Vorfall mit Belehrung geprüft ist', () => {
		const checked = new Set(['koeln', 'siegburg']);
		expect(isLegalDeclarationChecked(vehicles, checked)).toBe(true);
		expect(selectCheckedIssues(issues, vehicles, checked).map((issue) => issue.message)).toEqual([
			'Vorfall 1: Farbe fehlt',
			'Belehrung fehlt'
		]);
	});

	it('verlangt eine Belehrung nur von Fahrzeugen, deren Stadt sie verlangt', () => {
		expect(isLegalDeclarationChecked([vehicles[0]], new Set(['koeln']))).toBe(false);
	});

	it('blendet andere Formularfelder nicht aus', () => {
		const otherFormFieldIssue: FormIssue = {
			message: 'Anderes Feld fehlt',
			target: { type: 'formField', elementId: 'other-field' }
		};
		expect(
			selectCheckedIssues([otherFormFieldIssue], vehicles, new Set()).map((issue) => issue.message)
		).toEqual(['Anderes Feld fehlt']);
	});
});

describe('keepCheckedVehicleErrors', () => {
	it('leert die Fehler ungeprüfter Vorfälle und lässt den Rest unverändert', () => {
		expect(
			keepCheckedVehicleErrors(
				{ email: 'E-Mail fehlt', vehicles: [{ color: 'Farbe fehlt' }, { color: 'Farbe fehlt' }] },
				['old', 'new'],
				new Set(['old'])
			)
		).toEqual({ email: 'E-Mail fehlt', vehicles: [{ color: 'Farbe fehlt' }, {}] });
	});
});

describe('formatMissingCount', () => {
	it('unterscheidet Einzahl und Mehrzahl', () => {
		expect(formatMissingCount(1)).toBe('1 Angabe fehlt');
		expect(formatMissingCount(4)).toBe('4 Angaben fehlen');
	});
});

describe('formatMissingCountShort', () => {
	it('unterscheidet Einzahl und Mehrzahl', () => {
		expect(formatMissingCountShort(1)).toBe('1 fehlt');
		expect(formatMissingCountShort(3)).toBe('3 fehlen');
	});
});

describe('listVehicleOverview', () => {
	it('zählt die fehlenden Angaben je Vorfall und nennt die erste als Sprungziel', () => {
		const overview = listVehicleOverview(
			{ vehicles: [{ color: 'Farbe fehlt', licensePlate: 'Kennzeichen fehlt' }, {}] },
			[
				{ id: 'a', licensePlate: '' },
				{ id: 'b', licensePlate: ' K-AB 123 ' }
			],
			new Set(['a'])
		);

		expect(overview).toEqual([
			{
				vehicleId: 'a',
				licensePlate: '',
				missingCount: 2,
				firstIssue: {
					type: 'vehicleField',
					fieldElementId: 'licensePlate-a',
					blockElementId: 'vehicle-block-a'
				},
				isChecked: true
			},
			{
				vehicleId: 'b',
				licensePlate: 'K-AB 123',
				missingCount: 0,
				firstIssue: undefined,
				isChecked: false
			}
		]);
	});

	it('behandelt Fahrzeuge ohne Fehlereintrag als vollständig', () => {
		expect(listVehicleOverview({}, [{ id: 'a', licensePlate: 'K-A 1' }], new Set())).toEqual([
			{
				vehicleId: 'a',
				licensePlate: 'K-A 1',
				missingCount: 0,
				firstIssue: undefined,
				isChecked: false
			}
		]);
	});
});

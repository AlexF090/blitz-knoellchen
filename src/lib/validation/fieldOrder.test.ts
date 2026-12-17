import { describe, expect, it } from 'vitest';
import { createEmptyVehicle } from './emptyForm';
import { findFirstErrorTarget, listVehicleFieldIssues } from './fieldOrder';
import { validateVehicle } from './formSchema';

describe('findFirstErrorTarget', () => {
	it('returns null when there are no errors', () => {
		expect(findFirstErrorTarget({}, [])).toBeNull();
	});

	it('prioritizes the photos error over everything else', () => {
		const target = findFirstErrorTarget({ photos: 'Pflicht', firstName: 'Pflicht' }, ['vehicle-1']);
		expect(target).toEqual({ type: 'photos' });
	});

	it('picks the first profile field in visual order, not object key order', () => {
		const target = findFirstErrorTarget({ email: 'ungültig', firstName: 'Pflicht' }, []);
		expect(target).toEqual({ type: 'profileField', elementId: 'firstName' });
	});

	it('falls through to the first vehicle error when no profile field has an error', () => {
		const target = findFirstErrorTarget(
			{ vehicles: [{}, { licensePlate: 'Pflicht', color: 'Pflicht' }] },
			['vehicle-a', 'vehicle-b']
		);
		expect(target).toEqual({
			type: 'vehicleField',
			fieldElementId: 'licensePlate-vehicle-b',
			blockElementId: 'vehicle-block-vehicle-b'
		});
	});

	it('returns null when a vehicle error exists but the vehicle id is missing', () => {
		const target = findFirstErrorTarget({ vehicles: [{ make: 'Pflicht' }] }, []);
		expect(target).toBeNull();
	});

	it('ordnet Behinderung und gefährdete Personen nach der Verstoßart ein', () => {
		const target = findFirstErrorTarget(
			{ vehicles: [{ endangeredPersonIds: 'x', impairmentIds: 'y' }] },
			['v1']
		);
		expect(target).toMatchObject({ fieldElementId: 'impairmentIds-v1' });

		const later = findFirstErrorTarget(
			{ vehicles: [{ endangeredPersonIds: 'x', incidentTypeIds: 'y' }] },
			['v1']
		);
		expect(later).toMatchObject({ fieldElementId: 'incidentTypeIds-v1' });
	});

	it('ordnet die Bußgeldstelle nach dem Ort und vor dem Kennzeichen ein', () => {
		const target = findFirstErrorTarget(
			{ vehicles: [{ licensePlate: 'Pflicht', cityId: 'Unbekannt' }] },
			['v1']
		);
		expect(target).toEqual({
			type: 'vehicleField',
			fieldElementId: 'cityId-v1',
			blockElementId: 'vehicle-block-v1'
		});
	});

	it('springt erst nach allen Fahrzeugfehlern zur Belehrung', () => {
		const declarationOnly = findFirstErrorTarget({ legalDeclarationConfirmed: 'x' }, ['v1']);
		expect(declarationOnly).toEqual({ type: 'formField', elementId: 'legalDeclarationConfirmed' });

		const withVehicleError = findFirstErrorTarget(
			{ legalDeclarationConfirmed: 'x', vehicles: [{ make: 'Pflicht' }] },
			['v1']
		);
		expect(withVehicleError).toMatchObject({ fieldElementId: 'make-v1' });
	});

	it('ordnet den Zeitmodus vor Datum und Uhrzeit ein', () => {
		const target = findFirstErrorTarget({ vehicles: [{ date: 'x', timeMode: 'y' }] }, ['v1']);
		expect(target).toMatchObject({ fieldElementId: 'timeMode-v1' });
	});

	it('ordnet die Freitexte ans Ende, die Notiz zu gefährdeten Personen zuerst', () => {
		const target = findFirstErrorTarget(
			{ vehicles: [{ notes: 'x', endangeredPersonsNote: 'y' }] },
			['v1']
		);
		expect(target).toMatchObject({ fieldElementId: 'endangeredPersonsNote-v1' });

		const earlier = findFirstErrorTarget({ vehicles: [{ notes: 'x', endangeredPersonIds: 'y' }] }, [
			'v1'
		]);
		expect(earlier).toMatchObject({ fieldElementId: 'endangeredPersonIds-v1' });
	});
});

describe('listVehicleFieldIssues', () => {
	it('liefert die Fehler in Formularreihenfolge mit der Feld-Id', () => {
		expect(
			listVehicleFieldIssues({ color: 'Farbe fehlt', date: 'Datum fehlt' }, 'vehicle-a')
		).toEqual([
			{ message: 'Datum fehlt', elementId: 'date-vehicle-a' },
			{ message: 'Farbe fehlt', elementId: 'color-vehicle-a' }
		]);
	});

	it('führt die Fahrzeugart zwischen Kennzeichen und Marke', () => {
		const issues = listVehicleFieldIssues(
			{ make: 'Marke', vehicleType: 'Art', licensePlate: 'Kennzeichen' },
			'v'
		);
		expect(issues.map((issue) => issue.elementId)).toEqual([
			'licensePlate-v',
			'vehicleType-v',
			'make-v'
		]);
	});

	it('verliert keine Meldung eines leeren Fahrzeugs', () => {
		const errors = validateVehicle(createEmptyVehicle('v'), []);
		expect(listVehicleFieldIssues(errors, 'v')).toHaveLength(Object.keys(errors).length);
	});
});

describe('findFirstErrorTarget mit Fahrzeugart', () => {
	it('springt zur Fahrzeugart, wenn nur sie fehlt', () => {
		expect(findFirstErrorTarget({ vehicles: [{ vehicleType: 'Pflicht' }] }, ['v'])).toEqual({
			type: 'vehicleField',
			fieldElementId: 'vehicleType-v',
			blockElementId: 'vehicle-block-v'
		});
	});
});

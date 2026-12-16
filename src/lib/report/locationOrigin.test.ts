import { describe, expect, it } from 'vitest';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import { decideLocationAutoCollapse, deriveLocationOrigin } from './locationOrigin.ts';

const photo = (overrides: Partial<PhotoEntry> = {}): PhotoEntry => ({
	id: 'photo-1',
	blob: new Blob(),
	fileName: 'foto.jpg',
	gps: { lat: 50.95, lon: 6.96 },
	date: '2026-12-16',
	time: '08:42',
	resolvedAddress: {
		street: 'Neusser Straße',
		houseNumber: '112',
		postcode: '50733',
		city: 'Köln'
	},
	...overrides
});

const vehicleFromPhoto = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	...createEmptyVehicle('vehicle-1'),
	photoIds: ['photo-1'],
	date: '2026-12-16',
	time: '08:42',
	locationStreet: 'Neusser Straße',
	locationHouseNumber: '112',
	locationPostcode: '50733',
	locationCity: 'Köln',
	...overrides
});

describe('deriveLocationOrigin', () => {
	it('erkennt Zeitpunkt und Adresse aus dem Foto', () => {
		expect(deriveLocationOrigin(vehicleFromPhoto(), photo())).toEqual({
			dateTimeFromPhoto: true,
			addressFromPhoto: true
		});
	});

	it('meldet ohne Foto keine Herkunft', () => {
		expect(deriveLocationOrigin(vehicleFromPhoto(), undefined)).toEqual({
			dateTimeFromPhoto: false,
			addressFromPhoto: false
		});
	});

	it('verliert die Herkunft des Zeitpunkts, sobald die Uhrzeit geändert wird', () => {
		const origin = deriveLocationOrigin(vehicleFromPhoto({ time: '09:00' }), photo());
		expect(origin.dateTimeFromPhoto).toBe(false);
		expect(origin.addressFromPhoto).toBe(true);
	});

	it('verliert die Herkunft der Adresse, sobald die Hausnummer geändert wird', () => {
		const origin = deriveLocationOrigin(vehicleFromPhoto({ locationHouseNumber: '7' }), photo());
		expect(origin.addressFromPhoto).toBe(false);
	});

	it('wertet eine Adresse ohne Hausnummer als übernommen, solange das Feld leer bleibt', () => {
		const withoutNumber = photo({
			resolvedAddress: {
				street: 'Neusser Straße',
				houseNumber: null,
				postcode: '50733',
				city: 'Köln'
			}
		});
		expect(
			deriveLocationOrigin(vehicleFromPhoto({ locationHouseNumber: '' }), withoutNumber)
				.addressFromPhoto
		).toBe(true);
	});

	it('verliert die Herkunft der Adresse, sobald der Ort geändert wird', () => {
		const origin = deriveLocationOrigin(vehicleFromPhoto({ locationCity: 'Bonn' }), photo());
		expect(origin.addressFromPhoto).toBe(false);
		expect(origin.dateTimeFromPhoto).toBe(true);
	});

	it('wertet ein Foto ohne Aufnahmezeit nicht als Quelle, auch wenn die Felder leer sind', () => {
		const origin = deriveLocationOrigin(
			vehicleFromPhoto({ date: '', time: '' }),
			photo({ date: null, time: null })
		);
		expect(origin.dateTimeFromPhoto).toBe(false);
	});

	it('wertet ein Foto ohne ermittelte Adresse nicht als Quelle', () => {
		expect(
			deriveLocationOrigin(vehicleFromPhoto(), photo({ resolvedAddress: null })).addressFromPhoto
		).toBe(false);
		expect(
			deriveLocationOrigin(vehicleFromPhoto(), photo({ resolvedAddress: undefined }))
				.addressFromPhoto
		).toBe(false);
	});

	it('ignoriert Leerzeichen am Rand', () => {
		const origin = deriveLocationOrigin(
			vehicleFromPhoto({ locationStreet: ' Neusser Straße ' }),
			photo()
		);
		expect(origin.addressFromPhoto).toBe(true);
	});
});

describe('decideLocationAutoCollapse', () => {
	const input = {
		isCompleteFromPhotoNow: true,
		wasCompleteFromPhoto: false,
		mayAutoCollapse: true,
		hasFocusInside: false
	};

	it('klappt zu, wenn das Foto die Angaben nachträglich vollständig übernimmt', () => {
		expect(decideLocationAutoCollapse(input)).toEqual({
			collapse: true,
			consumeOpportunity: true
		});
	});

	it('lässt den Block offen, solange der Fokus darin steht, und verbraucht die Gelegenheit', () => {
		expect(decideLocationAutoCollapse({ ...input, hasFocusInside: true })).toEqual({
			collapse: false,
			consumeOpportunity: true
		});
	});

	it('tut nichts, wenn die Angaben nicht neu vollständig wurden', () => {
		const unchanged = { collapse: false, consumeOpportunity: false };
		expect(decideLocationAutoCollapse({ ...input, wasCompleteFromPhoto: true })).toEqual(unchanged);
		expect(decideLocationAutoCollapse({ ...input, isCompleteFromPhotoNow: false })).toEqual(
			unchanged
		);
	});

	it('tut nichts, wenn die Gelegenheit schon verbraucht ist', () => {
		expect(decideLocationAutoCollapse({ ...input, mayAutoCollapse: false })).toEqual({
			collapse: false,
			consumeOpportunity: false
		});
	});
});

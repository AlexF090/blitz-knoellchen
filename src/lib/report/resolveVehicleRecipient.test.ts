import { CITIES } from '#lib/config/cities.ts';
import { describe, expect, it } from 'vitest';
import {
	describeCitiesWithoutRecipient,
	describeMissingRecipient,
	resolveVehicleRecipient
} from './resolveVehicleRecipient.ts';

const recipientEmailFor = (cityId: string) => (cityId === 'bonn' ? 'bonn@example.org' : null);

describe('resolveVehicleRecipient', () => {
	it('liefert Stadt und Empfänger der Tatort-PLZ', () => {
		expect(resolveVehicleRecipient({ locationPostcode: '53111' }, recipientEmailFor)).toEqual({
			city: CITIES.bonn,
			email: 'bonn@example.org'
		});
	});

	it('bevorzugt die manuell gewählte Stadt', () => {
		expect(
			resolveVehicleRecipient({ locationPostcode: '50667', cityId: 'bonn' }, recipientEmailFor)
		).toEqual({ city: CITIES.bonn, email: 'bonn@example.org' });
	});

	it('liefert die Stadt ohne Empfänger, wenn die Stadt keinen hat', () => {
		expect(resolveVehicleRecipient({ locationPostcode: '50667' }, recipientEmailFor)).toEqual({
			city: CITIES.koeln,
			email: null
		});
	});

	it('liefert weder Stadt noch Empfänger außerhalb aller Städte', () => {
		expect(resolveVehicleRecipient({ locationPostcode: '10115' }, recipientEmailFor)).toEqual({
			city: null,
			email: null
		});
	});

	it('liefert keinen Empfänger bei unbekannter manueller Auswahl', () => {
		expect(
			resolveVehicleRecipient({ locationPostcode: '53111', cityId: 'mars' }, recipientEmailFor)
		).toEqual({ city: null, email: null });
	});
});

describe('describeMissingRecipient', () => {
	it('nennt die Stadt ohne Empfänger', () => {
		expect(
			describeMissingRecipient(
				resolveVehicleRecipient({ locationPostcode: '50667' }, recipientEmailFor)
			)
		).toBe(
			'Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt. Diese Anzeige kann nicht gesendet werden.'
		);
	});

	it('schweigt bei vorhandenem Empfänger und ohne Stadt', () => {
		expect(
			describeMissingRecipient(
				resolveVehicleRecipient({ locationPostcode: '53111' }, recipientEmailFor)
			)
		).toBeNull();
		expect(
			describeMissingRecipient(
				resolveVehicleRecipient({ locationPostcode: '10115' }, recipientEmailFor)
			)
		).toBeNull();
	});
});

describe('describeCitiesWithoutRecipient', () => {
	it('nennt eine Bußgeldstelle im Singular', () => {
		expect(describeCitiesWithoutRecipient(['Köln'])).toBe(
			'Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt.'
		);
	});

	it('nennt mehrere Bußgeldstellen im Plural', () => {
		expect(describeCitiesWithoutRecipient(['Köln', 'Bonn'])).toBe(
			'Für die Bußgeldstellen Köln, Bonn ist kein Empfänger hinterlegt.'
		);
	});

	it('bleibt ohne Stadtnamen allgemein', () => {
		expect(describeCitiesWithoutRecipient([])).toBe('Es ist kein Empfänger hinterlegt.');
	});
});

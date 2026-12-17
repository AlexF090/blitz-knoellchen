import { describe, expect, it } from 'vitest';
import { numberVehicleMailsPerRecipient } from './vehicleMailNumbering.ts';

const KOELN = '50667';
const BONN = '53111';
const SIEGBURG = '53721';
const OUTSIDE = '10115';

const vehicle = (id: string, locationPostcode: string, cityId?: string) => ({
	id,
	locationPostcode,
	cityId
});
const allRecipients = (cityId: string) => `${cityId}@example.org`;

describe('numberVehicleMailsPerRecipient', () => {
	it('zählt je Bußgeldstelle getrennt', () => {
		const numbering = numberVehicleMailsPerRecipient(
			[
				vehicle('a', KOELN),
				vehicle('b', SIEGBURG),
				vehicle('c', KOELN),
				vehicle('d', BONN),
				vehicle('e', KOELN)
			],
			allRecipients
		);
		expect(numbering.get('a')).toEqual({ index: 1, total: 3 });
		expect(numbering.get('c')).toEqual({ index: 2, total: 3 });
		expect(numbering.get('e')).toEqual({ index: 3, total: 3 });
		expect(numbering.get('b')).toEqual({ index: 1, total: 1 });
		expect(numbering.get('d')).toEqual({ index: 1, total: 1 });
	});

	it('berücksichtigt die manuell gewählte Stadt', () => {
		const numbering = numberVehicleMailsPerRecipient(
			[vehicle('a', KOELN), vehicle('b', OUTSIDE, 'koeln')],
			allRecipients
		);
		expect(numbering.get('b')).toEqual({ index: 2, total: 2 });
	});

	it('zählt Fahrzeuge ohne Stadt oder ohne Empfänger nicht mit', () => {
		const numbering = numberVehicleMailsPerRecipient(
			[vehicle('a', KOELN), vehicle('b', OUTSIDE), vehicle('c', BONN), vehicle('d', KOELN)],
			(cityId) => (cityId === 'bonn' ? null : `${cityId}@example.org`)
		);
		expect([...numbering.keys()]).toEqual(['a', 'd']);
		expect(numbering.get('d')).toEqual({ index: 2, total: 2 });
	});

	it('ist ohne Fahrzeuge leer', () => {
		expect(numberVehicleMailsPerRecipient([], allRecipients).size).toBe(0);
	});
});

import { describe, expect, it } from 'vitest';
import {
	describeNothingSent,
	describePartialSend,
	describeSkippedVehicles,
	type VehicleSendResult
} from './sendResults.ts';

describe('describeSkippedVehicles', () => {
	it('nennt Kennzeichen und Grund übersprungener Fahrzeuge', () => {
		const results: VehicleSendResult[] = [
			{ vehicleId: 'a', licensePlate: 'K-AB1', ok: true },
			{ vehicleId: 'b', licensePlate: 'K-CD2', ok: false, skipReason: 'Kein Empfänger.' },
			{ vehicleId: 'c', licensePlate: 'K-EF3', ok: false, skipReason: 'Keine Stadt.' }
		];
		expect(describeSkippedVehicles(results)).toBe('K-CD2: Kein Empfänger. K-EF3: Keine Stadt.');
	});

	it('liefert nichts, wenn der Versand selbst scheiterte', () => {
		expect(describeSkippedVehicles([{ vehicleId: 'a', licensePlate: 'K-AB1', ok: false }])).toBe(
			''
		);
	});
});

describe('describeNothingSent', () => {
	it('nennt bei ausschließlich übersprungenen Fahrzeugen den Grund statt eines neuen Versuchs', () => {
		const message = describeNothingSent([
			{ vehicleId: 'b', licensePlate: 'K-CD2', ok: false, skipReason: 'Kein Empfänger.' }
		]);
		expect(message).toBe('Es wurde nichts gesendet. K-CD2: Kein Empfänger.');
		expect(message).not.toContain('erneut');
	});

	it('bittet bei gescheitertem Versand um einen neuen Versuch und nennt zusätzlich Gründe', () => {
		expect(
			describeNothingSent([
				{ vehicleId: 'a', licensePlate: 'K-AB1', ok: false },
				{ vehicleId: 'b', licensePlate: 'K-CD2', ok: false, skipReason: 'Kein Empfänger.' }
			])
		).toBe(
			'Der Versand ist fehlgeschlagen. Deine Angaben bleiben erhalten — bitte erneut versuchen. K-CD2: Kein Empfänger.'
		);
	});
});

describe('describePartialSend', () => {
	it('fordert nur für gescheiterte Fahrzeuge zum neuen Versuch auf', () => {
		const message = describePartialSend([
			{ vehicleId: 'a', licensePlate: 'K-AB1', ok: true },
			{ vehicleId: 'b', licensePlate: 'K-CD2', ok: false },
			{ vehicleId: 'c', licensePlate: 'K-EF3', ok: false, skipReason: 'Keine Stadt.' }
		]);
		expect(message).toContain('1 von 3 Anzeigen erfolgreich versendet.');
		expect(message).toContain('Fehlgeschlagen: K-CD2. Bitte erneut');
		expect(message).toContain('Nicht gesendet: K-EF3: Keine Stadt.');
		expect(message).not.toContain('K-EF3, ');
	});

	it('verzichtet auf die Aufforderung, wenn nur übersprungene Fahrzeuge übrig sind', () => {
		const message = describePartialSend([
			{ vehicleId: 'a', licensePlate: 'K-AB1', ok: true },
			{ vehicleId: 'c', licensePlate: 'K-EF3', ok: false, skipReason: 'Keine Stadt.' }
		]);
		expect(message).toBe(
			'1 von 2 Anzeigen erfolgreich versendet. Nicht gesendet: K-EF3: Keine Stadt.'
		);
	});
});

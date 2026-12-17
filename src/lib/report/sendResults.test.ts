import { describe, expect, it } from 'vitest';
import { describeSkippedVehicles, type VehicleSendResult } from './sendResults.ts';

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

import { describe, expect, it } from 'vitest';
import { POPULAR_VEHICLE_MAKES, UNKNOWN_VEHICLE_MAKE, VEHICLE_MAKES } from './vehicleMakes';

describe('VEHICLE_MAKES', () => {
	it('enthält nur eindeutige, nicht-leere Einträge', () => {
		expect(new Set(VEHICLE_MAKES).size).toBe(VEHICLE_MAKES.length);
		expect(VEHICLE_MAKES.every((make) => make.trim().length > 0)).toBe(true);
	});

	it('ist nach deutscher Sortierung alphabetisch geordnet', () => {
		const sorted = [...VEHICLE_MAKES].sort((first, second) => first.localeCompare(second, 'de'));
		expect(VEHICLE_MAKES).toEqual(sorted);
		expect(VEHICLE_MAKES.indexOf('Volkswagen')).toBeLessThan(VEHICLE_MAKES.indexOf('Volvo'));
	});

	it('führt "Unbekannt" nicht in der Liste, sondern als eigene Konstante', () => {
		expect(VEHICLE_MAKES).not.toContain(UNKNOWN_VEHICLE_MAKE);
	});
});

describe('POPULAR_VEHICLE_MAKES', () => {
	it('besteht nur aus Marken der Gesamtliste', () => {
		for (const make of POPULAR_VEHICLE_MAKES) expect(VEHICLE_MAKES).toContain(make);
	});

	it('beginnt mit der Marke mit dem größten Bestand', () => {
		expect(POPULAR_VEHICLE_MAKES[0]).toBe('Volkswagen');
		expect(POPULAR_VEHICLE_MAKES).toHaveLength(8);
	});
});

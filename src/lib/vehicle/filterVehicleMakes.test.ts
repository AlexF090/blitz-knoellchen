import { describe, expect, it } from 'vitest';
import { filterVehicleMakes } from './filterVehicleMakes';

const makes = ['Audi', 'Citroën', 'Mini', 'Škoda', 'Smart', 'Tesla', 'Toyota', 'Mitsubishi'];

describe('filterVehicleMakes', () => {
	it('liefert bei leerer oder blanker Eingabe alle Marken', () => {
		expect(filterVehicleMakes('', makes)).toEqual(makes);
		expect(filterVehicleMakes('   ', makes)).toEqual(makes);
	});

	it('ignoriert Groß-/Kleinschreibung', () => {
		expect(filterVehicleMakes('AUDI', makes)).toEqual(['Audi']);
	});

	it('ignoriert Akzente in Eingabe und Marke', () => {
		expect(filterVehicleMakes('skoda', makes)).toEqual(['Škoda']);
		expect(filterVehicleMakes('Škoda', makes)).toEqual(['Škoda']);
		expect(filterVehicleMakes('citroen', makes)).toEqual(['Citroën']);
		expect(filterVehicleMakes('citroën', makes)).toEqual(['Citroën']);
	});

	it('sortiert Präfix-Treffer vor Teilstring-Treffern', () => {
		expect(filterVehicleMakes('mi', makes)).toEqual(['Mini', 'Mitsubishi']);
		expect(filterVehicleMakes('t', ['Mitsubishi', 'Tesla', 'Toyota'])).toEqual([
			'Tesla',
			'Toyota',
			'Mitsubishi'
		]);
	});

	it('liefert eine leere Liste ohne Treffer', () => {
		expect(filterVehicleMakes('xyz', makes)).toEqual([]);
	});
});

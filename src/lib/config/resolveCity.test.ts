import { describe, expect, it } from 'vitest';
import { CITIES } from './cities.ts';
import {
	describeCityOverrideMismatch,
	findCityById,
	findCityByPostcode,
	findRequiredLegalDeclarations,
	keepLegalDeclarationConfirmation,
	resolveVehicleCity
} from './resolveCity.ts';

describe('findCityByPostcode', () => {
	it.each([
		['50667', 'koeln'],
		['51149', 'koeln'],
		['53111', 'bonn'],
		['53229', 'bonn'],
		['53721', 'siegburg']
	])('ordnet %s der Stadt %s zu', (postcode, cityId) => {
		expect(findCityByPostcode(postcode)?.id).toBe(cityId);
	});

	it.each([
		['50354', 'Hürth'],
		['50321', 'Brühl'],
		['50226', 'Frechen'],
		['51373', 'Leverkusen'],
		['51467', 'Bergisch Gladbach'],
		['53757', 'Sankt Augustin'],
		['10115', 'Berlin']
	])('ordnet %s (%s) keiner Stadt zu', (postcode) => {
		expect(findCityByPostcode(postcode)).toBeNull();
	});

	it('ignoriert Leerzeichen um die PLZ', () => {
		expect(findCityByPostcode(' 53111 ')?.id).toBe('bonn');
	});

	it('ordnet eine leere PLZ keiner Stadt zu', () => {
		expect(findCityByPostcode('')).toBeNull();
	});
});

describe('findCityById', () => {
	it('findet eine bekannte Stadt', () => {
		expect(findCityById('siegburg')).toBe(CITIES.siegburg);
	});

	it('liefert für unbekannte ids und geerbte Objekt-Schlüssel null', () => {
		expect(findCityById('muenchen')).toBeNull();
		expect(findCityById('toString')).toBeNull();
	});
});

describe('resolveVehicleCity', () => {
	it('nimmt ohne Auswahl die Stadt der PLZ', () => {
		expect(resolveVehicleCity({ locationPostcode: '53111' })?.id).toBe('bonn');
	});

	it('lässt die manuelle Auswahl vor der PLZ gelten', () => {
		expect(resolveVehicleCity({ locationPostcode: '53111', cityId: 'koeln' })?.id).toBe('koeln');
	});

	it('ordnet mit Auswahl auch eine PLZ außerhalb aller Städte zu', () => {
		expect(resolveVehicleCity({ locationPostcode: '51467', cityId: 'koeln' })?.id).toBe('koeln');
	});

	it('fällt bei unbekannter Auswahl nicht auf die PLZ zurück', () => {
		expect(resolveVehicleCity({ locationPostcode: '53111', cityId: 'muenchen' })).toBeNull();
	});

	it('liefert ohne Auswahl und mit fremder PLZ null', () => {
		expect(resolveVehicleCity({ locationPostcode: '50354' })).toBeNull();
	});
});

describe('CITIES Zuständigkeitsgebiet', () => {
	it('vergibt jede PLZ höchstens an eine Stadt', () => {
		const postcodes = Object.values(CITIES).flatMap((city) => [...city.postcodes]);
		expect(new Set(postcodes).size).toBe(postcodes.length);
	});

	it('führt die vollständigen PLZ-Listen', () => {
		expect(CITIES.koeln.postcodes.size).toBe(45);
		expect(CITIES.bonn.postcodes.size).toBe(17);
		expect([...CITIES.siegburg.postcodes]).toEqual(['53721']);
	});

	it('führt nur fünfstellige PLZ', () => {
		for (const city of Object.values(CITIES)) {
			for (const postcode of city.postcodes) expect(postcode, city.id).toMatch(/^\d{5}$/);
		}
	});

	it('hat gültige Rechtecke', () => {
		for (const { id, autocompleteRectangle: rectangle } of Object.values(CITIES)) {
			expect(rectangle.west, id).toBeLessThan(rectangle.east);
			expect(rectangle.south, id).toBeLessThan(rectangle.north);
		}
	});
});

describe('findRequiredLegalDeclarations', () => {
	it('verlangt für Köln und Bonn keine Belehrung', () => {
		expect(
			findRequiredLegalDeclarations([{ locationPostcode: '50667' }, { locationPostcode: '53111' }])
		).toEqual([]);
	});

	it('nennt die Siegburger Belehrung je Stadt nur einmal', () => {
		const declarations = findRequiredLegalDeclarations([
			{ locationPostcode: '53721' },
			{ locationPostcode: '50667', cityId: 'siegburg' }
		]);
		expect(declarations).toHaveLength(1);
		expect(declarations[0].cityLabel).toBe('Siegburg');
		expect(declarations[0].text).toContain('§ 469 StPO');
	});

	it('übergeht Fahrzeuge ohne zuständige Stadt', () => {
		expect(findRequiredLegalDeclarations([{ locationPostcode: '50354' }])).toEqual([]);
	});
});

describe('describeCityOverrideMismatch', () => {
	it('weist darauf hin, wenn die gewählte Stadt nicht zur PLZ passt', () => {
		expect(describeCityOverrideMismatch({ locationPostcode: ' 53111 ', cityId: 'siegburg' })).toBe(
			'Die PLZ 53111 gehört zu Bonn. Die Anzeige geht trotzdem an die Bußgeldstelle Siegburg.'
		);
	});

	it('schweigt ohne Auswahl, bei passender Auswahl und bei PLZ außerhalb aller Städte', () => {
		expect(describeCityOverrideMismatch({ locationPostcode: '53111' })).toBeNull();
		expect(describeCityOverrideMismatch({ locationPostcode: '53111', cityId: 'bonn' })).toBeNull();
		expect(describeCityOverrideMismatch({ locationPostcode: '50354', cityId: 'koeln' })).toBeNull();
	});

	it('schweigt bei unbekannter Auswahl, die meldet die Validierung', () => {
		expect(
			describeCityOverrideMismatch({ locationPostcode: '53111', cityId: 'berlin' })
		).toBeNull();
	});
});

describe('keepLegalDeclarationConfirmation', () => {
	it('behält die Bestätigung, solange ein Fahrzeug an Siegburg geht', () => {
		expect(
			keepLegalDeclarationConfirmation(true, [
				{ locationPostcode: '50667' },
				{ locationPostcode: '53721' }
			])
		).toBe(true);
	});

	it('verwirft sie, sobald kein Fahrzeug mehr an eine Stadt mit Belehrung geht', () => {
		expect(keepLegalDeclarationConfirmation(true, [{ locationPostcode: '50667' }])).toBe(false);
		expect(keepLegalDeclarationConfirmation(true, [])).toBe(false);
		expect(
			keepLegalDeclarationConfirmation(true, [{ locationPostcode: '53721', cityId: 'koeln' }])
		).toBe(false);
	});

	it('erteilt von sich aus keine Bestätigung', () => {
		expect(keepLegalDeclarationConfirmation(false, [{ locationPostcode: '53721' }])).toBe(false);
	});
});

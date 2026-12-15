import { describe, expect, it } from 'vitest';
import { buildEmailBody } from '#lib/email/buildEmailBody.ts';
import { CITIES, findParkingOnlyIncidentTypes } from './cities';

describe('CITIES', () => {
	it('hat für jede Stadt eindeutige incidentTypes-IDs', () => {
		for (const city of Object.values(CITIES)) {
			const ids = city.incidentTypes.map((type) => type.id);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});

	it('zeigt die häufigsten Verstöße zuerst', () => {
		expect(CITIES.koeln.incidentTypes.slice(0, 4).map((type) => type.id)).toEqual([
			'halteverbot',
			'parkverbot',
			'gehweg',
			'entgegen-fahrtrichtung'
		]);
	});

	it('re-exportiert buildEmailBody unverändert', () => {
		expect(CITIES.koeln.buildEmailBody).toBe(buildEmailBody);
	});

	it('definiert für jede Verstoßart ein Label und eine Beschreibung', () => {
		for (const type of CITIES.koeln.incidentTypes) {
			expect(type.label.length).toBeGreaterThan(0);
			expect(type.description.length).toBeGreaterThan(0);
		}
	});

	it('formuliert Halteverbots-Verstöße passend zum Halte- oder Parkverstoß', () => {
		const haltingBanTypes = CITIES.koeln.incidentTypes.filter((type) =>
			type.label.startsWith('Halten/Parken')
		);
		expect(haltingBanTypes.map((type) => type.id)).toEqual([
			'halteverbot',
			'gehweg',
			'entgegen-fahrtrichtung',
			'zweite-reihe',
			'feuerwehrzufahrt',
			'radweg',
			'fussgaengerueberweg'
		]);
		for (const type of haltingBanTypes) {
			expect(type.emailLabel).toContain('{noun}');
			expect(type.description).toContain('{verb}');
		}
	});

	it('verwendet in Verstoßarten nur bekannte Platzhalter', () => {
		const knownPlaceholders = ['{verb}', '{noun}'];
		for (const type of CITIES.koeln.incidentTypes) {
			const texts = [type.label, type.emailLabel ?? '', type.description];
			for (const placeholder of texts.flatMap((text) => text.match(/\{[^}]*\}/g) ?? [])) {
				expect(knownPlaceholders).toContain(placeholder);
			}
		}
	});

	it('markiert genau die Verstoßarten ohne Halteverbot als reine Parkverstöße', () => {
		const parkingOnlyIds = CITIES.koeln.incidentTypes
			.filter((type) => type.parkingOnly)
			.map((type) => type.id);
		expect(parkingOnlyIds).toEqual(['parkverbot', 'schwerbehindert', 'kreuzung', 'einfahrt']);
		for (const type of CITIES.koeln.incidentTypes.filter((type) => type.parkingOnly)) {
			expect(type.description).toContain('parkte');
			expect(type.description).not.toContain('{verb}');
		}
	});
});

describe('findParkingOnlyIncidentTypes', () => {
	it('liefert nur die gewählten reinen Parkverstöße', () => {
		expect(
			findParkingOnlyIncidentTypes(['gehweg', 'einfahrt', 'kreuzung', 'parkverbot']).map(
				(type) => type.id
			)
		).toEqual(['parkverbot', 'kreuzung', 'einfahrt']);
	});

	it('liefert eine leere Liste ohne reine Parkverstöße oder bei unbekannten ids', () => {
		expect(findParkingOnlyIncidentTypes(['gehweg', 'halteverbot', 'unbekannt'])).toEqual([]);
	});
});

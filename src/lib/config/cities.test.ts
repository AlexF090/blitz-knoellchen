import { describe, expect, it } from 'vitest';
import { buildEmailBody } from '#lib/email/buildEmailBody.ts';
import { CITIES, INCIDENT_TYPES, findParkingOnlyIncidentTypes } from './cities';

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
			'feuerwehrzufahrt-halteverbot',
			'radweg',
			'radweg-unbeschildert',
			'fussgaengerueberweg',
			'fussgaengerueberweg-davor',
			'sorgfalt-behinderung'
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
		expect(parkingOnlyIds).toEqual([
			'parkverbot',
			'schwerbehindert',
			'kreuzung',
			'kreuzung-hinter',
			'einfahrt',
			'bewohnerparken',
			'parkscheibe',
			'parkflaechenmarkierung'
		]);
		for (const type of CITIES.koeln.incidentTypes.filter((type) => type.parkingOnly)) {
			expect(type.description).toContain('parkte');
			expect(type.description).not.toContain('{verb}');
		}
	});
});

describe('INCIDENT_TYPES', () => {
	const schedules = INCIDENT_TYPES.flatMap((type) =>
		[type.fines.stopping, type.fines.parking]
			.filter((schedule) => schedule !== undefined)
			.map((schedule) => ({ id: type.id, schedule }))
	);

	it('gilt für jede Stadt gleich', () => {
		for (const city of Object.values(CITIES)) {
			expect(city.incidentTypes).toBe(INCIDENT_TYPES);
		}
	});

	it('hat für jede Stufe mit Betrag eine sechsstellige TBNR und umgekehrt', () => {
		for (const { id, schedule } of schedules) {
			for (const tier of ['base', 'obstruction', 'endangerment'] as const) {
				const catalogNumber = schedule.catalogNumbers[tier];
				expect(schedule[tier] === undefined, `${id}/${tier}`).toBe(catalogNumber === undefined);
				if (catalogNumber !== undefined) expect(catalogNumber, `${id}/${tier}`).toMatch(/^\d{6}$/);
			}
		}
	});

	it('vergibt keine TBNR doppelt', () => {
		const catalogNumbers = schedules.flatMap(({ schedule }) =>
			Object.values(schedule.catalogNumbers)
		);
		expect(new Set(catalogNumbers).size).toBe(catalogNumbers.length);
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

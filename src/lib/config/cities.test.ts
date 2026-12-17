import { describe, expect, it } from 'vitest';
import { buildEmailBody } from '#lib/email/buildEmailBody.ts';
import {
	CITIES,
	INCIDENT_TYPES,
	KNOWN_INCIDENT_TYPES,
	LEGACY_INCIDENT_TYPES,
	findParkingOnlyIncidentTypes,
	withoutLegacyIncidentTypeIds
} from './cities';

describe('CITIES', () => {
	it('hat eindeutige Verstoßart-IDs über auswählbare und veraltete Verstoßarten', () => {
		const ids = KNOWN_INCIDENT_TYPES.map((type) => type.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('zeigt die häufigsten Verstöße zuerst', () => {
		expect(INCIDENT_TYPES.slice(0, 4).map((type) => type.id)).toEqual([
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
		for (const type of INCIDENT_TYPES) {
			expect(type.label.length).toBeGreaterThan(0);
			expect(type.description.length).toBeGreaterThan(0);
		}
	});

	it('formuliert Halteverbots-Verstöße passend zum Halte- oder Parkverstoß', () => {
		const haltingBanTypes = INCIDENT_TYPES.filter((type) => type.label.startsWith('Halten/Parken'));
		expect(haltingBanTypes.map((type) => type.id)).toEqual([
			'halteverbot',
			'gehweg',
			'entgegen-fahrtrichtung',
			'zweite-reihe',
			'feuerwehrzufahrt',
			'feuerwehrzufahrt-halteverbot',
			'radweg-beschildert',
			'radweg-unbeschildert',
			'fussgaengerueberweg-auf',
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
		for (const type of INCIDENT_TYPES) {
			const texts = [type.label, type.emailLabel ?? '', type.description];
			for (const placeholder of texts.flatMap((text) => text.match(/\{[^}]*\}/g) ?? [])) {
				expect(knownPlaceholders).toContain(placeholder);
			}
		}
	});

	it('markiert genau die Verstoßarten ohne Halteverbot als reine Parkverstöße', () => {
		const parkingOnlyIds = INCIDENT_TYPES.filter((type) => type.parkingOnly).map((type) => type.id);
		expect(parkingOnlyIds).toEqual([
			'parkverbot',
			'schwerbehindert',
			'kreuzung-davor',
			'kreuzung-hinter',
			'einfahrt',
			'bewohnerparken',
			'parkscheibe',
			'parkflaechenmarkierung'
		]);
		for (const type of INCIDENT_TYPES.filter((type) => type.parkingOnly)) {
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
		// Ein Tatbestand, der für Halten und Parken gleich gilt, trägt in beiden Sätzen dieselbe TBNR.
		const distinctSchedules = new Map(
			schedules.map(({ id, schedule }) => [`${id}/${JSON.stringify(schedule)}`, schedule])
		);
		const catalogNumbers = [...distinctSchedules.values()].flatMap((schedule) =>
			Object.values(schedule.catalogNumbers)
		);
		expect(new Set(catalogNumbers).size).toBe(catalogNumbers.length);
	});
});

describe('LEGACY_INCIDENT_TYPES', () => {
	it('trägt die gröbere Bedeutung von kreuzung, fussgaengerueberweg und radweg', () => {
		const label = (id: string) => LEGACY_INCIDENT_TYPES.find((type) => type.id === id)?.label;
		expect(label('kreuzung')).toBe('Parken im Kreuzungsbereich');
		expect(label('fussgaengerueberweg')).toBe(
			'Halten/Parken auf oder vor einem Fußgängerüberweg (Mindestabstand 5 m)'
		);
		expect(label('radweg')).toBe('Halten/Parken auf dem Radweg');
	});

	it('ist nicht auswählbar, aber über KNOWN_INCIDENT_TYPES auflösbar', () => {
		for (const legacy of LEGACY_INCIDENT_TYPES) {
			expect(
				INCIDENT_TYPES.some((type) => type.id === legacy.id),
				legacy.id
			).toBe(false);
			expect(KNOWN_INCIDENT_TYPES).toContain(legacy);
		}
	});

	it('führt die präzisen Nachfolger unter neuen ids', () => {
		const ids = INCIDENT_TYPES.map((type) => type.id);
		expect(ids).toEqual(
			expect.arrayContaining(['kreuzung-davor', 'fussgaengerueberweg-auf', 'radweg-beschildert'])
		);
	});
});

describe('withoutLegacyIncidentTypeIds', () => {
	it('entfernt nur veraltete ids und behält Reihenfolge und unbekannte ids', () => {
		expect(
			withoutLegacyIncidentTypeIds(['kreuzung', 'gehweg', 'radweg', 'kreuzung-davor'])
		).toEqual(['gehweg', 'kreuzung-davor']);
	});
});

describe('findParkingOnlyIncidentTypes', () => {
	it('liefert nur die gewählten reinen Parkverstöße', () => {
		expect(
			findParkingOnlyIncidentTypes(['gehweg', 'einfahrt', 'kreuzung-davor', 'parkverbot']).map(
				(type) => type.id
			)
		).toEqual(['parkverbot', 'kreuzung-davor', 'einfahrt']);
	});

	it('liefert eine leere Liste ohne reine Parkverstöße oder bei unbekannten ids', () => {
		expect(findParkingOnlyIncidentTypes(['gehweg', 'halteverbot', 'unbekannt'])).toEqual([]);
	});
});

import { describe, expect, it } from 'vitest';
import { INCIDENT_TYPES } from '#lib/config/cities.ts';
import {
	estimateFine,
	findCatalogNumber,
	pickFineTier,
	formatFineRange,
	formatFineSurcharge,
	incidentFineRange,
	sumFineRanges,
	surchargeRange
} from './estimateFine.ts';
import type { IncidentFines } from './estimateFine.ts';

const sidewalk: { fines: IncidentFines } = {
	fines: {
		stopping: {
			base: 50,
			obstruction: 55,
			endangerment: 70,
			catalogNumbers: { base: '112050', obstruction: '112051', endangerment: '112552' }
		},
		parking: {
			base: 55,
			obstruction: 70,
			endangerment: 80,
			catalogNumbers: { base: '112454', obstruction: '112655', endangerment: '112658' }
		}
	}
};
const noParkingZone: { fines: IncidentFines } = {
	fines: {
		parking: {
			base: 25,
			obstruction: 40,
			catalogNumbers: { base: '141322', obstruction: '141323' }
		}
	}
};
const driveway: { fines: IncidentFines } = {
	fines: {
		parking: {
			base: 10,
			obstruction: 15,
			catalogNumbers: { base: '112292', obstruction: '112293' }
		}
	}
};
const careless: { fines: IncidentFines } = {
	fines: { parking: { base: 20, catalogNumbers: { base: '101106' } } }
};

const parked = { isStopping: false, hasObstruction: false, hasEndangerment: false };

describe('estimateFine', () => {
	it('liefert ohne Verstoß keine Schätzung', () => {
		expect(estimateFine({ ...parked, incidentTypes: [] })).toBeNull();
	});

	it('nimmt beim Parken den Grundbetrag', () => {
		expect(estimateFine({ ...parked, incidentTypes: [sidewalk] })).toEqual({ min: 55, max: 55 });
	});

	it('nimmt beim Halten den Halte-Satz', () => {
		expect(estimateFine({ ...parked, isStopping: true, incidentTypes: [sidewalk] })).toEqual({
			min: 50,
			max: 50
		});
	});

	it('weicht beim Halten auf den Park-Satz aus, wenn es keinen Halte-Satz gibt', () => {
		expect(estimateFine({ ...parked, isStopping: true, incidentTypes: [driveway] })).toEqual({
			min: 10,
			max: 10
		});
	});

	it('addiert mehrere Verstöße nicht, sondern nimmt den höchsten (Tateinheit)', () => {
		expect(estimateFine({ ...parked, incidentTypes: [driveway, sidewalk, noParkingZone] })).toEqual(
			{ min: 55, max: 55 }
		);
	});

	it('reicht bei Behinderung bis zum Satz „mit Behinderung“', () => {
		expect(estimateFine({ ...parked, hasObstruction: true, incidentTypes: [sidewalk] })).toEqual({
			min: 55,
			max: 70
		});
	});

	it('reicht bei Gefährdung bis zum Satz „mit Gefährdung“', () => {
		expect(
			estimateFine({
				...parked,
				hasObstruction: true,
				hasEndangerment: true,
				incidentTypes: [sidewalk]
			})
		).toEqual({ min: 55, max: 80 });
	});

	it('nutzt bei Gefährdung ohne eigene Stufe den Satz „mit Behinderung“', () => {
		expect(
			estimateFine({ ...parked, hasEndangerment: true, incidentTypes: [noParkingZone] })
		).toEqual({ min: 25, max: 40 });
	});
});

describe('incidentFineRange', () => {
	it('umfasst Halten, Parken und alle Folgen', () => {
		expect(incidentFineRange(sidewalk.fines)).toEqual({ min: 50, max: 80 });
		expect(incidentFineRange(driveway.fines)).toEqual({ min: 10, max: 15 });
	});
});

describe('surchargeRange', () => {
	it('liefert die Spanne der Aufschläge über alle Verstoßarten', () => {
		expect(surchargeRange([sidewalk, noParkingZone], 'obstruction')).toEqual({ min: 5, max: 15 });
		expect(surchargeRange([sidewalk], 'endangerment')).toEqual({ min: 20, max: 25 });
	});

	it('liefert null, wenn keine Verstoßart die Stufe kennt', () => {
		expect(surchargeRange([driveway], 'endangerment')).toBeNull();
	});
});

describe('sumFineRanges', () => {
	it('summiert Spannen und überspringt fehlende Schätzungen', () => {
		expect(sumFineRanges([{ min: 10, max: 15 }, null, undefined, { min: 55, max: 80 }])).toEqual({
			min: 65,
			max: 95
		});
	});
});

describe('formatFineRange', () => {
	it('zeigt einen Einzelbetrag ohne Spanne', () => {
		expect(formatFineRange({ min: 55, max: 55 })).toBe('ca. 55 €');
	});

	it('zeigt eine Spanne mit Halbgeviertstrich', () => {
		expect(formatFineRange({ min: 55, max: 80 })).toBe('ca. 55–80 €');
	});

	it('gruppiert Tausender', () => {
		expect(formatFineRange({ min: 1000, max: 1500 })).toBe('ca. 1.000–1.500 €');
	});
});

describe('Regelsätze der Konfiguration', () => {
	it('hat für jede Verstoßart steigende Stufen', () => {
		for (const type of INCIDENT_TYPES) {
			for (const schedule of [type.fines.stopping, type.fines.parking]) {
				if (!schedule) continue;
				expect(schedule.obstruction ?? schedule.base).toBeGreaterThanOrEqual(schedule.base);
				expect(schedule.endangerment ?? Infinity).toBeGreaterThanOrEqual(
					schedule.obstruction ?? schedule.base
				);
			}
		}
	});

	it('kennt bei reinen Parkverstößen keinen Halte-Satz', () => {
		for (const type of INCIDENT_TYPES.filter((type) => type.parkingOnly)) {
			expect(type.fines.stopping).toBeUndefined();
		}
	});
});

describe('formatFineSurcharge', () => {
	it('zeigt den Aufschlag mit Pluszeichen', () => {
		expect(formatFineSurcharge({ min: 5, max: 45 })).toBe('ca. +5–45 €');
		expect(formatFineSurcharge({ min: 15, max: 15 })).toBe('ca. +15 €');
	});
});

describe('pickFineTier', () => {
	const schedule = sidewalk.fines.parking;
	const noEffects = { hasObstruction: false, hasEndangerment: false };

	it('wählt ohne Folgen den Grundtatbestand', () => {
		expect(pickFineTier(schedule, noEffects)).toBe('base');
	});

	it('wählt bei Behinderung die Behinderungsstufe', () => {
		expect(pickFineTier(schedule, { ...noEffects, hasObstruction: true })).toBe('obstruction');
	});

	it('wählt bei Gefährdung die Gefährdungsstufe', () => {
		expect(pickFineTier(schedule, { ...noEffects, hasEndangerment: true })).toBe('endangerment');
	});

	it('fällt ohne Gefährdungsstufe auf die Behinderungsstufe zurück', () => {
		expect(pickFineTier(noParkingZone.fines.parking, { ...noEffects, hasEndangerment: true })).toBe(
			'obstruction'
		);
	});

	it('fällt ohne jede Steigerung auf den Grundtatbestand zurück', () => {
		expect(
			pickFineTier(careless.fines.parking, { hasObstruction: true, hasEndangerment: true })
		).toBe('base');
	});
});

describe('findCatalogNumber', () => {
	const parkedCircumstances = { isStopping: false, hasObstruction: false, hasEndangerment: false };

	it('liefert die TBNR des Grundtatbestands beim Parken', () => {
		expect(findCatalogNumber(sidewalk.fines, parkedCircumstances)).toBe('112454');
	});

	it('liefert beim Halten die Halte-TBNR', () => {
		expect(findCatalogNumber(sidewalk.fines, { ...parkedCircumstances, isStopping: true })).toBe(
			'112050'
		);
	});

	it('nimmt beim Halten die Park-TBNR, wenn es keinen Halte-Tatbestand gibt', () => {
		expect(findCatalogNumber(driveway.fines, { ...parkedCircumstances, isStopping: true })).toBe(
			'112292'
		);
	});

	it('folgt derselben Stufe wie der geschätzte Betrag', () => {
		const circumstances = { ...parkedCircumstances, hasEndangerment: true };
		expect(findCatalogNumber(sidewalk.fines, circumstances)).toBe('112658');
		expect(estimateFine({ ...circumstances, incidentTypes: [sidewalk] })?.max).toBe(80);
	});

	it('fällt ohne Gefährdungsstufe auf die Behinderungs-TBNR zurück', () => {
		expect(
			findCatalogNumber(noParkingZone.fines, { ...parkedCircumstances, hasEndangerment: true })
		).toBe('141323');
	});
});

describe('sorgfalt-behinderung', () => {
	const type = INCIDENT_TYPES.find((candidate) => candidate.id === 'sorgfalt-behinderung');

	it('hat für Halten und Parken denselben Satz samt TBNR 101106', () => {
		expect(type?.fines.stopping).toEqual(type?.fines.parking);
		expect(type?.fines.stopping?.catalogNumbers.base).toBe('101106');
	});
});

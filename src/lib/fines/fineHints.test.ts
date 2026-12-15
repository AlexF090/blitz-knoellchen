import { describe, expect, it } from 'vitest';
import { CITIES } from '#lib/config/cities.ts';
import { ENDANGERED_PERSON_OPTIONS, IMPAIRMENT_OPTIONS } from '#lib/config/impactOptions.ts';
import { buildFineHints } from './fineHints.ts';

describe('buildFineHints', () => {
	const hints = buildFineHints(CITIES.koeln.incidentTypes);

	it('nennt für jeden Verstoß eine Spanne', () => {
		expect(Object.keys(hints.incidentTypes)).toEqual(
			CITIES.koeln.incidentTypes.map((type) => type.id)
		);
		expect(hints.incidentTypes.gehweg).toBe('ca. 50–80 €');
		expect(hints.incidentTypes.einfahrt).toBe('ca. 10–15 €');
	});

	it('nennt für jede Behinderung und Personengruppe den möglichen Aufschlag', () => {
		expect(Object.keys(hints.impairments)).toEqual(IMPAIRMENT_OPTIONS.map((option) => option.id));
		expect(hints.impairments['gehweg-blockiert']).toBe('ca. +5–45 €');
		expect(Object.keys(hints.endangeredPersons)).toEqual(
			ENDANGERED_PERSON_OPTIONS.map((option) => option.id)
		);
		expect(hints.endangeredPersons['kinder-schulweg']).toBe('ca. +20–35 €');
	});
});

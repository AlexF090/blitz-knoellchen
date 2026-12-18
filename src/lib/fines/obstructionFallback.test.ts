import { describe, expect, it } from 'vitest';
import { INCIDENT_TYPES } from '#lib/config/cities.ts';
import {
	findCoveredObstructionFallbackIds,
	withoutCoveredObstructionFallbacks
} from './obstructionFallback.ts';

describe('findCoveredObstructionFallbackIds', () => {
	it('lässt den Auffangtatbestand ohne weitere Verstöße wählbar', () => {
		expect(findCoveredObstructionFallbackIds([], INCIDENT_TYPES)).toEqual([]);
		expect(findCoveredObstructionFallbackIds(['sorgfalt-behinderung'], INCIDENT_TYPES)).toEqual([]);
	});

	it('meldet den Auffangtatbestand als abgedeckt, sobald ein Verstoß eine Behinderungsstufe hat', () => {
		expect(findCoveredObstructionFallbackIds(['gehweg'], INCIDENT_TYPES)).toEqual([
			'sorgfalt-behinderung'
		]);
		expect(
			findCoveredObstructionFallbackIds(['parkscheibe', 'halteverbot'], INCIDENT_TYPES)
		).toEqual(['sorgfalt-behinderung']);
	});

	it('lässt ihn wählbar, wenn kein gewählter Verstoß eine Behinderungsstufe hat', () => {
		expect(
			findCoveredObstructionFallbackIds(['parkscheibe', 'schwerbehindert'], INCIDENT_TYPES)
		).toEqual([]);
	});
});

describe('withoutCoveredObstructionFallbacks', () => {
	it('wählt den abgedeckten Auffangtatbestand ab und behält die übrige Reihenfolge', () => {
		expect(
			withoutCoveredObstructionFallbacks(
				['halteverbot', 'sorgfalt-behinderung', 'gehweg'],
				INCIDENT_TYPES
			)
		).toEqual(['halteverbot', 'gehweg']);
	});

	it('behält ihn neben Verstößen ohne Behinderungsstufe', () => {
		expect(
			withoutCoveredObstructionFallbacks(['parkscheibe', 'sorgfalt-behinderung'], INCIDENT_TYPES)
		).toEqual(['parkscheibe', 'sorgfalt-behinderung']);
	});
});

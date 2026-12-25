import { describe, expect, it } from 'vitest';
import { CITIES } from '#lib/config/cities.ts';
import { CLAIM } from './claim.ts';

describe('CLAIM', () => {
	it.each(Object.values(CITIES).map((city) => city.label))('nennt %s', (label) => {
		const nameWithoutAddition = label.replace(/ \(.+\)$/, '');
		expect(CLAIM).toContain(nameWithoutAddition);
	});
});

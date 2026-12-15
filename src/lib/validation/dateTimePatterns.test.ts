import { describe, expect, it } from 'vitest';
import { ISO_DATE_PATTERN, TIME_OF_DAY_PATTERN } from './dateTimePatterns.ts';

describe('ISO_DATE_PATTERN', () => {
	it.each(['2026-03-01', '1999-12-31'])('akzeptiert %s', (value) => {
		expect(ISO_DATE_PATTERN.test(value)).toBe(true);
	});

	it.each(['01.03.2026', '2026-3-1', '2026-03-01T10:00', ''])('lehnt %s ab', (value) => {
		expect(ISO_DATE_PATTERN.test(value)).toBe(false);
	});
});

describe('TIME_OF_DAY_PATTERN', () => {
	it.each(['00:00', '09:05', '23:59'])('akzeptiert %s', (value) => {
		expect(TIME_OF_DAY_PATTERN.test(value)).toBe(true);
	});

	it.each(['24:00', '9:05', '12:60', '12:30:00', ''])('lehnt %s ab', (value) => {
		expect(TIME_OF_DAY_PATTERN.test(value)).toBe(false);
	});
});

import { describe, expect, it } from 'vitest';
import {
	formatPreviousReportLine,
	MAX_PREVIOUS_REPORTS_ACCEPTED,
	sanitizePreviousReports,
	sortPreviousReports,
	type PreviousReport
} from './previousReport';

const report = (overrides: Partial<PreviousReport> = {}): PreviousReport => ({
	date: '2026-12-03',
	time: '18:15',
	location: 'Domkloster 4, 50667 Köln',
	source: 'incident',
	...overrides
});

describe('formatPreviousReportLine', () => {
	it('zeigt Datum, Uhrzeit und Ort', () => {
		expect(formatPreviousReportLine(report())).toBe(
			'03.12.2026, 18:15 Uhr · Domkloster 4, 50667 Köln'
		);
	});

	it('zeigt bei einem Parkverstoß die Zeitspanne', () => {
		expect(formatPreviousReportLine(report({ endTime: '19:40' }))).toBe(
			'03.12.2026, 18:15–19:40 Uhr · Domkloster 4, 50667 Köln'
		);
	});

	it('kennzeichnet alte Einträge ohne Tatzeit als „gemeldet am“', () => {
		expect(formatPreviousReportLine(report({ time: undefined, source: 'submission' }))).toBe(
			'gemeldet am 03.12.2026 · Domkloster 4, 50667 Köln'
		);
	});

	it('lässt einen leeren Ort weg', () => {
		expect(formatPreviousReportLine(report({ location: '' }))).toBe('03.12.2026, 18:15 Uhr');
	});
});

describe('sortPreviousReports', () => {
	it('sortiert nach Tatdatum und Uhrzeit, älteste zuerst', () => {
		const sorted = sortPreviousReports([
			report({ date: '2026-12-10', time: '07:50' }),
			report({ date: '2026-12-03', time: '18:15' }),
			report({ date: '2026-12-03', time: '09:00' })
		]);
		expect(sorted.map((r) => `${r.date} ${r.time}`)).toEqual([
			'2026-12-03 09:00',
			'2026-12-03 18:15',
			'2026-12-10 07:50'
		]);
	});
});

describe('sanitizePreviousReports', () => {
	it('verwirft Unbrauchbares und kürzt Freitext auf eine Zeile', () => {
		const result = sanitizePreviousReports([
			report({ location: 'A\nB   C' }),
			{ date: '2026-02-31', source: 'incident', location: '' },
			{ date: '2026-12-03', source: 'hacker', location: '' },
			{ date: '2026-12-04', time: '99:99', endTime: '10:00', source: 'photo', location: 'x' },
			'kein Objekt'
		]);
		expect(result).toEqual([
			{ date: '2026-12-03', time: '18:15', location: 'A B C', source: 'incident' },
			{ date: '2026-12-04', location: 'x', source: 'photo' }
		]);
	});

	it('begrenzt Anzahl und Ortslänge', () => {
		const many = Array.from({ length: 80 }, () => report({ location: 'x'.repeat(500) }));
		const result = sanitizePreviousReports(many);
		expect(result).toHaveLength(MAX_PREVIOUS_REPORTS_ACCEPTED);
		expect(result[0].location).toHaveLength(200);
	});

	it('behält bei Überschreitung der Obergrenze die neuesten Meldungen', () => {
		const ascending = Array.from({ length: 60 }, (_, index) =>
			report({
				date: '2026-01-01',
				time: `${String(index % 24).padStart(2, '0')}:00`,
				location: ''
			})
		).map((entry, index) => ({
			...entry,
			date: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10)
		}));
		const result = sanitizePreviousReports(ascending);
		expect(result).toHaveLength(MAX_PREVIOUS_REPORTS_ACCEPTED);
		expect(result[0].date).toBe(ascending[10].date);
		expect(result.at(-1)?.date).toBe(ascending[59].date);
	});

	it('liefert bei Nicht-Arrays eine leere Liste', () => {
		expect(sanitizePreviousReports({ date: '2026-12-03' })).toEqual([]);
		expect(sanitizePreviousReports(undefined)).toEqual([]);
	});
});

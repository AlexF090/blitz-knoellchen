import { describe, expect, it } from 'vitest';
import type { PreviousReport } from '#lib/history/previousReport.ts';
import {
	buildPreviousReportsParagraph,
	MAX_LISTED_PREVIOUS_REPORTS
} from './previousReportsSection';

const report = (overrides: Partial<PreviousReport> = {}): PreviousReport => ({
	date: '2026-12-03',
	time: '18:15',
	location: 'Domkloster 4, 50667 Köln',
	source: 'incident',
	...overrides
});

describe('buildPreviousReportsParagraph', () => {
	it('bleibt ohne Meldungen leer', () => {
		expect(buildPreviousReportsParagraph(undefined)).toBe('');
		expect(buildPreviousReportsParagraph([])).toBe('');
	});

	it('nennt eine Meldung mit Uhrzeit und Ort', () => {
		expect(buildPreviousReportsParagraph([report()])).toBe(
			'Dieses Fahrzeug habe ich bereits am 03.12.2026 um 18:15 Uhr (Domkloster 4, 50667 Köln) falsch geparkt festgestellt und angezeigt.'
		);
	});

	it('zählt zwei Meldungen mit „und“ und drei mit Komma auf', () => {
		const text = buildPreviousReportsParagraph([
			report({ date: '2026-12-03' }),
			report({ date: '2026-12-05', time: '07:50', location: '' }),
			report({ date: '2026-12-10', time: '08:00', endTime: '09:30', location: '' })
		]);
		expect(text).toContain(
			'am 03.12.2026 um 18:15 Uhr (Domkloster 4, 50667 Köln), am 05.12.2026 um 07:50 Uhr und am 10.12.2026 von 08:00 bis 09:30 Uhr falsch'
		);
	});

	it('kennzeichnet alte Einträge ohne Tatzeit als Datum der Anzeige', () => {
		expect(
			buildPreviousReportsParagraph([report({ time: undefined, source: 'submission' })])
		).toContain('am 03.12.2026 (Datum der Anzeige, Domkloster 4, 50667 Köln)');
	});

	it('begrenzt die genannten Meldungen und zählt den Rest', () => {
		const reports = Array.from({ length: MAX_LISTED_PREVIOUS_REPORTS + 3 }, (_, index) =>
			report({ date: `2026-11-${String(index + 1).padStart(2, '0')}`, location: '' })
		);
		const text = buildPreviousReportsParagraph(reports);
		expect(text).toContain('sowie 3 weitere Male');
		// Die ältesten drei entfallen, die neuesten bleiben.
		expect(text).not.toContain('01.11.2026');
		expect(text).toContain('13.11.2026');
	});
});

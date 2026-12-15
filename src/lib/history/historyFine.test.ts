import { describe, expect, it } from 'vitest';
import { CITIES } from '#lib/config/cities.ts';
import type { HistoryEntry } from './db';
import { estimateHistoryEntryFine } from './historyFine.ts';

const incidentTypes = CITIES.koeln.incidentTypes;

const makeEntry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
	id: 'entry-1',
	timestamp: 0,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4, 50667 Köln',
	incidentTypeLabels: ['Halten/Parken auf dem Gehweg'],
	thumbnails: [],
	...overrides
});

describe('estimateHistoryEntryFine', () => {
	it('nimmt die gespeicherte Schätzung', () => {
		expect(
			estimateHistoryEntryFine(makeEntry({ fineEstimate: { min: 1, max: 2 } }), incidentTypes)
		).toEqual({ min: 1, max: 2 });
	});

	it('rekonstruiert ältere Einträge über die Labels mit dem Park-Satz', () => {
		expect(estimateHistoryEntryFine(makeEntry(), incidentTypes)).toEqual({ min: 55, max: 55 });
		expect(
			estimateHistoryEntryFine(
				makeEntry({ impairmentLabels: ['Gehweg vollständig blockiert'] }),
				incidentTypes
			)
		).toEqual({ min: 55, max: 70 });
	});

	it('liefert null, wenn ein Label nicht mehr zur Konfiguration passt', () => {
		expect(
			estimateHistoryEntryFine(
				makeEntry({ incidentTypeLabels: ['Parken auf dem Gehweg'] }),
				incidentTypes
			)
		).toBeNull();
	});
});

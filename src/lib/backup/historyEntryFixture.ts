import type { HistoryEntry, HistoryIncident } from '#lib/history/db.ts';

/** Vollständiger Vorfall für Tests zum Abgleich einer Sicherung. */
export const makeIncident = (overrides: Partial<HistoryIncident> = {}): HistoryIncident => ({
	cityId: 'koeln',
	timeMode: 'halteverstoss',
	date: '2026-12-18',
	time: '07:51',
	location: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' },
	licensePlateCountry: 'D',
	licensePlate: 'K-AB1234',
	vehicleType: 'PKW',
	make: 'Volkswagen',
	color: 'Grau',
	incidentTypeIds: ['gehweg'],
	incidentTypeLabels: ['Gehweg'],
	impairmentIds: [],
	impairmentLabels: [],
	endangeredPersonIds: [],
	endangeredPersonLabels: [],
	mentionPreviousReports: false,
	email: { recipient: 'amt@example.org', mode: 'demo', subject: 'Anzeige', body: 'Text' },
	...overrides
});

/** Historie-Eintrag für Tests zum Abgleich einer Sicherung. */
export const makeHistoryEntry = (
	id: string,
	overrides: Partial<HistoryEntry> = {}
): HistoryEntry => ({
	id,
	timestamp: 1,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4',
	incidentTypeLabels: ['Gehweg'],
	thumbnails: [],
	...overrides
});

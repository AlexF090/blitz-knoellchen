import { describe, expect, it } from 'vitest';
import { listCitiesWithoutRecipient, listReportRecipients } from './reportRecipients.ts';

const live = (cityId: string) => `${cityId}@example.org`;
const demo = () => 'demo@example.org';

describe('listReportRecipients', () => {
	it('nennt je Stadt die eigene Bußgeldstelle in der Reihenfolge der Fahrzeuge', () => {
		expect(
			listReportRecipients(
				[
					{ locationPostcode: '53111' },
					{ locationPostcode: '50667' },
					{ locationPostcode: '53113' }
				],
				live
			)
		).toEqual([
			{ email: 'bonn@example.org', cityLabels: ['Bonn'] },
			{ email: 'koeln@example.org', cityLabels: ['Köln'] }
		]);
	});

	it('fasst im Demo-Modus alle Städte unter der Test-Adresse zusammen', () => {
		expect(
			listReportRecipients([{ locationPostcode: '53721' }, { locationPostcode: '50667' }], demo)
		).toEqual([{ email: 'demo@example.org', cityLabels: ['Siegburg', 'Köln'] }]);
	});

	it('folgt der manuellen Auswahl', () => {
		expect(listReportRecipients([{ locationPostcode: '51467', cityId: 'koeln' }], live)).toEqual([
			{ email: 'koeln@example.org', cityLabels: ['Köln'] }
		]);
	});

	it('übergeht Fahrzeuge ohne zuständige Stadt oder ohne Empfänger', () => {
		expect(
			listReportRecipients(
				[{ locationPostcode: '50354' }, { locationPostcode: '50667' }],
				() => null
			)
		).toEqual([]);
	});
});

describe('listCitiesWithoutRecipient', () => {
	const onlyKoeln = (cityId: string) => (cityId === 'koeln' ? 'koeln@example.org' : null);

	it('nennt jede zuständige Stadt ohne Empfänger einmal', () => {
		expect(
			listCitiesWithoutRecipient(
				[
					{ locationPostcode: '53111' },
					{ locationPostcode: '50667' },
					{ locationPostcode: '53113' },
					{ locationPostcode: '53721' }
				],
				onlyKoeln
			)
		).toEqual(['Bonn', 'Siegburg']);
	});

	it('übergeht Fahrzeuge ohne zuständige Stadt und liefert leer, wenn alle Empfänger haben', () => {
		expect(
			listCitiesWithoutRecipient(
				[{ locationPostcode: '50354' }, { locationPostcode: '50667' }],
				onlyKoeln
			)
		).toEqual([]);
	});
});

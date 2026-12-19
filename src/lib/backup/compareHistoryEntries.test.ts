import { describe, expect, it } from 'vitest';
import { diffHistoryEntries } from './compareHistoryEntries.ts';
import { makeHistoryEntry as makeEntry, makeIncident } from './historyEntryFixture.ts';

describe('diffHistoryEntries', () => {
	it('liefert für gleiche Einträge keine Abweichung', async () => {
		const entry = makeEntry('a', { incident: makeIncident() });
		expect(await diffHistoryEntries(entry, { ...entry })).toEqual([]);
	});

	it('nennt jedes abweichende Feld mit beiden Werten', async () => {
		const differences = await diffHistoryEntries(
			makeEntry('a', {
				timestamp: Date.UTC(2026, 11, 18, 6, 51),
				licensePlate: 'K-AB1234',
				licensePlateCountry: 'D',
				incidentTypeLabels: ['Gehweg'],
				fineEstimate: { min: 55, max: 55 }
			}),
			makeEntry('a', {
				timestamp: Date.UTC(2026, 11, 18, 7, 0),
				incidentTypeLabels: ['Gehweg', 'Halteverbot'],
				notes: 'Neu'
			})
		);
		expect(differences).toEqual([
			{ label: 'Gesendet am', localValue: '18.12.2026, 07:51', incomingValue: '18.12.2026, 08:00' },
			{ label: 'Kennzeichen', localValue: 'K-AB1234 (D)', incomingValue: '–' },
			{ label: 'Verstöße', localValue: 'Gehweg', incomingValue: 'Gehweg, Halteverbot' },
			{ label: 'Notizen', localValue: '–', incomingValue: 'Neu' },
			{ label: 'Bußgeld', localValue: '55–55 €', incomingValue: '–' }
		]);
	});

	it('zeigt Vorfall-Angaben wie Stadt, Tatzeit und E-Mail lesbar an', async () => {
		const differences = await diffHistoryEntries(
			makeEntry('a', { incident: makeIncident() }),
			makeEntry('a', {
				incident: makeIncident({
					cityId: 'unbekannt',
					time: '07:51',
					endTime: '08:10',
					timeMode: 'parkverstoss',
					email: { recipient: 'b@example.org', mode: 'demo', subject: 'Anzeige', body: 'Anders' }
				})
			})
		);
		expect(differences).toEqual([
			{ label: 'Bußgeldstelle', localValue: 'Köln', incomingValue: 'Unbekannte Bußgeldstelle' },
			{
				label: 'Tatzeit',
				localValue: '18.12.2026, 07:51',
				incomingValue: '18.12.2026, 07:51–08:10'
			},
			{ label: 'Empfänger', localValue: 'amt@example.org', incomingValue: 'b@example.org' },
			{ label: 'E-Mail-Text', localValue: 'Text', incomingValue: 'Anders' }
		]);
	});

	it('meldet Abweichungen ohne eigene Zeile als „Weitere Angaben“', async () => {
		const differences = await diffHistoryEntries(
			makeEntry('a', { incident: makeIncident() }),
			makeEntry('a', {
				incident: makeIncident({
					location: {
						street: 'Domkloster',
						houseNumber: '4',
						postcode: '50667',
						city: 'Köln',
						gps: { lat: 50.9, lon: 6.9 }
					}
				})
			})
		);
		expect(differences).toEqual([
			{ label: 'Weitere Angaben', localValue: 'Stand der App', incomingValue: 'abweichend' }
		]);
	});

	it('meldet eine andere Anzahl Fotos', async () => {
		const photo = new Blob(['x'], { type: 'image/jpeg' });
		const differences = await diffHistoryEntries(
			makeEntry('a', { thumbnails: [photo] }),
			makeEntry('a', { thumbnails: [photo, photo] })
		);
		expect(differences).toEqual([
			{ label: 'Fotos', localValue: '1 Foto', incomingValue: '2 Fotos' }
		]);
	});

	it('hält byteweise gleiche Fotos für gleich', async () => {
		const differences = await diffHistoryEntries(
			makeEntry('a', { thumbnails: [new Blob(['x'], { type: 'image/jpeg' })] }),
			makeEntry('a', { thumbnails: [new Blob(['x'], { type: 'image/jpeg' })] })
		);
		expect(differences).toEqual([]);
	});

	it('unterscheidet Fotos mit anderem Medientyp', async () => {
		const differences = await diffHistoryEntries(
			makeEntry('a', { thumbnails: [new Blob(['x'], { type: 'image/jpeg' })] }),
			makeEntry('a', { thumbnails: [new Blob(['x'], { type: 'image/png' })] })
		);
		expect(differences.map((difference) => difference.label)).toEqual(['Fotos']);
	});
});

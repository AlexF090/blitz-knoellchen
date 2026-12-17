import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { HistoryEntry, HistoryIncident } from '#lib/history/db.ts';

const listEntriesMock = vi.fn(async () => [] as HistoryEntry[]);
const deleteEntryMock = vi.fn(async (id: string) => {
	void id;
});
const clearEntriesMock = vi.fn(async () => {});
const addEntryMock = vi.fn(async (entry: HistoryEntry) => {
	void entry;
});
vi.mock('#lib/history/db.ts', () => ({
	listEntries: () => listEntriesMock(),
	deleteEntry: (id: string) => deleteEntryMock(id),
	clearEntries: () => clearEntriesMock(),
	addEntry: (entry: HistoryEntry) => addEntryMock(entry),
	getProfile: async () => undefined,
	saveProfile: async () => {}
}));

const makeEntry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => ({
	id: crypto.randomUUID(),
	timestamp: Date.now(),
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4, 50667 Köln',
	incidentTypeLabels: ['Parken auf dem Gehweg'],
	licensePlate: 'K-AB1234',
	make: 'BMW',
	color: 'Rot',
	thumbnails: [],
	...overrides
});

describe('Historie-Seite', () => {
	afterEach(() => {
		vi.clearAllMocks();
	});

	it('zeigt einen Lade-Status und danach die leere Historie', async () => {
		listEntriesMock.mockResolvedValueOnce([]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByText('Noch keine Anzeigen versendet.')).toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Alle löschen' }))
			.not.toBeInTheDocument();
	});

	it('nennt die Bußgeldstelle, an die die Anzeige ging', async () => {
		const incident: HistoryIncident = {
			cityId: 'bonn',
			timeMode: 'halteverstoss',
			date: '2026-12-01',
			time: '18:15',
			location: { street: 'Markt', postcode: '53111', city: 'Bonn' },
			licensePlateCountry: 'D',
			licensePlate: 'BN-AB1234',
			vehicleType: 'PKW',
			make: 'VW',
			color: 'Rot',
			incidentTypeIds: [],
			incidentTypeLabels: [],
			impairmentIds: [],
			impairmentLabels: [],
			endangeredPersonIds: [],
			endangeredPersonLabels: [],
			mentionPreviousReports: false,
			email: { recipient: 'demo@example.org', mode: 'demo', subject: 'S', body: 'B' }
		};
		listEntriesMock.mockResolvedValueOnce([makeEntry({ incident }), makeEntry()]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByText('Bußgeldstelle Bonn')).toBeInTheDocument();
		expect(page.getByText(/^Bußgeldstelle/).elements()).toHaveLength(1);
	});

	it('zeigt Behinderung und gefährdete Personen, wenn der Eintrag sie enthält', async () => {
		listEntriesMock.mockResolvedValueOnce([
			makeEntry({
				impairmentLabels: ['Gehweg vollständig blockiert'],
				endangeredPersonLabels: ['Kinder auf dem Schulweg', 'Radfahrende']
			})
		]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect
			.element(page.getByText(/Ausmaß der Behinderung:/))
			.toMatchTextContent('Gehweg vollständig blockiert');
		await expect
			.element(page.getByText(/Gefährdete Personen:/))
			.toMatchTextContent('Kinder auf dem Schulweg, Radfahrende');
	});

	it('zeigt die Notiz zu gefährdeten Personen auch ohne gewählte Gruppe', async () => {
		listEntriesMock.mockResolvedValueOnce([
			makeEntry({ endangeredPersonsNote: '  Seniorengruppe am Überweg  ' })
		]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect
			.element(page.getByText(/Weitere Angaben zu gefährdeten Personen:/))
			.toHaveTextContent('Weitere Angaben zu gefährdeten Personen: Seniorengruppe am Überweg');
		await expect.element(page.getByText(/Gefährdete Personen:/)).not.toBeInTheDocument();
	});

	it('rendert Einträge älterer App-Versionen ohne die neuen Felder', async () => {
		listEntriesMock.mockResolvedValueOnce([makeEntry()]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).toBeInTheDocument();
		await expect.element(page.getByText(/Ausmaß der Behinderung:/)).not.toBeInTheDocument();
		await expect.element(page.getByText(/Gefährdete Personen:/)).not.toBeInTheDocument();
	});

	it('löscht einen einzelnen Eintrag nach Bestätigung', async () => {
		const entry = makeEntry();
		listEntriesMock.mockResolvedValueOnce([entry]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Eintrag löschen' }));
		const dialog = page.getByRole('dialog', { name: 'Eintrag löschen?' });
		await expect.element(dialog).toBeInTheDocument();

		await userEvent.click(dialog.getByRole('button', { name: 'Löschen' }));

		expect(deleteEntryMock).toHaveBeenCalledWith(entry.id);
		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).not.toBeInTheDocument();
	});

	it('bricht das Löschen eines einzelnen Eintrags ab, wenn abgebrochen wird', async () => {
		const entry = makeEntry();
		listEntriesMock.mockResolvedValueOnce([entry]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);
		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Eintrag löschen' }));
		const dialog = page.getByRole('dialog', { name: 'Eintrag löschen?' });
		await userEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }));

		expect(deleteEntryMock).not.toHaveBeenCalled();
		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).toBeInTheDocument();
	});

	it('zeigt Beweisfotos an und öffnet sie in der Bildansicht', async () => {
		const entry = makeEntry({
			licensePlate: undefined,
			thumbnails: [new Blob(['x'], { type: 'image/jpeg' })]
		});
		listEntriesMock.mockResolvedValueOnce([entry]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		const thumbButton = page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' });
		await expect.element(thumbButton).toBeInTheDocument();
		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).not.toBeInTheDocument();

		await userEvent.click(thumbButton);
		const viewerDialog = page.getByRole('dialog', { name: 'Bildansicht' });
		await expect.element(viewerDialog).toBeInTheDocument();

		await userEvent.click(viewerDialog.getByRole('button', { name: 'Bild schließen' }));
		await expect.element(viewerDialog).not.toBeInTheDocument();
	});

	it('zeigt das Kennzeichen im Alt-Text der Bildansicht, wenn eines hinterlegt ist', async () => {
		const entry = makeEntry({ thumbnails: [new Blob(['x'], { type: 'image/jpeg' })] });
		listEntriesMock.mockResolvedValueOnce([entry]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));
		await expect
			.element(page.getByRole('img', { name: 'Beweisfoto 1 von 1 zu Kennzeichen K-AB1234' }))
			.toBeInTheDocument();
	});

	it('löscht alle Einträge nach Bestätigung', async () => {
		listEntriesMock.mockResolvedValueOnce([makeEntry(), makeEntry()]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		const deleteAllButton = page.getByRole('button', { name: 'Alle löschen' });
		await expect.element(deleteAllButton).toBeInTheDocument();
		await userEvent.click(deleteAllButton);

		const dialog = page.getByRole('dialog', { name: 'Alle Einträge löschen?' });
		await expect.element(dialog).toMatchTextContent('2 Einträge');
		await userEvent.click(dialog.getByRole('button', { name: 'Alle löschen' }));

		expect(clearEntriesMock).toHaveBeenCalled();
		await expect.element(page.getByText('Noch keine Anzeigen versendet.')).toBeInTheDocument();
	});

	it('bricht das Löschen aller Einträge ab, wenn abgebrochen wird', async () => {
		listEntriesMock.mockResolvedValueOnce([makeEntry(), makeEntry()]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await userEvent.click(page.getByRole('button', { name: 'Alle löschen' }));
		const dialog = page.getByRole('dialog', { name: 'Alle Einträge löschen?' });
		await userEvent.click(dialog.getByRole('button', { name: 'Abbrechen' }));

		expect(clearEntriesMock).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Alle löschen' })).toBeInTheDocument();
	});

	it('übernimmt beim Wiederherstellen neue Einträge und zeigt sie in der Liste', async () => {
		const existing = makeEntry({ id: 'vorhanden' });
		const imported = makeEntry({ id: 'neu', licensePlate: 'D-EF5678' });
		listEntriesMock.mockResolvedValueOnce([existing]);
		listEntriesMock.mockResolvedValueOnce([existing]);
		listEntriesMock.mockResolvedValueOnce([imported, existing]);
		const { default: HistoriePage } = await import('./+page.svelte');
		const { serializeBackup } = await import('#lib/backup/backupSchema.ts');
		const text = await serializeBackup([imported, existing], undefined);

		await render(HistoriePage);
		await userEvent.upload(
			page.getByLabelText('Sicherungsdatei auswählen'),
			new File([text], 'sicherung.json', { type: 'application/json' })
		);

		await expect
			.element(page.getByRole('status').filter({ hasText: 'neue' }))
			.toMatchTextContent('1 neue Meldung übernommen, 1 bereits vorhanden.');
		await expect.element(page.getByText('D-EF5678 · BMW · Rot')).toBeInTheDocument();
		expect(addEntryMock).toHaveBeenCalledTimes(1);
		expect(addEntryMock).toHaveBeenCalledWith(expect.objectContaining({ id: 'neu' }));
	});

	it('zeigt bei einer kaputten Sicherungsdatei einen Fehler und schreibt nichts', async () => {
		listEntriesMock.mockResolvedValue([]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);
		await userEvent.upload(
			page.getByLabelText('Sicherungsdatei auswählen'),
			new File(['{kaputt'], 'sicherung.json', { type: 'application/json' })
		);

		await expect.element(page.getByRole('alert')).toMatchTextContent('keine gültige Sicherung');
		expect(addEntryMock).not.toHaveBeenCalled();
		listEntriesMock.mockReset();
		listEntriesMock.mockImplementation(async () => []);
	});

	it('meldet einen Ladefehler, lässt „Wiederherstellen“ erreichbar und lädt auf Wunsch erneut', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { promise: retryResult, resolve: finishRetry } = Promise.withResolvers<HistoryEntry[]>();
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB gesperrt'));
		listEntriesMock.mockReturnValueOnce(retryResult);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect
			.element(
				page.getByRole('alert').filter({ hasText: 'Die Historie konnte nicht geladen werden.' })
			)
			.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible();
		expect(consoleError).toHaveBeenCalledWith(
			'Historie konnte nicht geladen werden',
			expect.any(Error)
		);

		const retryButton = page.getByRole('button', { name: 'Erneut versuchen' });
		await userEvent.click(retryButton);

		await expect.element(retryButton).toHaveAttribute('aria-disabled', 'true');
		await expect.element(retryButton).toHaveFocus();
		await expect.element(retryButton).toHaveAccessibleDescription('Historie wird geladen…');
		await expect.element(page.getByRole('button', { name: 'Wiederherstellen' })).toBeVisible();
		await expect.element(page.getByText('Noch keine Anzeigen versendet.')).not.toBeInTheDocument();

		finishRetry([makeEntry()]);

		await expect.element(page.getByRole('main')).toHaveFocus();
		await expect
			.element(page.getByText('Die Historie konnte nicht geladen werden.'))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('K-AB1234 · BMW · Rot')).toBeInTheDocument();
		consoleError.mockRestore();
	});

	it('behält Fehlermeldung und Fokus, wenn auch der erneute Versuch scheitert', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB gesperrt'));
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB weiter gesperrt'));
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);
		const failureAlert = page
			.getByRole('alert')
			.filter({ hasText: 'Die Historie konnte nicht geladen werden.' });
		const firstAlertElement = failureAlert.element();
		const retryButton = page.getByRole('button', { name: 'Erneut versuchen' });
		await userEvent.click(retryButton);

		await expect.element(retryButton).toHaveAttribute('aria-disabled', 'false');
		// Neu eingefügt, damit Bildschirmleser den erneuten Fehlschlag ansagen.
		expect(failureAlert.element()).not.toBe(firstAlertElement);
		await expect.element(retryButton).toHaveFocus();
		await expect
			.element(page.getByText('Die Historie konnte nicht geladen werden.'))
			.toBeInTheDocument();
		expect(consoleError).toHaveBeenCalledTimes(2);
		consoleError.mockRestore();
	});

	it('nimmt die Fehlermeldung zurück, wenn nach einem Ladefehler ein Import gelingt', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const imported = makeEntry({ id: 'neu', licensePlate: 'D-EF5678' });
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB gesperrt'));
		listEntriesMock.mockResolvedValueOnce([]);
		listEntriesMock.mockResolvedValueOnce([imported]);
		const { default: HistoriePage } = await import('./+page.svelte');
		const { serializeBackup } = await import('#lib/backup/backupSchema.ts');
		const text = await serializeBackup([imported], undefined);

		await render(HistoriePage);
		await expect
			.element(page.getByText('Die Historie konnte nicht geladen werden.'))
			.toBeInTheDocument();
		await userEvent.upload(
			page.getByLabelText('Sicherungsdatei auswählen'),
			new File([text], 'sicherung.json', { type: 'application/json' })
		);

		await expect.element(page.getByText('D-EF5678 · BMW · Rot')).toBeInTheDocument();
		await expect
			.element(page.getByText('Die Historie konnte nicht geladen werden.'))
			.not.toBeInTheDocument();
		consoleError.mockRestore();
	});

	it('übernimmt bei gleichzeitigem erneuten Versuch und Import nur den jüngeren Ladevorgang', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const imported = makeEntry({ id: 'neu', licensePlate: 'D-EF5678' });
		const { promise: retryResult, reject: failRetry } = Promise.withResolvers<HistoryEntry[]>();
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB gesperrt'));
		listEntriesMock.mockReturnValueOnce(retryResult);
		listEntriesMock.mockResolvedValueOnce([]);
		listEntriesMock.mockResolvedValueOnce([imported]);
		const { default: HistoriePage } = await import('./+page.svelte');
		const { serializeBackup } = await import('#lib/backup/backupSchema.ts');
		const text = await serializeBackup([imported], undefined);

		await render(HistoriePage);
		await userEvent.click(page.getByRole('button', { name: 'Erneut versuchen' }));
		await userEvent.upload(
			page.getByLabelText('Sicherungsdatei auswählen'),
			new File([text], 'sicherung.json', { type: 'application/json' })
		);
		await expect.element(page.getByText('D-EF5678 · BMW · Rot')).toBeInTheDocument();

		failRetry(new Error('IndexedDB weiter gesperrt'));

		await expect
			.poll(() => consoleError.mock.calls.map(([message]) => message))
			.toContain('Überholter Ladevorgang der Historie gescheitert');
		await expect
			.element(page.getByText('Die Historie konnte nicht geladen werden.'))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('D-EF5678 · BMW · Rot')).toBeInTheDocument();
		consoleError.mockRestore();
	});

	it('klappt „Sicherung & Abgleich“ zu, sobald die Historie Einträge hat', async () => {
		listEntriesMock.mockResolvedValueOnce([makeEntry()]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect
			.element(page.getByRole('button', { name: 'Sicherung & Abgleich' }))
			.toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByRole('button', { name: 'Sichern' })).not.toBeInTheDocument();
	});

	it('zeigt „Sicherung & Abgleich“ ohne Einträge als feste Box ohne Aufklapp-Schalter', async () => {
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByRole('button', { name: 'Sichern' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Sicherung & Abgleich' }))
			.not.toBeInTheDocument();
	});

	it('zeigt je Eintrag Bußgeld, Gebühren und Gesamtbetrag und unten die Summe aller Meldungen', async () => {
		listEntriesMock.mockResolvedValueOnce([
			makeEntry({ fineEstimate: { min: 70, max: 70 } }),
			makeEntry({ fineEstimate: { min: 10, max: 15 } }),
			makeEntry({ incidentTypeLabels: ['Unbekannter alter Verstoß'] })
		]);
		const { default: HistoriePage } = await import('./+page.svelte');

		await render(HistoriePage);

		await expect.element(page.getByText('ca. 98,50 €').first()).toBeInTheDocument();
		await expect
			.element(page.getByText('keine (Verwarnungsgeld bis 55 €)').first())
			.toBeInTheDocument();
		const total = page.getByRole('region', { name: 'Summe aller Meldungen' });
		await expect.element(total).toMatchTextContent('3 Meldungen');
		// 70 € + 10–15 €; nur der erste Bescheid kostet Gebühren.
		await expect.element(total).toMatchTextContent('ca. 80–85 €');
		await expect.element(total).toMatchTextContent('25 € + 3,50 € = 28,50 €');
		await expect.element(total).toMatchTextContent('ca. 108,50–113,50 €');
		await expect.element(total).toMatchTextContent('Davon 1 ohne Schätzung');
	});
});

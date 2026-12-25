import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { HistoryEntry, UserProfile } from '#lib/history/db.ts';

const listEntriesMock = vi.fn(async () => [] as HistoryEntry[]);
const addEntryMock = vi.fn(async (entry: HistoryEntry) => {
	void entry;
});
const getProfileMock = vi.fn(async () => undefined as UserProfile | undefined);
const saveProfileMock = vi.fn(async (profile: UserProfile) => {
	void profile;
});
const deliverBackupMock = vi.fn(async () => 'downloaded' as 'shared' | 'downloaded' | 'cancelled');

vi.mock('#lib/history/db.ts', () => ({
	listEntries: () => listEntriesMock(),
	addEntry: (entry: HistoryEntry) => addEntryMock(entry),
	getProfile: () => getProfileMock(),
	saveProfile: (profile: UserProfile) => saveProfileMock(profile)
}));
vi.mock('#lib/backup/shareBackup.ts', () => ({
	buildBackupFileName: () => 'sicherung.json',
	deliverBackup: () => deliverBackupMock()
}));

const profile: UserProfile = {
	firstName: 'Max',
	lastName: 'Mustermann',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'max@example.com'
};

const entry: HistoryEntry = {
	id: 'e1',
	timestamp: 1,
	firstName: 'Max',
	lastName: 'Mustermann',
	locationAddress: 'Domkloster 4',
	incidentTypeLabels: ['Gehweg'],
	thumbnails: []
};

const uploadBackup = async (profileInFile: UserProfile | undefined, history = [entry]) => {
	const { serializeBackup } = await import('#lib/backup/backupSchema.ts');
	const text = await serializeBackup(history, profileInFile);
	await userEvent.upload(
		page.getByLabelText('Sicherungsdatei auswählen'),
		new File([text], 'sicherung.json', { type: 'application/json' })
	);
};

const renderSection = async (collapsible = false) => {
	const onImported = vi.fn();
	const { default: BackupSection } = await import('./BackupSection.svelte');
	await render(BackupSection, { onImported, collapsible });
	return onImported;
};

describe('BackupSection', () => {
	afterEach(() => {
		vi.clearAllMocks();
		listEntriesMock.mockImplementation(async () => []);
		getProfileMock.mockImplementation(async () => undefined);
	});

	it('meldet, dass es nichts zu sichern gibt', async () => {
		await renderSection();
		await userEvent.click(page.getByRole('button', { name: 'Sichern' }));
		await expect.element(page.getByRole('status')).toMatchTextContent('nichts zu sichern');
		expect(deliverBackupMock).not.toHaveBeenCalled();
	});

	it.each([
		['downloaded', 'als Datei heruntergeladen'],
		['shared', 'weitergegeben']
	] as const)('meldet nach dem Sichern (%s)', async (delivery, message) => {
		listEntriesMock.mockResolvedValueOnce([entry]);
		deliverBackupMock.mockResolvedValueOnce(delivery);
		await renderSection();
		await userEvent.click(page.getByRole('button', { name: 'Sichern' }));
		await expect.element(page.getByRole('status')).toMatchTextContent(message);
	});

	it('bleibt still, wenn das Teilen abgebrochen wird', async () => {
		listEntriesMock.mockResolvedValueOnce([entry]);
		deliverBackupMock.mockResolvedValueOnce('cancelled');
		await renderSection();
		await userEvent.click(page.getByRole('button', { name: 'Sichern' }));
		await vi.waitFor(() => expect(deliverBackupMock).toHaveBeenCalled());
		await expect.element(page.getByRole('status')).toHaveTextContent('');
	});

	it('zeigt einen Fehler, wenn das Sichern scheitert', async () => {
		listEntriesMock.mockRejectedValueOnce(new Error('IndexedDB nicht verfügbar'));
		await renderSection();
		await userEvent.click(page.getByRole('button', { name: 'Sichern' }));
		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Die Sicherung konnte nicht erstellt werden.');
	});

	it('übernimmt das Profil automatisch, wenn lokal keines existiert', async () => {
		const onImported = await renderSection();
		await uploadBackup(profile);
		await expect.element(page.getByRole('status')).toMatchTextContent('Profil übernommen.');
		expect(saveProfileMock).toHaveBeenCalledWith(profile);
		expect(onImported).toHaveBeenCalled();
	});

	it('fragt bei abweichendem Profil nach und behält auf Wunsch das lokale', async () => {
		getProfileMock.mockResolvedValue({ ...profile, lastName: 'Lokal' });
		await renderSection();
		await uploadBackup(profile);

		const dialog = page.getByRole('dialog', { name: 'Profil überschreiben?' });
		await expect.element(dialog).toBeInTheDocument();
		await userEvent.click(dialog.getByRole('button', { name: 'Behalten' }));

		expect(saveProfileMock).not.toHaveBeenCalled();
		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Lokales Profil beibehalten.');
	});

	it('behält das lokale Profil, wenn der Dialog mit Escape geschlossen wird', async () => {
		getProfileMock.mockResolvedValue({ ...profile, lastName: 'Lokal' });
		await renderSection();
		await uploadBackup(profile);
		await expect.element(page.getByRole('dialog', { name: 'Profil überschreiben?' })).toBeVisible();

		await userEvent.keyboard('{Escape}');

		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(saveProfileMock).not.toHaveBeenCalled();
	});

	it('überschreibt das lokale Profil nach Bestätigung', async () => {
		getProfileMock.mockResolvedValue({ ...profile, lastName: 'Lokal' });
		await renderSection();
		await uploadBackup(profile);

		const dialog = page.getByRole('dialog', { name: 'Profil überschreiben?' });
		await userEvent.click(dialog.getByRole('button', { name: 'Überschreiben' }));

		expect(saveProfileMock).toHaveBeenCalledWith(profile);
		await expect.element(page.getByRole('status')).toMatchTextContent('Profil überschrieben.');
	});

	it('zeigt einen Fehler, wenn das Profil nicht gespeichert werden kann', async () => {
		getProfileMock.mockResolvedValue({ ...profile, lastName: 'Lokal' });
		saveProfileMock.mockRejectedValueOnce(new Error('voll'));
		await renderSection();
		await uploadBackup(profile);

		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Profil überschreiben?' })
				.getByRole('button', { name: 'Überschreiben' })
		);
		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Das Profil konnte nicht gespeichert werden.');
	});

	it('fragt nicht nach, wenn das Profil übereinstimmt', async () => {
		getProfileMock.mockResolvedValue(profile);
		await renderSection();
		await uploadBackup(profile);
		await expect.element(page.getByRole('status')).toMatchTextContent('1 neue Meldung');
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('ruft bei nur bekannten Einträgen die Neuladung nicht auf', async () => {
		listEntriesMock.mockResolvedValue([entry]);
		const onImported = await renderSection();
		await uploadBackup(undefined);
		await expect.element(page.getByRole('status')).toMatchTextContent('0 neue Meldungen');
		expect(onImported).not.toHaveBeenCalled();
	});

	it('übernimmt nach Rückfrage den abweichenden Stand aus der Sicherung', async () => {
		listEntriesMock.mockResolvedValue([{ ...entry, notes: 'lokal' }]);
		const onImported = await renderSection();
		await uploadBackup(undefined, [
			{ ...entry, notes: 'Sicherung' },
			{ ...entry, id: 'e2' }
		]);

		const dialog = page.getByRole('dialog', { name: 'Sicherung abgleichen' });
		await expect.element(dialog).toMatchTextContent('App: lokal');
		expect(addEntryMock).not.toHaveBeenCalled();
		await userEvent.click(dialog.getByRole('radio', { name: 'Stand der Sicherung übernehmen' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Übernehmen' }));

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent(
				'1 neue Meldung übernommen, 0 bereits vorhanden, 1 Meldung aus der Sicherung aktualisiert.'
			);
		expect(addEntryMock.mock.calls.map(([written]) => [written.id, written.notes])).toEqual([
			['e2', undefined],
			['e1', 'Sicherung']
		]);
		expect(onImported).toHaveBeenCalledTimes(1);
	});

	it('schreibt nichts, wenn der Abgleich abgebrochen wird', async () => {
		listEntriesMock.mockResolvedValue([{ ...entry, notes: 'lokal' }]);
		const onImported = await renderSection();
		await uploadBackup(profile, [entry, { ...entry, id: 'e2' }]);

		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Sicherung abgleichen' })
				.getByRole('button', { name: 'Abbrechen' })
		);

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Wiederherstellen abgebrochen, nichts übernommen.');
		expect(addEntryMock).not.toHaveBeenCalled();
		expect(saveProfileMock).not.toHaveBeenCalled();
		expect(onImported).not.toHaveBeenCalled();
	});

	it('gibt den Fokus nach abgebrochenem Abgleich an „Wiederherstellen“ zurück', async () => {
		listEntriesMock.mockResolvedValue([{ ...entry, notes: 'lokal' }]);
		await renderSection();
		const restoreButton = page.getByRole('button', { name: 'Wiederherstellen' });
		restoreButton.element().focus();
		await uploadBackup(undefined);

		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Sicherung abgleichen' })
				.getByRole('button', { name: 'Abbrechen' })
		);

		await expect.element(page.getByRole('status')).toMatchTextContent('abgebrochen');
		await expect.element(restoreButton).toHaveFocus();
	});

	it('gibt den Fokus nach Abgleich und Profil-Rückfrage an „Wiederherstellen“ zurück', async () => {
		listEntriesMock.mockResolvedValue([{ ...entry, notes: 'lokal' }]);
		getProfileMock.mockResolvedValue({ ...profile, lastName: 'Lokal' });
		await renderSection();
		const restoreButton = page.getByRole('button', { name: 'Wiederherstellen' });
		restoreButton.element().focus();
		await uploadBackup(profile);

		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Sicherung abgleichen' })
				.getByRole('button', { name: 'Übernehmen' })
		);
		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Profil überschreiben?' })
				.getByRole('button', { name: 'Behalten' })
		);

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Lokales Profil beibehalten.');
		await expect.element(restoreButton).toHaveFocus();
	});

	it('meldet einen Teilfehler beim Ersetzen über alle zu schreibenden Meldungen', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		addEntryMock.mockRejectedValueOnce(new Error('voll'));
		listEntriesMock.mockResolvedValue([{ ...entry, notes: 'lokal' }]);
		await renderSection();
		await uploadBackup(undefined, [entry]);

		const dialog = page.getByRole('dialog', { name: 'Sicherung abgleichen' });
		await userEvent.click(dialog.getByRole('radio', { name: 'Stand der Sicherung übernehmen' }));
		await userEvent.click(dialog.getByRole('button', { name: 'Übernehmen' }));

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent(
				'Die Sicherung konnte nur teilweise gespeichert werden (0 von 1 Meldungen).'
			);
		consoleError.mockRestore();
	});

	it('weist eine fremde Datei ab', async () => {
		await renderSection();
		await userEvent.upload(
			page.getByLabelText('Sicherungsdatei auswählen'),
			new File(['{"a":1}'], 'x.json', { type: 'application/json' })
		);
		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('keine Blitz-Knöllchen-Sicherung');
		expect(addEntryMock).not.toHaveBeenCalled();
	});

	it('meldet den Schreibfehler und lädt die Liste nicht neu, wenn nichts geschrieben wurde', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		addEntryMock.mockRejectedValueOnce(new Error('voll'));
		const onImported = await renderSection();
		await uploadBackup(undefined, [entry, { ...entry, id: 'e2' }, { ...entry, id: 'e3' }]);

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent(
				'Die Sicherung konnte nur teilweise gespeichert werden (0 von 3 neuen Meldungen).'
			);
		expect(onImported).not.toHaveBeenCalled();
		expect(consoleError).toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it('ruft die Neuladung auf, wenn vor dem Fehler mindestens ein Eintrag geschrieben wurde', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		addEntryMock.mockImplementationOnce(async () => {});
		addEntryMock.mockRejectedValueOnce(new Error('voll'));
		const onImported = await renderSection();
		await uploadBackup(undefined, [entry, { ...entry, id: 'e2' }]);

		await expect.element(page.getByRole('alert')).toMatchTextContent('(1 von 2 neuen Meldungen)');
		expect(onImported).toHaveBeenCalledTimes(1);
		consoleError.mockRestore();
	});

	it('unterscheidet einen Lesefehler von einem Schreibfehler und protokolliert ihn', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('IndexedDB nicht verfügbar');
		listEntriesMock.mockRejectedValueOnce(failure);
		await renderSection();
		await uploadBackup(undefined);

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Die Sicherung konnte nicht gelesen werden.');
		expect(consoleError).toHaveBeenCalledWith(
			'Sicherungsdatei konnte nicht gelesen werden',
			failure
		);
		expect(addEntryMock).not.toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it('lehnt eine zu große Datei ab, ohne sie zu lesen', async () => {
		await renderSection();
		const file = new File(['{}'], 'riesig.json', { type: 'application/json' });
		Object.defineProperty(file, 'size', { value: 26 * 1024 * 1024 });
		const readText = vi.spyOn(file, 'text');
		// `userEvent.upload` reicht eine Kopie weiter, die ihre Größe nicht behält.
		const input = page.getByLabelText('Sicherungsdatei auswählen').element() as HTMLInputElement;
		Object.defineProperty(input, 'files', { value: [file], configurable: true });
		input.dispatchEvent(new Event('change', { bubbles: true }));

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Die Datei ist zu groß für eine Sicherung (höchstens 25 MB).');
		expect(readText).not.toHaveBeenCalled();
		expect(addEntryMock).not.toHaveBeenCalled();
	});

	it('meldet einen Fehler und protokolliert ihn, wenn das Profil nach dem Einspielen nicht gelesen werden kann', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('Profil nicht lesbar');
		getProfileMock.mockRejectedValueOnce(failure);
		const onImported = await renderSection();
		await uploadBackup(profile);

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Die Meldungen wurden übernommen, das Profil aber nicht.');
		expect(consoleError).toHaveBeenCalledWith(
			'Profil konnte beim Import nicht übernommen werden',
			failure
		);
		expect(addEntryMock).toHaveBeenCalledOnce();
		expect(onImported).toHaveBeenCalledOnce();
		consoleError.mockRestore();
	});

	it('meldet einen Fehler beim Neuladen der Liste, ohne den Import als unvollständig zu melden', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('Neuladen fehlgeschlagen');
		const onImported = vi.fn(async () => {
			throw failure;
		});
		const { default: BackupSection } = await import('./BackupSection.svelte');
		await render(BackupSection, { onImported });
		await uploadBackup(undefined);

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent(
				'Die Meldungen wurden gespeichert, die Liste konnte aber nicht aktualisiert werden. Lade die Seite neu.'
			);
		expect(consoleError).toHaveBeenCalledWith(
			'Liste konnte nach dem Import nicht neu geladen werden',
			failure
		);
		expect(addEntryMock).toHaveBeenCalledOnce();
		consoleError.mockRestore();
	});

	it('öffnet über „Wiederherstellen“ die Dateiauswahl', async () => {
		const openPicker = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
		await renderSection();
		await userEvent.click(page.getByRole('button', { name: 'Wiederherstellen' }));

		expect(openPicker).toHaveBeenCalledOnce();
		openPicker.mockRestore();
	});

	describe('klappbar', () => {
		it('ist ohne Historie eine feste Box ohne Aufklapp-Schalter', async () => {
			await renderSection();

			await expect
				.element(page.getByRole('heading', { name: 'Sicherung & Abgleich' }))
				.toBeInTheDocument();
			await expect
				.element(page.getByRole('button', { name: 'Sicherung & Abgleich' }))
				.not.toBeInTheDocument();
			await expect.element(page.getByRole('button', { name: 'Sichern' })).toBeVisible();
		});

		it('startet mit Historie zugeklappt und klappt über die Überschrift auf und zu', async () => {
			await renderSection(true);
			const toggle = page.getByRole('button', { name: 'Sicherung & Abgleich' });

			await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
			await expect.element(page.getByRole('button', { name: 'Sichern' })).not.toBeInTheDocument();

			await userEvent.click(toggle);
			await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect.element(page.getByRole('button', { name: 'Sichern' })).toBeVisible();

			await userEvent.click(toggle);
			await expect.element(page.getByRole('button', { name: 'Sichern' })).not.toBeInTheDocument();
		});

		it('bleibt nach einem Import offen, auch wenn der Abschnitt dadurch klappbar wird', async () => {
			const onImported = vi.fn();
			const { default: BackupSection } = await import('./BackupSection.svelte');
			const { rerender } = await render(BackupSection, { onImported, collapsible: false });

			await uploadBackup(undefined);
			await expect.element(page.getByRole('status')).toMatchTextContent('1 neue Meldung');
			await rerender({ onImported, collapsible: true });

			await expect
				.element(page.getByRole('button', { name: 'Sicherung & Abgleich' }))
				.toHaveAttribute('aria-expanded', 'true');
			await expect.element(page.getByRole('status')).toBeVisible();
		});
	});
});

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

const renderSection = async () => {
	const onImported = vi.fn();
	const { default: BackupSection } = await import('./BackupSection.svelte');
	await render(BackupSection, { onImported });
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

	it('meldet einen Fehler, wenn das Schreiben scheitert', async () => {
		addEntryMock.mockRejectedValueOnce(new Error('voll'));
		await renderSection();
		await uploadBackup(undefined);
		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Die Sicherung konnte nicht gelesen werden.');
	});
});

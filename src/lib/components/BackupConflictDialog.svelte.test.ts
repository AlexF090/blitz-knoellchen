import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { MergeDecisions } from '#lib/backup/applyHistoryMerge.ts';
import { makeHistoryEntry, makeIncident } from '#lib/backup/historyEntryFixture.ts';
import type { HistoryConflict, HistoryDuplicate } from '#lib/backup/mergeHistory.ts';
import BackupConflictDialog from './BackupConflictDialog.svelte';

const conflict: HistoryConflict = {
	local: makeHistoryEntry('c1', { licensePlate: 'K-AB1234', notes: 'lokal' }),
	incoming: makeHistoryEntry('c1', { licensePlate: 'K-AB1234', notes: 'Sicherung' }),
	differences: [{ label: 'Notizen', localValue: 'lokal', incomingValue: 'Sicherung' }]
};

const duplicate: HistoryDuplicate = {
	local: makeHistoryEntry('l1', { incident: makeIncident({ licensePlate: 'K-XY99' }) }),
	incoming: makeHistoryEntry('d1', { incident: makeIncident({ licensePlate: 'K-XY99' }) })
};

const renderOpenDialog = async (
	conflicts: HistoryConflict[] = [conflict],
	possibleDuplicates: HistoryDuplicate[] = [duplicate]
) => {
	const onDecide = vi.fn<(decisions: MergeDecisions | null) => void>();
	await render(BackupConflictDialog, {
		dialog: undefined,
		conflicts,
		possibleDuplicates,
		onDecide
	});
	document.querySelector('dialog')?.showModal();
	return onDecide;
};

describe('BackupConflictDialog', () => {
	it('zeigt abweichende Felder mit beiden Ständen und die möglichen Dubletten', async () => {
		await renderOpenDialog();
		const dialog = page.getByRole('dialog', { name: 'Sicherung abgleichen' });
		const conflictSection = dialog.getByRole('group', { name: 'Abweichung K-AB1234' });
		await expect.element(conflictSection).toMatchTextContent('Notizen');
		await expect.element(conflictSection).toMatchTextContent('App: lokal');
		await expect.element(conflictSection).toMatchTextContent('Sicherung: Sicherung');
		await expect
			.element(dialog.getByRole('group', { name: 'Mögliche Dublette K-XY99' }))
			.toBeVisible();
	});

	it('wählt standardmäßig den Stand der App und lässt Dubletten weg', async () => {
		const onDecide = await renderOpenDialog();
		await expect.element(page.getByRole('radio', { name: 'Stand der App behalten' })).toBeChecked();
		await expect
			.element(page.getByRole('radio', { name: 'Meldung aus der Sicherung weglassen' }))
			.toBeChecked();

		// Das close-Ereignis kommt asynchron nach dem Klick; erst danach zeigt sich, ob „Übernehmen“
		// zusätzlich als Abbruch gemeldet wird.
		const closed = new Promise((resolve) =>
			document.querySelector('dialog')?.addEventListener('close', resolve, { once: true })
		);
		await userEvent.click(page.getByRole('button', { name: 'Übernehmen' }));
		await closed;

		expect(onDecide).toHaveBeenCalledTimes(1);
		const decisions = onDecide.mock.calls[0][0];
		expect(decisions?.conflicts.size).toBe(0);
		expect(decisions?.duplicates.size).toBe(0);
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('gibt die gewählten Entscheidungen weiter', async () => {
		const onDecide = await renderOpenDialog();
		await userEvent.click(page.getByRole('radio', { name: 'Stand der Sicherung übernehmen' }));
		await userEvent.click(page.getByRole('radio', { name: 'Beide behalten' }));
		await userEvent.click(page.getByRole('button', { name: 'Übernehmen' }));

		const decisions = onDecide.mock.calls[0][0];
		expect(decisions?.conflicts.get('c1')).toBe('useBackup');
		expect(decisions?.duplicates.get('d1')).toBe('keepBoth');
	});

	it('meldet Abbrechen als null', async () => {
		const onDecide = await renderOpenDialog();
		await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));
		expect(onDecide).toHaveBeenCalledExactlyOnceWith(null);
	});

	it('meldet Escape als Abbruch', async () => {
		const onDecide = await renderOpenDialog();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
		expect(onDecide).toHaveBeenCalledExactlyOnceWith(null);
	});

	it('zeigt nur die Gruppen, die es gibt', async () => {
		await renderOpenDialog([], [duplicate]);
		await expect.element(page.getByText('Abweichende Meldungen')).not.toBeInTheDocument();
		await expect.element(page.getByText('Mögliche Dubletten')).toBeVisible();
	});

	it('beschreibt Meldungen ohne Kennzeichen über den Sendezeitpunkt', async () => {
		await renderOpenDialog(
			[
				{ ...conflict, local: makeHistoryEntry('c1', { timestamp: Date.UTC(2026, 11, 18, 6, 51) }) }
			],
			[]
		);
		await expect
			.element(page.getByRole('group', { name: 'Abweichung gesendet 18.12.2026, 07:51' }))
			.toBeVisible();
	});
});

import { test, expect } from './fixtures';
import { createHistoryEntry } from './helpers/historyEntry';

test('Löschen eines einzelnen Eintrags fragt vorher nach und entfernt nur diesen', async ({
	page
}) => {
	await createHistoryEntry(page, 'K AB 1234');

	await expect(page.getByText('K-AB1234 · Unbekannt · Rot')).toBeVisible();

	await page.getByRole('button', { name: 'Eintrag löschen' }).click();
	const dialog = page.getByRole('dialog', { name: 'Eintrag löschen?' });
	await expect(dialog).toContainText('K-AB1234');

	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await expect(page.getByText('K-AB1234 · Unbekannt · Rot')).toBeVisible();

	await page.getByRole('button', { name: 'Eintrag löschen' }).click();
	await page
		.getByRole('dialog', { name: 'Eintrag löschen?' })
		.getByRole('button', { name: 'Löschen' })
		.click();

	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await expect(page.getByText('K-AB1234 · Unbekannt · Rot')).toHaveCount(0);
	await expect(page.getByText('Noch keine Anzeigen versendet.')).toBeVisible();
});

test('Alle löschen fragt vorher nach und leert die gesamte Historie', async ({ page }) => {
	await createHistoryEntry(page, 'K AB 1111');
	await createHistoryEntry(page, 'K AB 2222');

	await expect(page.getByText('K-AB1111 · Unbekannt · Rot')).toBeVisible();
	await expect(page.getByText('K-AB2222 · Unbekannt · Rot')).toBeVisible();

	const deleteAllTrigger = page.getByRole('main').getByRole('button', { name: 'Alle löschen' });

	await deleteAllTrigger.click();
	const dialog = page.getByRole('dialog', { name: 'Alle Einträge löschen?' });
	await expect(dialog).toContainText('2 Einträge');

	await dialog.getByRole('button', { name: 'Abbrechen' }).click();
	await expect(page.getByText('K-AB1111 · Unbekannt · Rot')).toBeVisible();

	await deleteAllTrigger.click();
	await dialog.getByRole('button', { name: 'Alle löschen' }).click();

	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await expect(page.getByText('Noch keine Anzeigen versendet.')).toBeVisible();
});

import fs from 'node:fs/promises';
import { test, expect } from './fixtures';
import { createHistoryEntry } from './helpers/historyEntry';

test('Sicherung wird heruntergeladen und lässt sich in einem neuen Kontext einlesen', async ({
	page,
	browser
}) => {
	await createHistoryEntry(page, 'K AB 4711');
	await expect(page.getByText('K-AB4711 · Unbekannt · Rot')).toBeVisible();

	// Headless-Chromium bietet kein `navigator.share` für Dateien: Der Download-Fallback greift.
	await page.getByRole('button', { name: 'Sicherung & Abgleich' }).click();
	const downloadPromise = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Sichern', exact: true }).click();
	const download = await downloadPromise;
	expect(download.suggestedFilename()).toMatch(
		/^blitz-knoellchen-sicherung-\d{4}-\d{2}-\d{2}\.json$/
	);
	await expect(page.getByRole('status').filter({ hasText: 'heruntergeladen' })).toBeVisible();
	const backupPath = test.info().outputPath('sicherung.json');
	await download.saveAs(backupPath);

	const backup = JSON.parse(await fs.readFile(backupPath, 'utf8'));
	expect(backup).toMatchObject({ format: 'blitz-knoellchen-backup', version: 1 });
	expect(backup.history).toHaveLength(1);
	expect(backup.history[0].thumbnails[0]).toMatch(/^data:image\/jpeg;base64,/);
	expect(backup.profile).toMatchObject({ firstName: 'Max', email: 'max@example.com' });

	const freshContext = await browser.newContext();
	const freshPage = await freshContext.newPage();
	await freshPage.goto('/historie');
	await expect(freshPage.getByText('Noch keine Anzeigen versendet.')).toBeVisible();

	await freshPage.getByLabel('Sicherungsdatei auswählen').setInputFiles(backupPath);
	await expect(freshPage.getByRole('status').filter({ hasText: 'neue' })).toContainText(
		'1 neue Meldung übernommen, 0 bereits vorhanden. Profil übernommen.'
	);
	await expect(freshPage.getByText('K-AB4711 · Unbekannt · Rot')).toBeVisible();
	await expect(
		freshPage.getByRole('button', { name: /Beweisfoto 1 von 1 vergrößern/ })
	).toBeVisible();

	// Zweiter Import derselben Datei: nichts Neues.
	await freshPage.getByLabel('Sicherungsdatei auswählen').setInputFiles(backupPath);
	await expect(freshPage.getByRole('status')).toContainText(
		'0 neue Meldungen übernommen, 1 bereits vorhanden.'
	);
	await freshContext.close();
});

test('Eine fremde Datei wird abgewiesen und schreibt nichts', async ({ page }) => {
	await page.goto('/historie');
	// Der Leerzustand erscheint erst nach dem Laden im Client; vorher fehlt der change-Handler.
	await expect(page.getByText('Noch keine Anzeigen versendet.')).toBeVisible();
	await page.getByLabel('Sicherungsdatei auswählen').setInputFiles({
		name: 'kaputt.json',
		mimeType: 'application/json',
		buffer: Buffer.from('{"format":"anderes"}')
	});
	await expect(page.getByRole('alert')).toContainText('keine Blitz-Knöllchen-Sicherung');
	await expect(page.getByText('Noch keine Anzeigen versendet.')).toBeVisible();
});

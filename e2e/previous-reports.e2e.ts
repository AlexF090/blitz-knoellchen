import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { createHistoryEntry } from './helpers/historyEntry';
import { submitReport } from './helpers/submitReport';
import { expandLocationSection } from './helpers/locationSection';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Frühere Meldung zum selben Kennzeichen wird angezeigt, erwähnt und mitgesendet', async ({
	page
}, testInfo) => {
	const testStartedAt = Date.now();
	// Eindeutig je Worker, weil der Brevo-Mock über alle Worker geteilt wird.
	const plate = `K-WW${300 + testInfo.parallelIndex}`;

	await createHistoryEntry(page, plate, 'live');

	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);
	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');

	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');

	// Ohne Kennzeichen kein Hinweis.
	await expect(page.getByText('Dieses Fahrzeug hast du bereits gemeldet:')).toHaveCount(0);

	// Andere Schreibweise desselben Kennzeichens.
	await page.locator('input[id^="licensePlate-"]').fill(plate.replace('-', ' '));
	await expect(page.getByText('Dieses Fahrzeug hast du bereits gemeldet:')).toBeVisible();
	await expect(page.getByRole('list', { name: 'Frühere Meldungen' })).toContainText('01.03.2026');

	await page.getByLabel('Frühere Anzeigen in der Meldung erwähnen').check();

	await page.getByRole('button', { name: 'Vorschau' }).click();
	await expect(page.getByRole('dialog', { name: 'Vorschau' })).toContainText(
		'Dieses Fahrzeug habe ich bereits am 01.03.2026'
	);
	await page.keyboard.press('Escape');

	await submitReport(page);
	await expect(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' })).toContainText(
		'Anzeige erfolgreich versendet'
	);

	const requests = await getBrevoMockRequestsSince(testStartedAt);
	const sent = requests.filter((request) => request.body?.subject?.includes(plate));
	// Erst die erste Anzeige (ohne Absatz), dann die zweite (mit Absatz).
	expect(sent).toHaveLength(2);
	const texts = sent.map((request) => request.body?.textContent ?? '');
	expect(
		texts.filter((text) => text.includes('Dieses Fahrzeug habe ich bereits am 01.03.2026'))
	).toHaveLength(1);
});

test('Ohne Haken wird die frühere Meldung nicht erwähnt', async ({ page }, testInfo) => {
	const testStartedAt = Date.now();
	const plate = `K-XX${400 + testInfo.parallelIndex}`;

	await createHistoryEntry(page, plate, 'live');
	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);
	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');
	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.locator('input[id^="licensePlate-"]').fill(plate);
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');
	await expect(page.getByText('Dieses Fahrzeug hast du bereits gemeldet:')).toBeVisible();

	await submitReport(page);
	await expect(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' })).toContainText(
		'Anzeige erfolgreich versendet'
	);

	const sent = (await getBrevoMockRequestsSince(testStartedAt)).filter((request) =>
		request.body?.subject?.includes(plate)
	);
	expect(sent).toHaveLength(2);
	for (const request of sent) {
		expect(request.body?.textContent).not.toContain('Dieses Fahrzeug habe ich bereits');
	}
});

test('Eine Demo-Sendung zählt nicht als frühere Meldung', async ({ page }, testInfo) => {
	const plate = `K-DD${500 + testInfo.parallelIndex}`;

	await createHistoryEntry(page, plate, 'demo');
	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);
	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');
	await page.locator('input[id^="licensePlate-"]').fill(plate);

	await expect(page.getByRole('combobox', { name: 'Fahrzeugart' })).toBeVisible();
	await expect(page.getByText('Dieses Fahrzeug hast du bereits gemeldet:')).toHaveCount(0);
});

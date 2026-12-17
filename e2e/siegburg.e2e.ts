import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { TEST_ENVIRONMENT } from './testEnvironment';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Siegburg: ohne bestätigte Belehrung kein Versand, mit Bestätigung steht sie in der Mail', async ({
	page
}, testInfo) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Kaiserstraße', houseNumber: '1', postcode: '53721', city: 'Siegburg' }
			}
		})
	);
	const testStartedAt = Date.now();
	const plate = `SU-AA${100 + testInfo.parallelIndex}`;

	await page.goto('/');
	await chooseAppMode(page, 'demo');
	await page.locator('#firstName').fill('Max');
	await page.locator('#lastName').fill('Mustermann');
	await page.locator('#addressStreet').fill('Musterstraße 1');
	await page.locator('#addressPostcode').fill('53721');
	await page.locator('#addressCity').fill('Siegburg');
	await page.locator('#email').fill('max@example.com');
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);

	const vehicle = page.locator('[id^="vehicle-block-"]').first();
	await vehicle.getByLabel('Kennzeichen').fill(plate.replace(/(\d)/, ' $1'));
	await vehicle.getByLabel('Fahrzeugart').selectOption('PKW');
	await vehicle.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await vehicle.getByLabel('Farbe').fill('Blau');
	await vehicle.getByRole('checkbox', { name: /^Halten\/Parken im Halteverbot(?! „)/ }).check();

	const declaration = page.getByRole('region', { name: 'Belehrung' });
	await expect(declaration).toContainText('§ 105 Abs. 1 OWiG');
	const checkbox = declaration.getByRole('checkbox', {
		name: 'Ich habe die Belehrung gelesen und bestätige sie.'
	});

	await page.getByRole('button', { name: 'Absenden' }).click();
	await expect(checkbox).toBeFocused();
	await expect(declaration.getByText('Bitte bestätige die Belehrung.')).toBeAttached();
	await expect(page.getByRole('dialog', { name: /absenden\?$/ })).toBeHidden();

	// Tastatur: Leertaste setzt den Haken.
	await page.keyboard.press('Space');
	await expect(checkbox).toBeChecked();

	await page.getByRole('button', { name: 'Absenden' }).click();
	await page
		.getByRole('dialog', { name: 'Anzeige absenden?' })
		.getByRole('button', { name: 'Jetzt senden' })
		.click();
	await expect(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' })).toBeVisible();

	const sent = (await getBrevoMockRequestsSince(testStartedAt)).filter((request) =>
		request.body?.subject?.includes(plate)
	);
	expect(sent).toHaveLength(1);
	expect(sent[0].body?.to?.map((recipient) => recipient.email)).toEqual([
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_DEMO
	]);
	expect(sent[0].body?.textContent).toContain('§ 105 Abs. 1 OWiG in Verbindung mit § 469 StPO');
	expect(sent[0].body?.textContent).toMatch(/\(TBNR 1413\d{2}\)/);
});

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAppMode } from './helpers/appMode';
import { test, expect } from './fixtures';
import { submitReport } from './helpers/submitReport';
import { expandLocationSection } from './helpers/locationSection';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Happy Path: Foto -> Auto-Fill -> Absenden -> Historie', async ({ page }) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);

	await page.goto('/');
	await chooseAppMode(page);

	await page.locator('#firstName').fill('Max');
	await page.locator('#lastName').fill('Mustermann');
	await page.locator('#addressStreet').fill('Musterstraße 1');
	await page.locator('#addressPostcode').fill('50667');
	await page.locator('#addressCity').fill('Köln');
	await page.locator('#email').fill('max@example.com');

	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);

	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');
	await expect(page.locator('[id^="locationHouseNumber-"]')).toHaveValue('4');
	await expect(page.locator('[id^="locationPostcode-"]')).toHaveValue('50667');
	await expect(page.locator('[id^="locationCity-"]')).toHaveValue('Köln');
	await expect(page.locator('[id^="date-"]')).toHaveValue('2026-03-01');

	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByRole('checkbox', { name: /^Halten\/Parken im Halteverbot(?! „)/ }).check();
	await page.getByLabel('Kennzeichen').fill('K AB 1234');
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');

	await submitReport(page);

	// Namentlich scopen, nicht bloß page.getByRole('dialog'): der (geschlossene, aber wegen
	// CSS-Exit-Animation kurz noch im A11y-Baum sichtbare) AppModeDialog würde sonst ebenfalls
	// treffen (s. layout.css, "dialog { transition: ... display 300ms allow-discrete ... }").
	const successDialog = page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' });
	await expect(successDialog).toContainText('Anzeige erfolgreich versendet');

	await successDialog.getByRole('link', { name: 'Zur Historie' }).click();
	await expect(
		page.getByText('Halten/Parken im Halteverbot, Halten/Parken auf dem Gehweg')
	).toBeVisible();
	await expect(page.getByText('Domkloster 4, 50667 Köln')).toBeVisible();
	// Kennzeichen-Normalisierung: "K AB 1234" (getippt) -> "K-AB1234" (kanonisches Köln-Format).
	await expect(page.getByText('K-AB1234 · Unbekannt · Rot')).toBeVisible();
});

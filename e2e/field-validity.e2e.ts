import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { expandLocationSection } from './helpers/locationSection';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Felder werden nach dem Verlassen grün, Fehler erscheinen erst beim Verlassen und verschwinden bei Korrektur', async ({
	page
}) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);

	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);
	// Die GPS-Adresse kommt von außen und ist sofort grün.
	await expect(page.locator('input[id^="locationStreet-"]')).not.toHaveValue('');
	const streetCheck = page
		.locator('[id^="locationStreet-"]')
		.locator('..')
		.locator('[data-field-status-check]');
	await expect(streetCheck).toBeVisible();

	const color = page.getByLabel('Farbe');
	const colorCheck = color.locator('..').locator('[data-field-status-check]');

	// Ein leeres Pflichtfeld bleibt beim Fokussieren neutral und wird erst beim Verlassen rot.
	const colorError = page.locator('[id^="color-"][id$="-error"]');
	await color.focus();
	await expect(colorError).toHaveCount(0);
	await color.blur();
	await expect(colorError).toHaveCount(1);
	await expect(color).toHaveAttribute('aria-invalid', 'true');

	// Beim Tippen bleibt das Feld neutral, nach dem Verlassen wird es grün.
	await color.fill('Rot');
	await expect(colorCheck).toHaveCount(0);
	await color.blur();
	await expect(colorCheck).toBeVisible();
	await expect(colorCheck).toHaveAttribute('aria-hidden', 'true');

	const postcode = page.locator('input[id^="locationPostcode-"]');
	const postcodeCheck = postcode.locator('..').locator('[data-field-status-check]');
	const postcodeError = page.locator('[id^="locationPostcode-"][id$="-error"]');

	// Ungültig beim Tippen: neutral, weder grün noch rot.
	await postcode.fill('12');
	await expect(postcodeCheck).toHaveCount(0);
	await expect(postcodeError).toHaveCount(0);
	await expect(postcode).toHaveAttribute('aria-invalid', 'false');

	// Ungültig nach dem Verlassen: rot.
	await postcode.blur();
	await expect(postcodeError).toContainText('5 Ziffern');
	await expect(postcode).toHaveAttribute('aria-invalid', 'true');

	// Korrektur: Fehler verschwindet sofort, das Feld wird grün.
	await postcode.fill('50667');
	await expect(postcodeError).toHaveCount(0);
	await expect(postcode).toHaveAttribute('aria-invalid', 'false');
	await postcode.blur();
	await expect(postcodeCheck).toBeVisible();
});

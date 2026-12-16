import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAppMode } from './helpers/appMode';
import { expandLocationSection } from './helpers/locationSection';
import { test, expect } from './fixtures';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Ein in die Seite gezogenes Foto legt wie die Auswahl einen Vorfall an', async ({
	page,
	isMobile
}) => {
	test.skip(isMobile, 'Ziehen und Ablegen gibt es nur am Desktop');
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);
	await page.goto('/');
	await chooseAppMode(page);

	const dropZone = page.getByRole('region', { name: /Beweisfotos/ });
	await expect(dropZone.getByText('Fotos hierher ziehen')).toBeVisible();

	const bytes = (await readFile(FIXTURE)).toString('base64');
	const dataTransfer = await page.evaluateHandle((base64) => {
		const transfer = new DataTransfer();
		const binary = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
		transfer.items.add(new File([binary], 'photo-with-gps.jpg', { type: 'image/jpeg' }));
		return transfer;
	}, bytes);
	await dropZone.dispatchEvent('dragover', { dataTransfer });
	await dropZone.dispatchEvent('drop', { dataTransfer });

	await expect(page.getByRole('heading', { name: 'Vorfall', exact: true })).toBeVisible();
	await expandLocationSection(page);
	await expect(page.locator('[id^="date-"]')).toHaveValue('2026-03-01');
	await expect(
		page.getByRole('complementary', { name: 'Zusammenfassung' }).getByText('Vorfall 1')
	).toBeVisible();
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { photoPool } from './helpers/photoPool';
import { submitReport } from './helpers/submitReport';
import { fillProfile } from './helpers/fillReportForm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');
const PHOTO_COUNT = 8;

test('Viele Fotos auf einmal: nur das erste wird zugeordnet, höchstens drei pro Fahrzeug werden gesendet', async ({
	page
}, testInfo) => {
	// Acht Fotos werden nacheinander dekodiert und komprimiert; nur das erste legt ein Fahrzeug an und
	// wird per Reverse-Geocoding aufgelöst.
	test.setTimeout(120_000);

	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);

	const testStartedAt = Date.now();
	// parallelIndex ist worker-eindeutig und verhindert Kennzeichen-Kollisionen im geteilten
	// Brevo-Mock (s. multi-vehicle.e2e.ts).
	const plate = `K-MP${300 + testInfo.parallelIndex}`;

	await page.goto('/');
	await chooseAppMode(page);

	await fillProfile(page);

	const buffer = fs.readFileSync(FIXTURE);
	await page.locator('#photo-pool-input').setInputFiles(
		Array.from({ length: PHOTO_COUNT }, (_, index) => ({
			name: `foto-${index + 1}.jpg`,
			mimeType: 'image/jpeg',
			buffer
		}))
	);

	await expect(photoPool(page).getByRole('button', { name: /vergrößern/ })).toHaveCount(
		PHOTO_COUNT,
		{
			timeout: 90_000
		}
	);
	await expect(page.getByText(/wird verarbeitet/)).toHaveCount(0);
	await expect(page.getByRole('status').filter({ hasText: 'Fotos verarbeitet' })).toHaveText(
		`${PHOTO_COUNT} Fotos verarbeitet. ${PHOTO_COUNT - 1} Fotos sind keinem Fahrzeug zugeordnet und werden nicht mitgesendet. Wähle sie bei einem Fahrzeug aus oder lege mit „+ Weiteres Fahrzeug hinzufügen“ ein neues an.`
	);

	const vehicleBlock = page.locator('[id^="vehicle-block-"]').first();
	const selectionButtons = vehicleBlock.getByRole('button', { name: /auswählen$/ });
	await expect(selectionButtons).toHaveCount(PHOTO_COUNT);
	await expect(vehicleBlock.locator('button[aria-pressed="true"]')).toHaveCount(1);
	await expect(photoPool(page).getByRole('button', { name: /nicht zugeordnet$/ })).toHaveCount(
		PHOTO_COUNT - 1
	);
	await expect(
		// Die Ansage (role="status") nennt denselben Hinweis; hier geht es um den sichtbaren Text.
		photoPool(page)
			.locator('p:not([role="status"])')
			.filter({
				hasText: `${PHOTO_COUNT - 1} Fotos sind keinem Fahrzeug zugeordnet und werden nicht mitgesendet.`
			})
	).toBeVisible();

	// Die übrigen Fotos ordnet der Nutzer selbst zu, bis die Grenze erreicht ist.
	await selectionButtons.nth(1).click();
	await selectionButtons.nth(2).click();
	await expect(vehicleBlock.locator('button[aria-pressed="true"]')).toHaveCount(3);
	await expect(selectionButtons.nth(3)).toHaveAttribute('aria-disabled', 'true');
	await expect(
		page.getByText('Maximal 3 Fotos pro Fahrzeug – zum Tauschen zuerst eins abwählen.')
	).toBeVisible();

	// Tauschen: erst abwählen, dann ein anderes wählen.
	await selectionButtons.nth(0).click();
	await expect(vehicleBlock.locator('button[aria-pressed="true"]')).toHaveCount(2);
	await selectionButtons.nth(3).click();
	await expect(vehicleBlock.locator('button[aria-pressed="true"]')).toHaveCount(3);
	await expect(selectionButtons.nth(3)).toHaveAttribute('aria-pressed', 'true');
	await expect(selectionButtons.nth(0)).toHaveAttribute('aria-disabled', 'true');

	await vehicleBlock.getByLabel('Kennzeichen').fill(plate.replace(/(\d)/, ' $1'));
	await vehicleBlock.getByLabel('Fahrzeugart').selectOption('PKW');
	await vehicleBlock.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await vehicleBlock.getByLabel('Farbe').fill('Blau');
	await vehicleBlock.getByLabel('Halten/Parken auf dem Gehweg').check();

	await submitReport(page);

	await expect(page.getByRole('dialog', { name: /erfolgreich versendet/ })).toBeVisible();

	const brevoRequests = await getBrevoMockRequestsSince(testStartedAt);
	const ownRequests = brevoRequests.filter((request) => request.body?.subject?.includes(plate));
	expect(ownRequests).toHaveLength(1);
	expect(ownRequests[0].body?.attachment).toHaveLength(3);
});

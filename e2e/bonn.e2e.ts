import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { fillProfile, fillVehicle } from './helpers/fillReportForm';
import { expandLocationSection } from './helpers/locationSection';
import { submitReport } from './helpers/submitReport';
import { TEST_ENVIRONMENT } from './testEnvironment';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Bonn: Tatort in Bonn geht an Bonn, eine manuelle Auswahl an Köln', async ({
	page
}, testInfo) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: { address: { street: 'Markt', houseNumber: '2', postcode: '53111', city: 'Bonn' } }
		})
	);
	const testStartedAt = Date.now();
	const plateBonn = `BN-AA${100 + testInfo.parallelIndex}`;
	const plateKoeln = `BN-BB${200 + testInfo.parallelIndex}`;

	await page.goto('/');
	await fillProfile(page, { postcode: '53111', city: 'Bonn' });
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);

	const vehicleBlocks = page.locator('[id^="vehicle-block-"]');
	await expect(vehicleBlocks).toHaveCount(1);
	await fillVehicle(vehicleBlocks.first(), plateBonn);

	await page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }).click();
	const secondVehicle = vehicleBlocks.nth(1);
	await secondVehicle.getByRole('button', { name: /^Foto .*auswählen$/ }).click();
	await fillVehicle(secondVehicle, plateKoeln);
	await expandLocationSection(secondVehicle);
	const citySelect = secondVehicle.getByRole('combobox', { name: 'Bußgeldstelle' });
	await expect(citySelect.getByRole('option', { name: 'Automatisch: Bonn' })).toBeAttached();
	await citySelect.selectOption('koeln');
	await expect(secondVehicle.getByText('Die PLZ 53111 gehört zu Bonn.')).toBeVisible();

	// Im Live-Modus nennt die Rückfrage beide Bußgeldstellen; gesendet wird dort nicht.
	await page.getByRole('button', { name: 'Absenden' }).click();
	const confirmDialog = page.getByRole('dialog', { name: '2 Anzeigen absenden?' });
	await expect(confirmDialog).toContainText(`Bonn: ${TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_BONN}`);
	await expect(confirmDialog).toContainText(`Köln: ${TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_KOELN}`);
	await confirmDialog.getByRole('button', { name: 'Zurück', exact: true }).click();
	await expect(confirmDialog).toBeHidden();

	await chooseAppMode(page, 'demo');
	await submitReport(page);

	await expect(
		page.getByRole('dialog', { name: 'Alle 2 Anzeigen erfolgreich versendet' })
	).toBeVisible();
	const sent = (await getBrevoMockRequestsSince(testStartedAt)).filter((request) =>
		[plateBonn, plateKoeln].some((plate) => request.body?.subject?.includes(plate))
	);
	expect(sent).toHaveLength(2);
	for (const request of sent) {
		expect(request.body?.to?.map((recipient) => recipient.email)).toEqual([
			TEST_ENVIRONMENT.RECIPIENT_EMAIL_DEMO
		]);
		expect(request.body?.textContent).toMatch(/\(TBNR \d{6}\)/);
		expect(request.body?.textContent).not.toContain('§ 105 Abs. 1 OWiG');
	}
});

test('Bonn: ein Tatort außerhalb aller Städte wird ohne Auswahl nicht gesendet', async ({
	page
}) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Bonnstraße', houseNumber: '1', postcode: '50354', city: 'Hürth' }
			}
		})
	);
	const testStartedAt = Date.now();

	await page.goto('/');
	await chooseAppMode(page, 'demo');
	await fillProfile(page, { postcode: '53111', city: 'Bonn' });
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await fillVehicle(page.locator('[id^="vehicle-block-"]').first(), 'BN-CC300');

	await page.getByRole('button', { name: 'Absenden' }).click();

	await expect(
		page
			.getByText(
				/Anzeigen sind nur für Köln, Bonn, Siegburg, Oldenburg \(Oldb\) und Stuttgart möglich/
			)
			.first()
	).toBeVisible();
	await expect(page.getByRole('dialog', { name: /absenden\?$/ })).toBeHidden();
	const sent = (await getBrevoMockRequestsSince(testStartedAt)).filter((request) =>
		request.body?.subject?.includes('BN-CC300')
	);
	expect(sent).toHaveLength(0);
});

test('Bonn: eine neue PLZ in einer anderen Stadt setzt die manuelle Bußgeldstelle zurück und sagt es', async ({
	page
}) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: { address: { street: 'Markt', houseNumber: '2', postcode: '53111', city: 'Bonn' } }
		})
	);

	await page.goto('/');
	await fillProfile(page, { postcode: '53111', city: 'Bonn' });
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);

	const vehicle = page.locator('[id^="vehicle-block-"]').first();
	await expandLocationSection(vehicle);
	const citySelect = vehicle.getByRole('combobox', { name: 'Bußgeldstelle' });
	await citySelect.selectOption('koeln');
	await expect(citySelect).toHaveValue('koeln');

	await vehicle.locator('[id^="locationPostcode-"]').fill('53721');

	await expect(
		vehicle.getByText('Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.')
	).toBeVisible();
	await expect(citySelect).toHaveValue('');
});

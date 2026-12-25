import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { fillProfile, fillVehicle } from './helpers/fillReportForm';
import { submitReport } from './helpers/submitReport';
import { TEST_ENVIRONMENT } from './testEnvironment';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Stuttgart: Tatort-PLZ bestimmt die Bußgeldstelle, der Demo-Versand geht an die Test-Adresse', async ({
	page
}, testInfo) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Königstraße', houseNumber: '1', postcode: '70173', city: 'Stuttgart' }
			}
		})
	);
	const testStartedAt = Date.now();
	const plate = `S-AA${100 + testInfo.parallelIndex}`;

	await page.goto('/');
	await fillProfile(page, { postcode: '70173', city: 'Stuttgart' });
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	const vehicle = page.locator('[id^="vehicle-block-"]').first();
	await fillVehicle(vehicle, plate);
	await expect(vehicle.getByText(/Stuttgart möchte die Straßenseite wissen/)).toBeVisible();
	await vehicle
		.getByLabel('Weitere Angaben zum Vorfall (optional)')
		.fill('stadteinwärts rechts, vor dem Eingang');

	// Im Live-Modus nennt die Rückfrage die Bußgeldstelle; gesendet wird dort nicht.
	await page.getByRole('button', { name: 'Absenden' }).click();
	const confirmDialog = page.getByRole('dialog', { name: 'Anzeige absenden?' });
	await expect(confirmDialog).toContainText(TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_STUTTGART);
	await confirmDialog.getByRole('button', { name: 'Zurück', exact: true }).click();
	await expect(confirmDialog).toBeHidden();

	await chooseAppMode(page, 'demo');
	await submitReport(page);
	await expect(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' })).toBeVisible();

	const sent = (await getBrevoMockRequestsSince(testStartedAt)).filter((request) =>
		request.body?.subject?.includes(plate)
	);
	expect(sent).toHaveLength(1);
	expect(sent[0].body?.to?.map((recipient) => recipient.email)).toEqual([
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_DEMO
	]);
	expect(sent[0].body?.textContent).toContain('Königstraße 1, 70173 Stuttgart');
	expect(sent[0].body?.textContent).toContain(
		'Weitere Angaben: stadteinwärts rechts, vor dem Eingang'
	);
	expect(sent[0].body?.textContent).not.toContain('§ 105 Abs. 1 OWiG');
});

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, getBrevoMockRequestsSince, test } from './fixtures';
import { chooseAppMode } from './helpers/appMode';
import { fillProfile, fillVehicle } from './helpers/fillReportForm';
import { submitReport } from './helpers/submitReport';
import { TEST_ENVIRONMENT } from './testEnvironment';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test('Oldenburg: Tatort-PLZ bestimmt die Bußgeldstelle, der Demo-Versand geht an die Test-Adresse', async ({
	page
}, testInfo) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Lange Straße', houseNumber: '1', postcode: '26122', city: 'Oldenburg' }
			}
		})
	);
	const testStartedAt = Date.now();
	const plate = `OL-AA${100 + testInfo.parallelIndex}`;

	await page.goto('/');
	await fillProfile(page, { postcode: '26122', city: 'Oldenburg' });
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	const vehicle = page.locator('[id^="vehicle-block-"]').first();
	await fillVehicle(vehicle, plate);
	await expect(vehicle.getByText(/Straßenseite/)).toBeHidden();

	// Im Live-Modus nennt die Rückfrage die Bußgeldstelle; gesendet wird dort nicht.
	await page.getByRole('button', { name: 'Absenden' }).click();
	const confirmDialog = page.getByRole('dialog', { name: 'Anzeige absenden?' });
	await expect(confirmDialog).toContainText(TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_OLDENBURG);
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
	expect(sent[0].body?.textContent).toContain('Lange Straße 1, 26122 Oldenburg');
	expect(sent[0].body?.textContent).not.toContain('§ 105 Abs. 1 OWiG');
});

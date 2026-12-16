import type { Page } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAppMode } from './appMode';
import { expect } from '../fixtures';
import { submitReport } from './submitReport';
import { expandLocationSection } from './locationSection';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, '../fixtures/photo-with-gps.jpg');

// Erzeugt einen vollständigen, versendeten Historie-Eintrag über den normalen Formular-Flow —
// es gibt keinen Server-Persistenz-Layer für Historie-Einträge (rein lokale IndexedDB), daher
// lässt sich kein Fixture-Eintrag direkt "einschießen". Der Brevo-Mock fängt auch den Live-Modus ab.
export const createHistoryEntry = async (
	page: Page,
	licensePlate: string,
	mode: 'demo' | 'live' = 'demo'
) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);

	await page.goto('/');
	await chooseAppMode(page, mode);

	// Ab dem zweiten Aufruf in derselben Test-Session ist das Profil bereits aus IndexedDB
	// gespeichert — das Formular zeigt es dann nur noch als Zusammenfassung statt als Eingabefelder.
	const firstNameField = page.locator('#firstName');
	if (await firstNameField.isVisible().catch(() => false)) {
		await firstNameField.fill('Max');
		await page.locator('#lastName').fill('Mustermann');
		await page.locator('#addressStreet').fill('Musterstraße 1');
		await page.locator('#addressPostcode').fill('50667');
		await page.locator('#addressCity').fill('Köln');
		await page.locator('#email').fill('max@example.com');
	}

	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expandLocationSection(page);
	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');

	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.locator('input[id^="licensePlate-"]').fill(licensePlate);
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');

	await submitReport(page);

	const successDialog = page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' });
	await expect(successDialog).toContainText('Anzeige erfolgreich versendet');
	await successDialog.getByRole('link', { name: 'Zur Historie' }).click();
};

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { chooseAppMode } from './helpers/appMode';
import { test, expect } from './fixtures';
import { fillProfile } from './helpers/fillReportForm';
import { expandLocationSection } from './helpers/locationSection';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

const mockGeocode = (page: Page) =>
	page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);

const addVehicleFromPhoto = async (page: Page) => {
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	// Übernimmt das Foto die Tatortangaben, klappt der Abschnitt zu; das Datumsfeld steht erst
	// nach dem Aufklappen sicher im DOM.
	await expandLocationSection(page);
	await expect(page.locator('[id^="date-"]')).toHaveValue('2026-03-01');
};

interface SavedVehicle {
	photoCount: number;
	licensePlate: string;
	vehicleType: string;
	locationCity: string;
}

/**
 * Erstes Fahrzeug des gespeicherten Entwurfs; `null`, solange noch kein Entwurf gespeichert ist.
 * Ersetzt ein festes Warten auf den entprellten Autosave, das unter Last zu kurz sein kann.
 */
const readSavedVehicle = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<SavedVehicle | null>((resolve) => {
				const request = indexedDB.open('blitz-knoellchen');
				request.onsuccess = () => {
					const database = request.result;
					const read = database.transaction('draft').objectStore('draft').get('default');
					read.onsuccess = () => {
						database.close();
						const draft = read.result as
							| {
									vehicles: {
										photoIds: string[];
										licensePlate: string;
										vehicleType: string;
										locationCity: string;
									}[];
							  }
							| undefined;
						const vehicle = draft?.vehicles[0];
						resolve(
							vehicle
								? {
										photoCount: vehicle.photoIds.length,
										licensePlate: vehicle.licensePlate,
										vehicleType: vehicle.vehicleType,
										locationCity: vehicle.locationCity
									}
								: null
						);
					};
				};
			})
	);

test('Fahrzeugdaten überleben einen Reload als Entwurf', async ({ page }) => {
	await mockGeocode(page);

	await page.goto('/');
	await chooseAppMode(page);

	await fillProfile(page);
	await addVehicleFromPhoto(page);

	await page.locator('[id^="locationStreet-"]').fill('Domkloster');
	await page.locator('[id^="locationPostcode-"]').fill('50667');
	await page.locator('[id^="locationCity-"]').fill('Köln');
	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByLabel('Kennzeichen').fill('K-AB 1234');
	await page.getByLabel('Fahrzeugart').selectOption('PKW');

	// Autosave ist entprellt (800 ms): erst neu laden, wenn der letzte Stand gespeichert ist.
	await expect
		.poll(async () => {
			const vehicle = await readSavedVehicle(page);
			return vehicle && { licensePlate: vehicle.licensePlate, vehicleType: vehicle.vehicleType };
		})
		.toEqual({ licensePlate: 'K-AB 1234', vehicleType: 'PKW' });

	// sessionStorage überlebt den Reload (s. ADR "Live-Modus als Standard" in
	// docs/architektur.md), der Demo-Modus bleibt ohne erneuten Wechsel aktiv.
	await page.reload();

	// Kein Flash: "Deine Angaben" soll sofort im gelesenen Zustand stehen, nie leer im
	// Bearbeiten-Modus aufblitzen.
	await expect(page.getByRole('button', { name: 'Bearbeiten' })).toBeVisible();
	await expect(page.getByText('Max Mustermann')).toBeVisible();

	// Der Entwurf wartet auf die Entscheidung, bis dahin zeigt das Formular keine Fahrzeuge.
	await expect(page.getByRole('region', { name: 'Entwurf fortsetzen?' })).toBeVisible();
	await expect(page.getByLabel('Kennzeichen')).toHaveCount(0);
	await page.getByRole('button', { name: 'Fortsetzen' }).click();

	await expect(page.getByLabel('Kennzeichen')).toHaveValue('K-AB 1234');
	await expect(page.getByLabel('Fahrzeugart')).toHaveValue('PKW');
	await expect(page.getByLabel('Halten/Parken auf dem Gehweg')).toBeChecked();
	await expandLocationSection(page);
	await expect(page.locator('[id^="locationStreet-"]')).toHaveValue('Domkloster');
});

test('Verwerfen mit Bestätigung leert das Formular und der Hinweis kommt nicht wieder', async ({
	page
}) => {
	await mockGeocode(page);
	await page.goto('/');
	await chooseAppMode(page);
	await fillProfile(page);
	await addVehicleFromPhoto(page);
	await expect.poll(async () => (await readSavedVehicle(page))?.photoCount).toBe(1);
	await page.reload();

	await page.getByRole('button', { name: 'Verwerfen' }).click();
	await page
		.getByRole('dialog', { name: 'Entwurf verwerfen?' })
		.getByRole('button', { name: 'Verwerfen' })
		.click();

	await expect(page.getByRole('region', { name: 'Entwurf fortsetzen?' })).toHaveCount(0);
	await expect(page.getByLabel('Kennzeichen')).toHaveCount(0);
	await expect(page.getByRole('region', { name: /Beweisfotos/ })).toBeVisible();

	await page.reload();
	await expect(page.getByRole('region', { name: /Beweisfotos/ })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Entwurf fortsetzen?' })).toHaveCount(0);
});

test('Verstecken des Tabs speichert den Entwurf sofort, ohne die Entprellzeit abzuwarten', async ({
	page,
	context
}) => {
	await mockGeocode(page);
	await page.goto('/');
	await chooseAppMode(page);
	await fillProfile(page);
	await addVehicleFromPhoto(page);
	// Erst warten, bis der Stand der Fotozuordnung gespeichert ist, damit nur der Flush beim
	// Verstecken das Kennzeichen und das Zuklappen speichern kann.
	await expect
		.poll(async () => {
			const vehicle = await readSavedVehicle(page);
			return vehicle && { photoCount: vehicle.photoCount, locationCity: vehicle.locationCity };
		})
		.toEqual({ photoCount: 1, locationCity: 'Köln' });

	await expect(page.locator('[id^="locationCity-"]')).toHaveValue('Köln');
	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');
	await page.getByLabel('Kennzeichen').fill('K-ZZ 9999');
	await page.getByRole('button', { name: 'Fertig' }).click();
	await expect(
		page.locator('[id^="vehicle-block-"]').getByRole('button', { name: 'Bearbeiten' })
	).toBeVisible();

	// Ein echtes Schließen des Tabs taugt hier nicht: Chromium bricht IndexedDB-Schreibvorgänge
	// aus `pagehide` beim Beenden des Renderers ab (auch ein reiner `put` ohne Anwendungscode
	// geht verloren). `visibilitychange` läuft dagegen, solange die Seite noch lebt — der
	// verlässlichere Auslöser, vor allem auf iOS.
	const other = await context.newPage();
	await other.goto('/');
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
	});

	// Kürzer als die Entprellzeit von 800 ms: Nur der Flush kann den Stand bis dahin geschrieben haben.
	await expect
		.poll(
			() =>
				other.evaluate(
					() =>
						new Promise<{ plate: string; collapsed: string[] } | null>((resolve) => {
							const request = indexedDB.open('blitz-knoellchen');
							request.onsuccess = () => {
								const read = request.result
									.transaction('draft')
									.objectStore('draft')
									.get('default');
								read.onsuccess = () =>
									resolve(
										read.result
											? {
													plate: read.result.vehicles[0].licensePlate,
													collapsed: read.result.ui.collapsedVehicleIds
												}
											: null
									);
							};
						})
				),
			{ timeout: 500 }
		)
		.toMatchObject({ plate: 'K-ZZ9999', collapsed: [expect.any(String)] });

	await page.close();
	await other.reload();
	await expect(other.getByRole('region', { name: 'Entwurf fortsetzen?' })).toBeVisible();
	await other.getByRole('button', { name: 'Fortsetzen' }).click();

	const vehicleBlock = other.locator('[id^="vehicle-block-"]');
	await expect(vehicleBlock.getByRole('button', { name: 'Bearbeiten' })).toBeVisible();
	await vehicleBlock.getByRole('button', { name: 'Bearbeiten' }).click();
	await expect(other.getByLabel('Kennzeichen')).toHaveValue('K-ZZ9999');
});

test('Ein Entwurf mit veralteter Verstoßart nennt beim Fortsetzen, was neu gewählt werden muss', async ({
	page,
	context
}) => {
	await mockGeocode(page);
	await page.goto('/');
	await chooseAppMode(page);
	await fillProfile(page);
	await addVehicleFromPhoto(page);
	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByLabel('Kennzeichen').fill('K-AB 1234');
	await expect.poll(async () => (await readSavedVehicle(page))?.licensePlate).toBe('K-AB 1234');

	// Die Verstoßart wird von einem zweiten Tab aus ersetzt; der erste Tab wird danach geschlossen,
	// ohne dass er den alten Stand erneut schreiben kann (Chromium bricht Schreibvorgänge aus
	// `pagehide` ab, siehe den Test zum Verstecken des Tabs).
	const other = await context.newPage();
	await other.goto('/');
	await other.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('blitz-knoellchen');
				request.onerror = () => reject(request.error);
				request.onsuccess = () => {
					const database = request.result;
					const transaction = database.transaction('draft', 'readwrite');
					const store = transaction.objectStore('draft');
					const read = store.get('default');
					read.onsuccess = () => {
						const draft = read.result;
						draft.vehicles[0].incidentTypeIds = ['kreuzung'];
						store.put(draft);
					};
					transaction.oncomplete = () => {
						database.close();
						resolve();
					};
					transaction.onerror = () => reject(transaction.error);
				};
			})
	);
	await page.close();
	await other.reload();

	await other.getByRole('button', { name: 'Fortsetzen' }).click();
	await expect(
		other.getByRole('status').filter({ hasText: 'gibt es in dieser Form nicht mehr' })
	).toContainText('Bitte wähle sie neu aus.');
	await expect(other.getByLabel('Halten/Parken auf dem Gehweg')).not.toBeChecked();
	await expect(other.getByLabel('Kennzeichen')).toHaveValue('K-AB 1234');
});

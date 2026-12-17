import type { Locator, Page } from '@playwright/test';

interface ProfileAddress {
	postcode: string;
	city: string;
}

/** Füllt „Deine Angaben“ mit dem Testprofil; die Wohnadresse liegt standardmäßig in Köln. */
export const fillProfile = async (
	page: Page,
	address: ProfileAddress = { postcode: '50667', city: 'Köln' }
) => {
	await page.locator('#firstName').fill('Max');
	await page.locator('#lastName').fill('Mustermann');
	await page.locator('#addressStreet').fill('Musterstraße 1');
	await page.locator('#addressPostcode').fill(address.postcode);
	await page.locator('#addressCity').fill(address.city);
	await page.locator('#email').fill('max@example.com');
};

/**
 * Füllt Kennzeichen, Fahrzeugart, Marke „Unbekannt“, Farbe und eine Verstoßart eines Fahrzeugs.
 * Das Kennzeichen erhält vor der ersten Ziffer ein Leerzeichen (`BN-AA100` wird `BN-AA 100`).
 */
export const fillVehicle = async (
	vehicle: Locator,
	plate: string,
	incidentTypeName: string | RegExp = 'Halten/Parken auf dem Gehweg'
) => {
	await vehicle.getByLabel('Kennzeichen').fill(plate.replace(/(\d)/, ' $1'));
	await vehicle.getByLabel('Fahrzeugart').selectOption('PKW');
	await vehicle.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await vehicle.getByLabel('Farbe').fill('Blau');
	await vehicle.getByRole('checkbox', { name: incidentTypeName }).check();
};

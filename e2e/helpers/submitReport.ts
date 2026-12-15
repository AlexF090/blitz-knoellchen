import type { Page } from '@playwright/test';

/** Klickt „Absenden“ und bestätigt die Zusammenfassung mit „Jetzt senden“. */
export const submitReport = async (page: Page) => {
	await page.getByRole('button', { name: 'Absenden' }).click();
	await page
		.getByRole('dialog', { name: /absenden\?$/ })
		.getByRole('button', { name: 'Jetzt senden' })
		.click();
};

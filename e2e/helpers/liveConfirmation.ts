import type { Page } from '@playwright/test';
import { expect } from '../fixtures';

/**
 * Öffnet im Live-Modus die Rückfrage vor dem Senden, prüft die genannten Empfänger und bricht mit
 * „Zurück“ ab. Es wird nichts gesendet.
 */
export const checkLiveConfirmationAndCancel = async (
	page: Page,
	dialogName: string,
	expectedRecipients: string[]
) => {
	await page.getByRole('button', { name: 'Absenden' }).click();
	const confirmDialog = page.getByRole('dialog', { name: dialogName });
	for (const recipient of expectedRecipients) {
		await expect(confirmDialog).toContainText(recipient);
	}
	await confirmDialog.getByRole('button', { name: 'Zurück', exact: true }).click();
	await expect(confirmDialog).toBeHidden();
};

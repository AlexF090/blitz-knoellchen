import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Klappt den Abschnitt „Tatort“ auf. Sind Tatort und Zeit vollständig aus dem Foto übernommen,
 * klappt er von selbst zur Kompaktzeile zu; darauf wartet der Helfer zuerst, sonst klappte das
 * Zuklappen mitten in die folgenden Eingaben.
 */
export const expandLocationSection = async (scope: Page | Locator) => {
	const toggle = scope.getByRole('button', { name: /^Tatort/ }).first();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
};

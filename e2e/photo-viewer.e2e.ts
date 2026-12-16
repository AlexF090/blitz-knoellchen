import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAppMode } from './helpers/appMode';
import { photoPool } from './helpers/photoPool';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

test.beforeEach(async ({ page }) => {
	await page.route('**/api/geocode**', (route) =>
		route.fulfill({
			json: {
				address: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
			}
		})
	);
	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expect(photoPool(page).getByRole('button', { name: /vergrößern/ })).toBeVisible();
});

/** Öffnet die Bildansicht und wartet, bis die Öffnen-Animation beendet ist (kein Timeout). */
const openViewer = async (page: Page) => {
	await photoPool(page)
		.getByRole('button', { name: /vergrößern/ })
		.click();
	const dialog = page.locator('dialog[open]');
	await expect(dialog).toBeVisible();
	await expect
		.poll(() => dialog.evaluate((element) => element.getAnimations({ subtree: true }).length))
		.toBe(0);
	return dialog;
};

test('Klick auf Foto öffnet die Bildansicht in Viewport-Breite', async ({ page }) => {
	const dialog = await openViewer(page);

	const box = await dialog.locator('img').boundingBox();
	const viewportWidth = page.viewportSize()?.width ?? 0;
	// Desktop begrenzt die Breite auf max-w-3xl (48rem = 768 px) und zentriert das Bild.
	const expectedWidth = Math.min(viewportWidth, 768);
	expect(box?.width).toBe(expectedWidth);
	expect(box?.x).toBe((viewportWidth - expectedWidth) / 2);
});

test('Schließen-Button liegt oben rechts auf dem Bild und schließt die Bildansicht', async ({
	page
}) => {
	await openViewer(page);

	const closeButton = page.getByRole('button', { name: 'Bild schließen' });
	const box = await closeButton.boundingBox();
	const viewport = page.viewportSize();
	expect(box?.width).toBeGreaterThanOrEqual(44);
	expect(box?.height).toBeGreaterThanOrEqual(44);
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan((viewport?.width ?? 0) / 2);
	const imageBox = await page.locator('dialog[open] img').boundingBox();
	expect(box?.x).toBeGreaterThanOrEqual(imageBox?.x ?? 0);
	expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
		(imageBox?.x ?? 0) + (imageBox?.width ?? 0)
	);
	expect(box?.y).toBeGreaterThanOrEqual(imageBox?.y ?? 0);
	expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
		(imageBox?.y ?? 0) + (imageBox?.height ?? 0)
	);

	await closeButton.click();
	await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('Die Bildansicht hat keine Zoom-Bedienelemente', async ({ page }) => {
	const dialog = await openViewer(page);

	await expect(dialog.getByRole('button')).toHaveCount(1);
	await expect(dialog.getByRole('button', { name: /vergrößern|verkleinern/i })).toHaveCount(0);
});

test('Escape schließt die Bildansicht und gibt den Fokus zurück', async ({ page }) => {
	await openViewer(page);

	await page.keyboard.press('Escape');

	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await expect(photoPool(page).getByRole('button', { name: /vergrößern/ })).toBeFocused();
});

test('Tippen auf den Hintergrund schließt die Bildansicht', async ({ page }) => {
	await openViewer(page);

	await page.mouse.click(5, 5);
	await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('Entfernen-Button löst nicht die Bildansicht aus und funktioniert weiterhin', async ({
	page
}) => {
	await photoPool(page)
		.getByRole('button', { name: /entfernen/ })
		.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Entfernen', exact: true }).click();

	await expect(page.locator('dialog[open]')).toHaveCount(0);
	await expect(photoPool(page).getByRole('button', { name: /vergrößern/ })).toHaveCount(0);
});

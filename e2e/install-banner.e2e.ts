import type { Page } from '@playwright/test';
import { chooseAppMode } from './helpers/appMode';
import { test, expect } from './fixtures';

const showInstallBanner = async (page: Page) => {
	await page.goto('/');
	// Der Modus-Wechsel geht erst nach der Hydration, danach hört installPrompt auf das Event.
	await chooseAppMode(page);
	await page.evaluate(() => {
		const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
			prompt: async () => {},
			userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' })
		});
		window.dispatchEvent(event);
	});
	const banner = page.getByRole('note').filter({ hasText: 'Installiere die App' });
	await expect(banner).toBeVisible();
	// Hinweis und Aktionsleiste gleiten ein; gemessen wird erst im Endzustand.
	await page.waitForFunction(() => document.getAnimations().length === 0);
	return banner;
};

const bottomOf = (page: Page, name: string) =>
	page.getByRole('button', { name }).evaluate((element) => element.getBoundingClientRect().bottom);

test('„Absenden“ und „Zurücksetzen“ stehen über dem Installationshinweis', async ({ page }) => {
	const banner = await showInstallBanner(page);
	const bannerTop = () => banner.evaluate((element) => element.getBoundingClientRect().top);

	for (const name of ['Absenden', 'Zurücksetzen']) {
		await expect.poll(async () => (await bottomOf(page, name)) <= (await bannerTop())).toBe(true);
	}
});

test('Die Aktionsleiste rückt nach dem Schließen des Hinweises an den unteren Rand', async ({
	page,
	isMobile
}) => {
	// Am Desktop stehen die Aktionen in der Zusammenfassung statt in einer fixierten Leiste.
	test.skip(!isMobile, 'Die fixierte Aktionsleiste gibt es nur mobil');
	const banner = await showInstallBanner(page);
	const bannerHeight = await banner.evaluate((element) => element.getBoundingClientRect().height);
	const bottomAboveBanner = await bottomOf(page, 'Absenden');

	await banner.getByRole('button', { name: 'Hinweis schließen' }).click();
	await expect(banner).toBeHidden();

	// Toleranz für Subpixel-Rundung der Hinweis-Höhe.
	await expect
		.poll(() => bottomOf(page, 'Absenden'))
		.toBeCloseTo(bottomAboveBanner + bannerHeight, 0);
});

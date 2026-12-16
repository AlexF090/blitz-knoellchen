import { chooseAppMode } from './helpers/appMode';
import { test, expect } from './fixtures';

test('„Absenden“ steht über dem Installationshinweis und rückt nach dem Schließen nach unten', async ({
	page
}) => {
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
	const submit = page.getByRole('button', { name: 'Absenden' });
	await expect(banner).toBeVisible();
	await expect(submit).toBeVisible();

	await expect
		.poll(async () => {
			const [bannerBox, submitBox] = await Promise.all([
				banner.boundingBox(),
				submit.boundingBox()
			]);
			return bannerBox && submitBox ? submitBox.y + submitBox.height <= bannerBox.y : false;
		})
		.toBe(true);
	const submitBottomAboveBanner = await submit.evaluate(
		(element) => element.getBoundingClientRect().bottom
	);

	await banner.getByRole('button', { name: 'Hinweis schließen' }).click();
	await expect(banner).toBeHidden();
	// Am Desktop steht „Absenden“ in der Zusammenfassung; die rückt nur bei langem Inhalt nach.
	if (test.info().project.name !== 'mobile') return;
	await expect
		.poll(() => submit.evaluate((element) => element.getBoundingClientRect().bottom))
		.toBeGreaterThan(submitBottomAboveBanner);
});

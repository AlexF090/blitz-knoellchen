import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExifReader from 'exifreader';
import type { Locator, Page } from '@playwright/test';
import { chooseAppMode } from './helpers/appMode';
import { photoPool } from './helpers/photoPool';
import { test, expect } from './fixtures';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 600 × 400: blauer Grund mit weißem Rechteck von (200, 130) bis (400, 270), EXIF-Datum
// 2026:03:01 14:30:00 und GPS-Position in Köln.
const FIXTURE = path.join(__dirname, 'fixtures/photo-with-gps.jpg');

/** Ein Bildpunkt am Rand des weißen Rechtecks: Weiß vorher, Mischfarbe im Mosaik. */
const PROBE = { x: 202, y: 200 };

test.beforeEach(async ({ page }) => {
	await page.route('**/api/geocode**', (route) => route.fulfill({ json: { address: null } }));
	await page.goto('/');
	await chooseAppMode(page);
	await page.locator('#photo-pool-input').setInputFiles(FIXTURE);
	await expect(photoPool(page).getByRole('button', { name: /vergrößern/ })).toBeVisible();
});

/** Rotwert eines Bildpunkts des gezeigten Fotos in Originalgröße. */
const redAt = (image: Locator, point: { x: number; y: number }) =>
	image.evaluate(async (element: HTMLImageElement, { x, y }) => {
		await element.decode();
		const canvas = document.createElement('canvas');
		canvas.width = element.naturalWidth;
		canvas.height = element.naturalHeight;
		const context = canvas.getContext('2d')!;
		context.drawImage(element, 0, 0);
		return context.getImageData(x, y, 1, 1).data[0];
	}, point);

/** Bildschirmposition eines Bildpunkts im eingepassten Foto (`object-contain`). */
const screenPoint = async (image: Locator, point: { x: number; y: number }) =>
	await image.evaluate((element: HTMLImageElement, { x, y }) => {
		const rect = element.getBoundingClientRect();
		const fit = Math.min(rect.width / element.naturalWidth, rect.height / element.naturalHeight);
		const offsetX = (rect.width - element.naturalWidth * fit) / 2;
		const offsetY = (rect.height - element.naturalHeight * fit) / 2;
		return { x: rect.left + offsetX + x * fit, y: rect.top + offsetY + y * fit };
	}, point);

/** Zieht ein Rechteck zwischen zwei Bildpunkten: am Desktop mit der Maus, mobil per Finger. */
const drawRectangle = async (
	page: Page,
	image: Locator,
	isMobile: boolean,
	from: { x: number; y: number },
	to: { x: number; y: number }
) => {
	const start = await screenPoint(image, from);
	const end = await screenPoint(image, to);
	if (!isMobile) {
		await page.mouse.move(start.x, start.y);
		await page.mouse.down();
		await page.mouse.move(end.x, end.y, { steps: 5 });
		await page.mouse.up();
		return;
	}
	// Playwright kennt keine Wischgeste; echte Touch-Ereignisse über das DevTools-Protokoll.
	const session = await page.context().newCDPSession(page);
	await session.send('Input.dispatchTouchEvent', {
		type: 'touchStart',
		touchPoints: [{ x: start.x, y: start.y }]
	});
	for (let step = 1; step <= 5; step++) {
		await session.send('Input.dispatchTouchEvent', {
			type: 'touchMove',
			touchPoints: [
				{
					x: start.x + ((end.x - start.x) * step) / 5,
					y: start.y + ((end.y - start.y) * step) / 5
				}
			]
		});
	}
	await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await session.detach();
};

/** Liest die Bytes des einzigen Fotos im gespeicherten Entwurf. */
const readDraftPhotoBytes = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<number[] | null>((resolve) => {
				const request = indexedDB.open('blitz-knoellchen');
				request.onsuccess = () => {
					const read = request.result
						.transaction('draftPhotos')
						.objectStore('draftPhotos')
						.getAll();
					read.onsuccess = async () => {
						const photos = read.result as { blob: Blob }[];
						if (photos.length !== 1) return resolve(null);
						resolve(Array.from(new Uint8Array(await photos[0].blob.arrayBuffer())));
					};
				};
			})
	);

test('verpixelt einen gezogenen Bereich, nimmt ihn zurück und behält Datum und GPS', async ({
	page,
	isMobile
}) => {
	// Die Karte des Vorfalls steht nach dem Pool, ihr „vergrößern“-Button öffnet die Lightbox.
	await page
		.getByRole('button', { name: /vergrößern/ })
		.last()
		.click();
	const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
	const image = dialog.getByRole('img');
	await expect.poll(() => redAt(image, PROBE)).toBeGreaterThan(240);

	await dialog.getByRole('button', { name: 'Verpixeln' }).click();
	await expect(dialog.getByRole('button', { name: 'Verpixeln' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await drawRectangle(page, image, isMobile, { x: 150, y: 100 }, { x: 300, y: 300 });

	await expect.poll(() => redAt(image, PROBE)).toBeLessThan(220);
	await expect(dialog.getByRole('button', { name: 'Rückgängig' })).toBeEnabled();

	await dialog.getByRole('button', { name: 'Rückgängig' }).click();
	await expect.poll(() => redAt(image, PROBE)).toBeGreaterThan(240);
	await expect(dialog.getByRole('button', { name: 'Rückgängig' })).toBeDisabled();

	await drawRectangle(page, image, isMobile, { x: 150, y: 100 }, { x: 300, y: 300 });
	await expect.poll(() => redAt(image, PROBE)).toBeLessThan(220);
	await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();
	await expect(dialog).toBeHidden();

	// Das verpixelte Foto ersetzt das Original auch im Pool.
	const poolImage = photoPool(page)
		.getByRole('button', { name: /vergrößern/ })
		.locator('img');
	await expect.poll(() => redAt(poolImage, PROBE)).toBeLessThan(220);

	// Im Entwurf liegt nur noch die verpixelte Fassung, mit Aufnahmedatum und GPS-Position.
	let bytes: number[] | null = null;
	await expect
		.poll(async () => {
			bytes = await readDraftPhotoBytes(page);
			return bytes?.length ?? 0;
		})
		.toBeGreaterThan(0);
	const tags = ExifReader.load(new Uint8Array(bytes!).buffer, { expanded: true });
	expect(tags.exif?.DateTimeOriginal?.description).toBe('2026:03:01 14:30:00');
	expect(tags.gps?.Latitude).toBeCloseTo(50.9375, 3);
	expect(tags.gps?.Longitude).toBeCloseTo(6.9603, 3);
});

test('Escape verlässt erst den Verpixeln-Modus, dann die Lightbox', async ({ page }) => {
	await page
		.getByRole('button', { name: /vergrößern/ })
		.last()
		.click();
	const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
	const toggle = dialog.getByRole('button', { name: 'Verpixeln' });
	await toggle.focus();
	await page.keyboard.press('Enter');
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');

	await page.keyboard.press('Escape');
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	await expect(dialog).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
});

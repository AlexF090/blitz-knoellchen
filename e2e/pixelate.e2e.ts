import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExifReader from 'exifreader';
import type { Locator, Page } from '@playwright/test';
import { chooseAppMode } from './helpers/appMode';
import { photoPool } from './helpers/photoPool';
import { submitReport } from './helpers/submitReport';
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

/**
 * Rotwert eines Bildpunkts des gezeigten Fotos in Originalgröße; `null`, solange das Foto gerade
 * wechselt.
 */
const redAt = (image: Locator, point: { x: number; y: number }) =>
	image.evaluate(async (element: HTMLImageElement, { x, y }) => {
		// `decode()` scheitert mit EncodingError, wenn das Verpixeln die Quelle währenddessen
		// austauscht. `null` lässt `expect.poll` weiter abfragen, statt den Test abzubrechen.
		const isDecoded = await element.decode().then(
			() => true,
			() => false
		);
		if (!isDecoded) return null;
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

interface DraftPhotoBytes {
	/** Bytes des Fotos im Pool. */
	photo: number[];
	/** Bytes des gemerkten Originals; `null` ohne Original. */
	original: number[] | null;
	/** Anzahl aller Blobs im Foto-Store des Entwurfs. */
	blobCount: number;
}

/** Liest Foto und Original des einzigen Fotos im gespeicherten Entwurf; `null` ohne Entwurf. */
const readDraftPhoto = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<DraftPhotoBytes | null>((resolve) => {
				const request = indexedDB.open('blitz-knoellchen');
				request.onsuccess = () => {
					const transaction = request.result.transaction(['draft', 'draftPhotos']);
					const readDraft = transaction.objectStore('draft').get('default');
					const readBlobs = transaction.objectStore('draftPhotos').getAll();
					transaction.oncomplete = async () => {
						const draft = readDraft.result as
							{ photos: { id: string; originalId?: string }[] } | undefined;
						const blobs = readBlobs.result as { id: string; blob: Blob }[];
						if (draft?.photos.length !== 1) return resolve(null);
						const bytesOf = async (id: string | undefined) => {
							const entry = blobs.find((candidate) => candidate.id === id);
							return entry ? Array.from(new Uint8Array(await entry.blob.arrayBuffer())) : null;
						};
						const [{ id, originalId }] = draft.photos;
						const photo = await bytesOf(id);
						if (!photo) return resolve(null);
						resolve({ photo, original: await bytesOf(originalId), blobCount: blobs.length });
					};
				};
			})
	);

/** Öffnet die Lightbox über das Foto in der Karte des Vorfalls. */
const openVehicleLightbox = async (page: Page) => {
	// Die Karte des Vorfalls steht nach dem Pool, ihr „vergrößern“-Button öffnet die Lightbox.
	await page
		.getByRole('button', { name: /vergrößern/ })
		.last()
		.click();
	const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
	const image = dialog.getByRole('img');
	await expect
		.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
		.toBeGreaterThan(0);
	return { dialog, image };
};

/** Verpixelt den Bereich um PROBE und schließt die Lightbox wieder. */
const pixelateAndClose = async (page: Page, isMobile: boolean) => {
	const { dialog, image } = await openVehicleLightbox(page);
	await dialog.getByRole('button', { name: 'Verpixeln' }).click();
	await drawRectangle(page, image, isMobile, { x: 150, y: 100 }, { x: 300, y: 300 });
	await expect.poll(() => redAt(image, PROBE)).toBeLessThan(220);
	await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();
	await expect(dialog).toBeHidden();
};

/** Das Foto im Pool. */
const poolImage = (page: Page) =>
	photoPool(page)
		.getByRole('button', { name: /vergrößern/ })
		.locator('img');

test('verpixelt einen gezogenen Bereich, nimmt ihn zurück und behält Datum und GPS', async ({
	page,
	isMobile
}) => {
	const { dialog, image } = await openVehicleLightbox(page);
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
	await expect.poll(() => redAt(poolImage(page), PROBE)).toBeLessThan(220);

	// Im Entwurf liegen die verpixelte Fassung und das Original, beide mit Aufnahmedatum und GPS.
	let stored: DraftPhotoBytes | null = null;
	await expect
		.poll(async () => {
			stored = await readDraftPhoto(page);
			return stored?.original?.length ?? 0;
		})
		.toBeGreaterThan(0);
	for (const bytes of [stored!.photo, stored!.original!]) {
		const tags = ExifReader.load(new Uint8Array(bytes).buffer, { expanded: true });
		expect(tags.exif?.DateTimeOriginal?.description).toBe('2026:03:01 14:30:00');
		expect(tags.gps?.Latitude).toBeCloseTo(50.9375, 3);
		expect(tags.gps?.Longitude).toBeCloseTo(6.9603, 3);
	}
});

test('legt die Werkzeugleiste unten auf das Foto, über das Kennzeichenfeld', async ({ page }) => {
	const { dialog } = await openVehicleLightbox(page);
	const stage = dialog.locator('[role="presentation"]');
	const toolbar = dialog.getByRole('group', { name: 'Ansicht und Verpixeln' });
	await dialog.getByRole('button', { name: 'Verpixeln' }).click();
	await expect(dialog.getByTestId('pixelate-status')).toHaveText('Rechteck über Personen ziehen');

	const stageBox = (await stage.boundingBox())!;
	const toolbarBox = (await toolbar.boundingBox())!;
	const hintBox = (await dialog.getByTestId('pixelate-status').boundingBox())!;
	const plateBox = (await dialog.getByLabel('Kennzeichen').boundingBox())!;
	const closeBox = (await dialog
		.getByRole('button', { name: 'Vorschau schließen' })
		.boundingBox())!;

	// Leiste vollständig auf der Bildfläche, mittig, unten und über dem Kennzeichenfeld.
	expect(toolbarBox.y).toBeGreaterThanOrEqual(stageBox.y);
	expect(toolbarBox.y + toolbarBox.height).toBeLessThanOrEqual(stageBox.y + stageBox.height);
	expect(toolbarBox.y + toolbarBox.height).toBeGreaterThan(stageBox.y + stageBox.height - 16);
	expect(
		Math.abs(toolbarBox.x + toolbarBox.width / 2 - (stageBox.x + stageBox.width / 2))
	).toBeLessThan(1);
	expect(toolbarBox.y + toolbarBox.height).toBeLessThanOrEqual(plateBox.y);
	// Der Hinweis steht einzeilig über der Leiste, das Schließen oben rechts.
	expect(hintBox.y + hintBox.height).toBeLessThanOrEqual(toolbarBox.y);
	expect(hintBox.height).toBeLessThan(48);
	expect(closeBox.y).toBeLessThan(stageBox.y + 16);
	expect(closeBox.x + closeBox.width).toBeGreaterThan(stageBox.x + stageBox.width - 16);
	for (const name of ['Verkleinern', 'Vergrößern', 'Verpixeln', 'Rückgängig']) {
		const box = (await toolbar.getByRole('button', { name }).boundingBox())!;
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(box.width).toBeGreaterThanOrEqual(44);
	}

	// Die Box schmiegt sich an das Foto: Der dunkle Rand ober- und unterhalb ist höchstens halb so
	// hoch wie bei einer Box in voller Höhe (92 dvh mobil, 85 dvh ab 640 px Breite).
	const viewport = page.viewportSize()!;
	const dialogBox = (await dialog.locator('.lightbox-box').boundingBox())!;
	const footerHeight = dialogBox.height - stageBox.height;
	const fullStageHeight = viewport.height * (viewport.width >= 640 ? 0.85 : 0.92) - footerHeight;
	const photoHeight = Math.min(stageBox.width * (400 / 600), fullStageHeight);
	expect(stageBox.height - photoHeight).toBeLessThanOrEqual(
		(fullStageHeight - photoHeight) / 2 + 2
	);
});

test('entfernt die Verpixelung nach dem Schließen und nach dem Neuladen', async ({
	page,
	isMobile
}) => {
	await pixelateAndClose(page, isMobile);

	// Nach dem Schließen: Das Original kommt zurück, im Pool und im Entwurf.
	let { dialog, image } = await openVehicleLightbox(page);
	await expect(dialog.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Verpixelung entfernen' }).click();
	await expect.poll(() => redAt(image, PROBE)).toBeGreaterThan(240);
	await expect(dialog.getByRole('button', { name: 'Verpixelung entfernen' })).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();
	await expect.poll(() => redAt(poolImage(page), PROBE)).toBeGreaterThan(240);
	await expect
		.poll(async () => {
			const stored = await readDraftPhoto(page);
			return stored && { hasOriginal: stored.original !== null, blobCount: stored.blobCount };
		})
		.toEqual({ hasOriginal: false, blobCount: 1 });

	// Nach dem Neuladen: Das Original liegt weiter im Entwurf.
	await pixelateAndClose(page, isMobile);
	await expect.poll(async () => (await readDraftPhoto(page))?.blobCount).toBe(2);
	await page.reload();
	await page.getByRole('button', { name: 'Fortsetzen' }).click();
	await expect.poll(() => redAt(poolImage(page), PROBE)).toBeLessThan(220);

	({ dialog, image } = await openVehicleLightbox(page));
	await dialog.getByRole('button', { name: 'Verpixelung entfernen' }).focus();
	await page.keyboard.press('Enter');
	await expect.poll(() => redAt(image, PROBE)).toBeGreaterThan(240);
	await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();
	await expect.poll(() => redAt(poolImage(page), PROBE)).toBeGreaterThan(240);
	await expect.poll(async () => (await readDraftPhoto(page))?.blobCount).toBe(1);
});

test('sendet nur die verpixelte Fassung und löscht das Original danach', async ({
	page,
	isMobile
}) => {
	const sentBodies: Buffer[] = [];
	await page.route('**/api/send', async (route) => {
		sentBodies.push(route.request().postDataBuffer() ?? Buffer.alloc(0));
		await route.fulfill({ json: { ok: true } });
	});

	await page.locator('#firstName').fill('Max');
	await page.locator('#lastName').fill('Mustermann');
	await page.locator('#addressStreet').fill('Musterstraße 1');
	await page.locator('#addressPostcode').fill('50667');
	await page.locator('#addressCity').fill('Köln');
	await page.locator('#email').fill('max@example.com');
	await page.locator('[id^="locationStreet-"]').fill('Domkloster');
	await page.locator('[id^="locationPostcode-"]').fill('50667');
	await page.locator('[id^="locationCity-"]').fill('Köln');
	await page.getByLabel('Halten/Parken auf dem Gehweg').check();
	await page.getByLabel('Kennzeichen').fill('K AB 1234');
	await page.getByLabel('Fahrzeugart').selectOption('PKW');
	await page.getByRole('button', { name: 'Unbekannt', exact: true }).click();
	await page.getByLabel('Farbe').fill('Rot');

	await pixelateAndClose(page, isMobile);
	let stored: DraftPhotoBytes | null = null;
	await expect
		.poll(async () => {
			stored = await readDraftPhoto(page);
			return stored?.original?.length ?? 0;
		})
		.toBeGreaterThan(0);

	await submitReport(page);
	await expect(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' })).toBeVisible();

	expect(sentBodies).toHaveLength(1);
	const [body] = sentBodies;
	expect(body.includes(Buffer.from(stored!.photo))).toBe(true);
	expect(body.includes(Buffer.from(stored!.original!))).toBe(false);

	// Nach dem Versand liegt weder Entwurf noch Original auf dem Gerät.
	await expect.poll(() => readDraftPhoto(page)).toBeNull();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					new Promise<number>((resolve) => {
						const request = indexedDB.open('blitz-knoellchen');
						request.onsuccess = () => {
							const count = request.result
								.transaction('draftPhotos')
								.objectStore('draftPhotos')
								.count();
							count.onsuccess = () => resolve(count.result);
						};
					})
			)
		)
		.toBe(0);
});

test('Escape verlässt erst den Verpixeln-Modus, dann die Lightbox', async ({ page }) => {
	const { dialog } = await openVehicleLightbox(page);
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

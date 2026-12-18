import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAppMode } from './helpers/appMode';
import { test, expect } from './fixtures';

declare global {
	interface Window {
		reportCspViolation: (directive: string, blockedUri: string) => void;
	}
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Synthetisches Fahrzeugheck mit erfundenem Kennzeichen, erzeugt von scripts/generate-plate-fixture.mjs.
const PLATE_PHOTO = path.join(__dirname, 'fixtures/plate-photo.jpg');
// Synthetische Nachtaufnahme: kleines Kennzeichen „K-XZ 4711“ mit Plaketten, rotem Streulicht und
// Unschärfe, ebenfalls aus scripts/generate-plate-fixture.mjs.
const NIGHT_PLATE_PHOTO = path.join(__dirname, 'fixtures/plate-photo-night.jpg');
// Synthetische Dämmerung: blaues Licht über der Szene, bläulich-dunkle Zeichen auf grauem
// Kennzeichen „K-QX 3579“, ebenfalls aus scripts/generate-plate-fixture.mjs.
const DUSK_PLATE_PHOTO = path.join(__dirname, 'fixtures/plate-photo-dusk.jpg');

// Echte Texterkennung gegen den Production-Build: lädt tesseract.js, den WASM-Kern und die
// Sprachdaten aus /ocr/ und sichert ab, dass die CSP weder Blob-Worker noch WASM blockiert.
test.describe('Aus Foto lesen', () => {
	// Erster Lauf lädt rund 7 MB und kompiliert WASM.
	test.setTimeout(90_000);

	let violations: string[];

	test.beforeEach(async ({ page }) => {
		violations = [];
		await page.exposeFunction('reportCspViolation', (directive: string, blockedUri: string) => {
			violations.push(`${directive}: ${blockedUri}`);
		});
		await page.addInitScript(() => {
			document.addEventListener('securitypolicyviolation', (event) => {
				window.reportCspViolation(event.violatedDirective, event.blockedURI);
			});
		});
		await page.route('**/api/geocode**', (route) => route.fulfill({ json: { address: null } }));
		await page.goto('/');
		await chooseAppMode(page);
	});

	test('liest das Kennzeichen aus dem per Zoom-Button herangezoomten Ausschnitt', async ({
		page
	}) => {
		await page.locator('#photo-pool-input').setInputFiles(PLATE_PHOTO);
		const plateField = page.locator('[id^="licensePlate-"]:not([id*="lightbox"])');
		// Pool und Fahrzeug-Karte haben beide „vergrößern“-Buttons; die Karte steht nach dem Pool.
		await page
			.getByRole('button', { name: /vergrößern/ })
			.last()
			.click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });

		// Zwei Stufen (1,5 × 1,5) zeigen die Mitte des Fotos, in der das Kennzeichen sitzt.
		await dialog.getByRole('button', { name: 'Vergrößern' }).click();
		await dialog.getByRole('button', { name: 'Vergrößern' }).click();
		await dialog.getByRole('button', { name: 'Aus Foto lesen' }).click();

		const lightboxField = dialog.getByLabel('Kennzeichen');
		await expect(lightboxField).toHaveValue('K-AB1234', { timeout: 60_000 });
		await expect(lightboxField).toBeFocused();
		await expect(dialog.getByRole('status')).toHaveText('Kennzeichen erkannt, bitte prüfen');

		await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();
		await expect(plateField).toHaveValue('K-AB1234');
		expect(violations).toEqual([]);
	});

	test('liest das Kennzeichen aus dem per Mausrad herangezoomten Ausschnitt', async ({
		page,
		isMobile
	}) => {
		// Das Mausrad gibt es nur mit Maus; auf dem Mobilgerät deckt der Zoom-Button-Test dasselbe ab.
		test.skip(isMobile, 'Mausrad-Zoom gibt es nur am Desktop');
		await page.locator('#photo-pool-input').setInputFiles(PLATE_PHOTO);
		await page
			.getByRole('button', { name: /vergrößern/ })
			.last()
			.click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
		const image = dialog.getByRole('img', { name: /Beweisfoto|Foto/ });
		const box = (await image.boundingBox())!;

		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.wheel(0, -90);
		await dialog.getByRole('button', { name: 'Aus Foto lesen' }).click();

		await expect(dialog.getByLabel('Kennzeichen')).toHaveValue('K-AB1234', { timeout: 60_000 });
		expect(violations).toEqual([]);
	});

	test('liest das Kennzeichen ohne Zoom aus dem ganzen sichtbaren Foto, geöffnet vom Formularfeld', async ({
		page
	}) => {
		await page.locator('#photo-pool-input').setInputFiles(PLATE_PHOTO);
		const plateField = page.locator('[id^="licensePlate-"]:not([id*="lightbox"])');
		await page.getByRole('button', { name: 'Aus Foto lesen' }).click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });

		await dialog.getByRole('button', { name: 'Aus Foto lesen' }).click();
		await expect(dialog.getByLabel('Kennzeichen')).toHaveValue('K-AB1234', { timeout: 60_000 });

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(plateField).toHaveValue('K-AB1234');
		expect(violations).toEqual([]);
	});

	test('liest ein kleines Kennzeichen mit Plaketten aus einer Nachtaufnahme nach Zoom', async ({
		page
	}) => {
		await page.locator('#photo-pool-input').setInputFiles(NIGHT_PLATE_PHOTO);
		await page
			.getByRole('button', { name: /vergrößern/ })
			.last()
			.click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });

		// Drei Stufen (1,5³ ≈ 3,4) auf die Bildmitte, in der das Kennzeichen sitzt.
		for (let step = 0; step < 3; step++) {
			await dialog.getByRole('button', { name: 'Vergrößern' }).click();
		}
		await dialog.getByRole('button', { name: 'Aus Foto lesen' }).click();

		await expect(dialog.getByLabel('Kennzeichen')).toHaveValue('K-XZ4711', { timeout: 60_000 });
		expect(violations).toEqual([]);
	});

	test('liest ein Kennzeichen mit bläulichen Zeichen aus einer Dämmerungsaufnahme', async ({
		page
	}) => {
		await page.locator('#photo-pool-input').setInputFiles(DUSK_PLATE_PHOTO);
		await page
			.getByRole('button', { name: /vergrößern/ })
			.last()
			.click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });

		// Zwei Stufen (1,5² = 2,25) auf die Bildmitte, in der das Kennzeichen sitzt.
		for (let step = 0; step < 2; step++) {
			await dialog.getByRole('button', { name: 'Vergrößern' }).click();
		}
		await dialog.getByRole('button', { name: 'Aus Foto lesen' }).click();

		await expect(dialog.getByLabel('Kennzeichen')).toHaveValue('K-QX3579', { timeout: 60_000 });
		expect(violations).toEqual([]);
	});

	test('übernimmt eine Korrektur im Feld der Foto-Vorschau ins Formular, normalisiert', async ({
		page
	}) => {
		await page.locator('#photo-pool-input').setInputFiles(PLATE_PHOTO);
		await page
			.getByRole('button', { name: /vergrößern/ })
			.last()
			.click();
		const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });

		await dialog.getByLabel('Kennzeichen').fill('m ab 99');
		await dialog.getByLabel('Kennzeichen').blur();
		await dialog.getByRole('button', { name: 'Vorschau schließen' }).click();

		await expect(page.locator('[id^="licensePlate-"]:not([id*="lightbox"])')).toHaveValue('M-AB99');
	});
});

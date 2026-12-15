import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import PhotoViewer, { type ViewerPhoto } from './PhotoViewer.svelte';

// Minimales, aber echtes 2x2-PNG, damit das Bild dekodiert und Maße hat.
const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEUlEQVR42mNkYPhfz0AAYByRAgD16w1zHxLGAgAAAABJRU5ErkJggg==';
const pngBytes = Uint8Array.from(atob(PNG_BASE64), (char) => char.charCodeAt(0));

const makePhoto = (): ViewerPhoto => ({
	blob: new Blob([pngBytes], { type: 'image/png' }),
	alt: 'Testfoto'
});

const stubReducedMotion = (matches: boolean) => {
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({ matches }))
	);
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	document.body.replaceChildren();
	document.body.style.overflow = '';
});

describe('PhotoViewer', () => {
	it('bleibt geschlossen, solange photo null ist', async () => {
		const { container } = await render(PhotoViewer, { photo: null, onClose: vi.fn() });
		expect(container.querySelector('dialog')?.open).toBe(false);
	});

	it('öffnet mit Bild und Alt-Text und sperrt den Seiten-Scroll', async () => {
		stubReducedMotion(true);
		const { container } = await render(PhotoViewer, { photo: makePhoto(), onClose: vi.fn() });

		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
		await expect.element(page.getByRole('img', { name: 'Testfoto' })).toBeVisible();
		expect(document.body.style.overflow).toBe('hidden');
	});

	it('nutzt „Beweisfoto“ als Alt-Text, wenn keiner übergeben ist', async () => {
		stubReducedMotion(true);
		await render(PhotoViewer, { photo: { blob: makePhoto().blob }, onClose: vi.fn() });

		await expect.element(page.getByRole('img', { name: 'Beweisfoto' })).toBeVisible();
	});

	it('hat einen benannten Schließen-Button', async () => {
		stubReducedMotion(true);
		await render(PhotoViewer, { photo: makePhoto(), onClose: vi.fn() });

		await expect.element(page.getByRole('button', { name: 'Bild schließen' })).toBeVisible();
	});

	it('setzt den Schließen-Button in denselben Container wie das Bild, damit er auf dem Bild liegt', async () => {
		stubReducedMotion(true);
		await render(PhotoViewer, { photo: makePhoto(), onClose: vi.fn() });

		const button = await page.getByRole('button', { name: 'Bild schließen' }).element();
		const image = await page.getByRole('img', { name: 'Testfoto' }).element();
		expect(button.parentElement).toBe(image.parentElement);
	});

	it('meldet onClose beim Klick auf den Schließen-Button', async () => {
		stubReducedMotion(true);
		const onClose = vi.fn();
		await render(PhotoViewer, { photo: makePhoto(), onClose });

		await userEvent.click(page.getByRole('button', { name: 'Bild schließen' }));

		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('meldet onClose bei Escape und lässt den Dialog für die Animation offen', async () => {
		stubReducedMotion(true);
		const onClose = vi.fn();
		const { container } = await render(PhotoViewer, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		await userEvent.keyboard('{Escape}');

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(container.querySelector('dialog')?.open).toBe(true);
	});

	it('meldet onClose beim Tippen auf den Hintergrund, nicht aber auf das Bild', async () => {
		stubReducedMotion(true);
		const onClose = vi.fn();
		const { container } = await render(PhotoViewer, { photo: makePhoto(), onClose });
		await expect.element(page.getByRole('img', { name: 'Testfoto' })).toBeVisible();

		await userEvent.click(page.getByRole('img', { name: 'Testfoto' }));
		expect(onClose).not.toHaveBeenCalled();

		container.querySelector('dialog')?.click();
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('bietet weder Zoom-Buttons noch Zoom-Gesten', async () => {
		stubReducedMotion(true);
		const { container } = await render(PhotoViewer, { photo: makePhoto(), onClose: vi.fn() });
		await expect.element(page.getByRole('img', { name: 'Testfoto' })).toBeVisible();

		expect(page.getByRole('button', { name: /vergrößern|verkleinern/i }).elements()).toHaveLength(
			0
		);
		expect(container.querySelectorAll('button')).toHaveLength(1);
	});

	it('schließt nach dem Zurücksetzen von photo und stellt Scroll und Fokus wieder her', async () => {
		stubReducedMotion(true);
		const trigger = document.createElement('button');
		trigger.textContent = 'Vorschaubild';
		document.body.append(trigger);
		trigger.focus();

		const { container, rerender } = await render(PhotoViewer, {
			photo: makePhoto(),
			origin: trigger,
			onClose: vi.fn()
		});
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		await rerender({ photo: null, origin: trigger, onClose: vi.fn() });

		await expect.poll(() => container.querySelector('dialog')?.open).toBe(false);
		expect(document.activeElement).toBe(trigger);
		expect(document.body.style.overflow).toBe('');
	});

	it('animiert Öffnen und Schließen, sofern Bewegung erlaubt ist', async () => {
		stubReducedMotion(false);
		const animate = vi.spyOn(Element.prototype, 'animate');
		const { container, rerender } = await render(PhotoViewer, {
			photo: makePhoto(),
			onClose: vi.fn()
		});
		await expect.poll(() => animate.mock.calls.length).toBe(3);
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		await rerender({ photo: null, onClose: vi.fn() });

		await expect.poll(() => animate.mock.calls.length).toBe(6);
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(false);
	});

	it('lässt das Foto aus dem Ursprungselement wachsen, wenn es sichtbar ist', async () => {
		stubReducedMotion(false);
		const origin = document.createElement('button');
		origin.style.cssText = 'position:fixed;top:20px;left:20px;width:60px;height:60px';
		document.body.append(origin);
		const animate = vi.spyOn(Element.prototype, 'animate');
		await render(PhotoViewer, { photo: makePhoto(), origin, onClose: vi.fn() });

		await expect.poll(() => animate.mock.calls.length).toBe(3);
		const keyframeSets = animate.mock.calls.map(([keyframes]) => JSON.stringify(keyframes));
		expect(keyframeSets.some((keyframes) => keyframes.includes('clipPath'))).toBe(true);
	});

	it('tauscht das Foto, wenn die Ansicht schon offen ist', async () => {
		stubReducedMotion(true);
		const { container, rerender } = await render(PhotoViewer, {
			photo: makePhoto(),
			onClose: vi.fn()
		});
		await expect.element(page.getByRole('img', { name: 'Testfoto' })).toBeVisible();

		await rerender({ photo: { ...makePhoto(), alt: 'Anderes Foto' }, onClose: vi.fn() });

		await expect.element(page.getByRole('img', { name: 'Anderes Foto' })).toBeVisible();
		expect(container.querySelector('dialog')?.open).toBe(true);
	});

	it('verzichtet bei reduzierter Bewegung auf Animationen', async () => {
		stubReducedMotion(true);
		const animate = vi.spyOn(Element.prototype, 'animate');
		const { container, rerender } = await render(PhotoViewer, {
			photo: makePhoto(),
			onClose: vi.fn()
		});
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		await rerender({ photo: null, onClose: vi.fn() });

		await expect.poll(() => container.querySelector('dialog')?.open).toBe(false);
		expect(animate).not.toHaveBeenCalled();
	});
});

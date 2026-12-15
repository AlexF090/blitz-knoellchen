import { describe, expect, it, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
import PhotoLightbox, { type LightboxPhoto } from './PhotoLightbox.svelte';

// Minimales, aber echtes 2x2-PNG (statt beliebiger Bytes) — damit <img onload> tatsächlich
// feuert und naturalWidth/naturalHeight gesetzt sind (relevant für updateBaseSize()).
const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEUlEQVR42mNkYPhfz0AAYByRAgD16w1zHxLGAgAAAABJRU5ErkJggg==';

const pngBytes = Uint8Array.from(atob(PNG_BASE64), (char) => char.charCodeAt(0));

const makePhoto = (): LightboxPhoto => ({
	blob: new Blob([pngBytes], { type: 'image/png' }),
	alt: 'Testfoto'
});

// Wartet, bis das Bild tatsächlich geladen ist (naturalWidth/Height gesetzt) — relevant, damit
// updateBaseSize() eine reale baseSize berechnet und clampTranslate() nicht wegen baseSize.width
// === 0 vorzeitig zurückkehrt.
const waitForImageLoad = async (img: HTMLImageElement | null | undefined) => {
	await expect.poll(() => img?.naturalWidth ?? 0).toBeGreaterThan(0);
};

describe('PhotoLightbox', () => {
	it('öffnet den Dialog nicht, wenn photo null ist', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: null, onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(false);
	});

	it('öffnet den Dialog, sobald das photo-Prop gesetzt wird', async () => {
		const onClose = vi.fn();
		const { container, rerender } = await render(PhotoLightbox, { photo: null, onClose });

		await rerender({ photo: makePhoto(), onClose });

		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
		const img = container.querySelector('img');
		expect(img).not.toBeNull();
		expect(img?.getAttribute('alt')).toBe('Testfoto');
	});

	it('öffnet den Dialog nicht erneut, wenn direkt ein neues photo gesetzt wird, während er schon offen ist', async () => {
		const onClose = vi.fn();
		const { container, rerender } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const dialog = container.querySelector<HTMLDialogElement>('dialog');
		await expect.poll(() => dialog?.open).toBe(true);
		const showModalSpy = vi.spyOn(dialog!, 'showModal');

		// Kein Zwischenschritt über null — der Dialog ist beim Wechsel bereits offen, der
		// showModal()-Zweig darf dann nicht erneut greifen (dialog.open ist schon true).
		await rerender({ photo: makePhoto(), onClose });

		await expect.poll(() => dialog?.open).toBe(true);
		expect(showModalSpy).not.toHaveBeenCalled();
	});

	it('schließt den Dialog wieder, wenn photo auf null zurückgesetzt wird', async () => {
		const onClose = vi.fn();
		const { container, rerender } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		await rerender({ photo: null, onClose });

		await expect.poll(() => container.querySelector('dialog')?.open).toBe(false);
	});

	it('ruft onClose auf, wenn der Schließen-Button geklickt wird', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		const closeButton = container.querySelector<HTMLButtonElement>(
			'button[aria-label="Vorschau schließen"]'
		);
		closeButton?.click();

		expect(onClose).toHaveBeenCalled();
	});

	it('ruft onClose auf, wenn auf den Backdrop (Dialog selbst) geklickt wird', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const dialog = container.querySelector<HTMLDialogElement>('dialog');
		await expect.poll(() => dialog?.open).toBe(true);

		dialog?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

		expect(onClose).toHaveBeenCalled();
	});

	it('klickt innerhalb des Inhalts löst kein onClose aus', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const img = container.querySelector<HTMLImageElement>('img');
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		img?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

		expect(onClose).not.toHaveBeenCalled();
	});

	it('zoomt bei einem Doppelklick auf das Bild und beim erneuten Doppelklick wieder zurück', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);

		panArea?.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })
		);

		await expect.poll(() => img?.style.transform).toContain('scale(3)');

		panArea?.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })
		);

		await expect.poll(() => img?.style.transform).toContain('scale(1)');
	});

	it('zoomt per Wheel-Event innerhalb der erlaubten Grenzen (Clamping nach oben und unten)', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
		await waitForImageLoad(img);

		// Weit über dem erlaubten Bereich (MAX_SCALE = 5) -> muss auf 5 geclamped werden.
		panArea?.dispatchEvent(
			new WheelEvent('wheel', {
				bubbles: true,
				cancelable: true,
				deltaY: -100000,
				clientX: 100,
				clientY: 100
			})
		);
		await expect.poll(() => img?.style.transform).toContain('scale(5)');

		// Weit unter dem erlaubten Bereich (MIN_SCALE = 1) -> muss auf 1 geclamped werden.
		panArea?.dispatchEvent(
			new WheelEvent('wheel', {
				bubbles: true,
				cancelable: true,
				deltaY: 100000,
				clientX: 100,
				clientY: 100
			})
		);
		await expect.poll(() => img?.style.transform).toContain('scale(1)');
	});

	it('zoomt über die +/- Buttons und deaktiviert sie an den Grenzen', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		const zoomOutButton = container.querySelector<HTMLButtonElement>(
			'button[aria-label="Verkleinern"]'
		);
		const zoomInButton = container.querySelector<HTMLButtonElement>(
			'button[aria-label="Vergrößern"]'
		);
		expect(zoomOutButton?.disabled).toBe(true);
		expect(zoomInButton?.disabled).toBe(false);

		zoomInButton?.click();
		const img = container.querySelector<HTMLImageElement>('img');
		await expect.poll(() => img?.style.transform).toContain('scale(1.5)');
		expect(zoomOutButton?.disabled).toBe(false);

		zoomOutButton?.click();
		await expect.poll(() => img?.style.transform).toContain('scale(1)');
		expect(zoomOutButton?.disabled).toBe(true);
	});

	it('pannt mit einem einzelnen Pointer, sobald hineingezoomt wurde', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		// jsdom/echte Browser verweigern setPointerCapture für synthetische (nicht vom OS erzeugte)
		// Pointer — für den Test irrelevant, daher als No-Op gestubbt.
		if (panArea) panArea.setPointerCapture = vi.fn();
		// Erst reinzoomen, sonst wird bei scale === MIN_SCALE kein Pan gestartet.
		panArea?.dispatchEvent(
			new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })
		);
		await expect.poll(() => img?.style.transform).toContain('scale(3)');

		// Bewusst kein Vergleich auf eine konkrete Translate-Delta: je nach Container-/Viewport-
		// Größe kann clampTranslate() die Bewegung ganz oder teilweise abfangen. Relevant für den
		// Test ist, dass die Pointer-Pan-Pipeline (down/move/up) fehlerfrei durchläuft und der
		// Zoom-Zustand dabei erhalten bleibt.
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 100,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 140,
				clientY: 130
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointerup', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 140,
				clientY: 130
			})
		);

		await expect.poll(() => img?.style.transform).toContain('scale(3)');
	});

	it('zoomt per Zwei-Finger-Pinch (zwei gleichzeitige Pointer)', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		if (panArea) panArea.setPointerCapture = vi.fn();

		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 80,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				clientX: 120,
				clientY: 100
			})
		);
		// Finger auseinanderziehen -> Distanz verdoppelt sich -> Zoom nimmt zu.
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 40,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				clientX: 160,
				clientY: 100
			})
		);

		await expect.poll(() => img?.style.transform).not.toContain('scale(1)');

		panArea?.dispatchEvent(
			new PointerEvent('pointercancel', { bubbles: true, cancelable: true, pointerId: 1 })
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointerleave', { bubbles: true, cancelable: true, pointerId: 2 })
		);
	});

	it('ignoriert pointermove für eine nie registrierte pointerId', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		const transformBefore = img?.style.transform;

		// Kein vorheriges pointerdown für diese pointerId -> activePointers.has(...) ist false.
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 99,
				clientX: 200,
				clientY: 200
			})
		);

		expect(img?.style.transform).toBe(transformBefore);
	});

	it('pointermove für einen einzelnen Pointer bei scale === MIN_SCALE pannt nicht (kein Pan-Pointer gesetzt)', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		if (panArea) panArea.setPointerCapture = vi.fn();
		const transformBefore = img?.style.transform;

		// Ohne vorherigen Zoom bleibt scale === MIN_SCALE, handlePointerDown setzt daher keinen
		// panPointerId -> im Move-Handler greift weder der Pinch- noch der Pan-Zweig.
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 100,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 150,
				clientY: 150
			})
		);

		expect(img?.style.transform).toBe(transformBefore);
	});

	it('überspringt den Zoom-Anteil eines Pinch-Moves, wenn beide Finger deckungsgleich aufgesetzt wurden (lastPinchDistance === 0)', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		if (panArea) panArea.setPointerCapture = vi.fn();

		// Beide Finger an derselben Stelle -> pinchDistance() bei pointerdown ist 0.
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 100,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				clientX: 100,
				clientY: 100
			})
		);

		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 60,
				clientY: 100
			})
		);

		// lastPinchDistance war 0 -> der Zoom-Zweig (if (lastPinchDistance > 0)) darf für dieses
		// Move nicht greifen, scale bleibt bei MIN_SCALE (1) statt hochzuzoomen.
		expect(img?.style.transform).toContain('scale(1)');
	});

	it('setzt lastPinchMid/-Distance nicht zurück, wenn nach drei Pointern nur einer losgelassen wird (weiterhin zwei aktiv)', async () => {
		const onClose = vi.fn();
		const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose });
		const panArea = container.querySelector<HTMLDivElement>('[role="presentation"]');
		const img = container.querySelector<HTMLImageElement>('img');
		await waitForImageLoad(img);
		if (panArea) panArea.setPointerCapture = vi.fn();

		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 80,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				clientX: 120,
				clientY: 100
			})
		);
		// Dritter Pointer kommt dazu (size === 3) -> handlePointerDown setzt lastPinchMid/-Distance
		// dabei NICHT neu (Bedingung dort ist size === 2).
		panArea?.dispatchEvent(
			new PointerEvent('pointerdown', {
				bubbles: true,
				cancelable: true,
				pointerId: 3,
				clientX: 130,
				clientY: 100
			})
		);
		// Einer der drei geht wieder weg -> size sinkt auf 2, size < 2 ist false, also KEIN Reset
		// von lastPinchMid/-Distance.
		panArea?.dispatchEvent(
			new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 3 })
		);

		// Wäre fälschlich zurückgesetzt worden, würde dieses Move (lastPinchDistance dann 0) den
		// Zoom-Zweig überspringen und scale bliebe bei 1 — mit erhaltenem State zoomt es weiter.
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				clientX: 40,
				clientY: 100
			})
		);
		panArea?.dispatchEvent(
			new PointerEvent('pointermove', {
				bubbles: true,
				cancelable: true,
				pointerId: 2,
				clientX: 160,
				clientY: 100
			})
		);

		await expect.poll(() => img?.style.transform).not.toContain('scale(1)');
	});

	describe('Leisten und Auswahlmodus', () => {
		it('legt Zoom und Verpixeln als Leiste unten auf das Foto, das Schließen oben rechts', async () => {
			const { container } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn()
			});
			await waitForImageLoad(container.querySelector('img'));

			const stage = container.querySelector<HTMLElement>('[role="presentation"]')!;
			const toolbar = container.querySelector<HTMLElement>('[role="group"]')!;
			const closeButton = container.querySelector('[aria-label="Vorschau schließen"]')!;
			expect(toolbar.getAttribute('aria-label')).toBe('Ansicht und Verpixeln');
			expect(stage.contains(toolbar)).toBe(true);
			expect(stage.contains(closeButton)).toBe(true);
			expect([...toolbar.querySelectorAll('button')].map((element) => element.ariaLabel)).toEqual([
				'Verkleinern',
				'Vergrößern',
				'Verpixeln'
			]);

			// Die Position selbst kommt aus Tailwind-Klassen, die Komponententests nicht laden;
			// sie prüft e2e/pixelate.e2e.ts.
		});

		it('passt die Höhe der Bildfläche an das Seitenverhältnis des Fotos an', async () => {
			const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose: vi.fn() });
			const stage = container.querySelector<HTMLElement>('[role="presentation"]')!;
			const heightBeforeLoad = stage.getBoundingClientRect().height;
			await waitForImageLoad(container.querySelector('img'));

			// Quadratisches Foto: Die Fläche liegt zwischen Fotohöhe und voller Höhe.
			await expect.poll(() => stage.style.getPropertyValue('--image-aspect-ratio')).toBe('1');
			const { width, height } = stage.getBoundingClientRect();
			expect(height).toBeLessThanOrEqual(heightBeforeLoad);
			expect(height).toBeGreaterThanOrEqual(Math.min(width, heightBeforeLoad) - 1);
		});

		it('rendert den footer nur, wenn er übergeben wird', async () => {
			const footer = createRawSnippet(() => ({ render: () => '<p>Fußbereich</p>' }));
			const withFooter = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				footer
			});
			expect(withFooter.container.textContent).toContain('Fußbereich');
			await withFooter.unmount();

			const withoutFooter = await render(PhotoLightbox, { photo: makePhoto(), onClose: vi.fn() });
			expect(withoutFooter.container.textContent).not.toContain('Fußbereich');
		});

		it('liefert über getVisibleRegion den sichtbaren Teil des Fotos und folgt dem Zoom', async () => {
			const view = $state<{ getVisibleRegion?: () => VisibleRegion | null }>({});
			const { container } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				get getVisibleRegion() {
					return view.getVisibleRegion;
				},
				set getVisibleRegion(value) {
					view.getVisibleRegion = value;
				}
			});
			const img = container.querySelector('img')!;
			await waitForImageLoad(img);

			await expect.poll(() => view.getVisibleRegion?.()?.coverage).toBeCloseTo(1);
			(container.querySelector('[aria-label="Vergrößern"]') as HTMLButtonElement).click();

			await expect.poll(() => view.getVisibleRegion?.()?.coverage).toBeLessThan(0.7);
		});

		it('liefert ohne geladenes Foto keinen sichtbaren Teil', async () => {
			const view = $state<{ getVisibleRegion?: () => VisibleRegion | null }>({});
			await render(PhotoLightbox, {
				photo: null,
				onClose: vi.fn(),
				get getVisibleRegion() {
					return view.getVisibleRegion;
				},
				set getVisibleRegion(value) {
					view.getVisibleRegion = value;
				}
			});

			expect(view.getVisibleRegion?.()).toBeNull();
		});
	});

	describe('Blättern', () => {
		const threePhotos = () => [makePhoto(), makePhoto(), makePhoto()];
		const arrow = (container: HTMLElement, label: string) =>
			container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

		it('zeigt ohne weitere Fotos weder Pfeile noch Positionsanzeige', async () => {
			const photo = makePhoto();
			const { container } = await render(PhotoLightbox, {
				photo,
				photos: [photo],
				onClose: vi.fn()
			});
			await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

			expect(arrow(container, 'Nächstes Foto')).toBeNull();
			expect(arrow(container, 'Vorheriges Foto')).toBeNull();
			expect(container.textContent).not.toContain(' / ');
		});

		it('zeigt Pfeile und Position und meldet das nächste und vorherige Foto', async () => {
			const photos = threePhotos();
			const onSelect = vi.fn();
			const { container } = await render(PhotoLightbox, {
				photo: photos[1],
				photos,
				onSelect,
				onClose: vi.fn()
			});
			await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);

			expect(container.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe('2 / 3');
			arrow(container, 'Nächstes Foto')?.click();
			expect(onSelect).toHaveBeenLastCalledWith(photos[2]);
			arrow(container, 'Vorheriges Foto')?.click();
			expect(onSelect).toHaveBeenLastCalledWith(photos[0]);
		});

		it('zoomt bei einem Doppelklick auf einen Blätter-Pfeil nicht', async () => {
			const photos = threePhotos();
			const { container } = await render(PhotoLightbox, {
				photo: photos[1],
				photos,
				onClose: vi.fn()
			});
			const img = container.querySelector('img');
			await waitForImageLoad(img);

			for (const label of ['Vorheriges Foto', 'Nächstes Foto']) {
				arrow(container, label)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
			}

			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(img?.style.transform).toContain('scale(1)');
		});

		it('deaktiviert den Pfeil am ersten und letzten Foto', async () => {
			const photos = threePhotos();
			const { container, rerender } = await render(PhotoLightbox, {
				photo: photos[0],
				photos,
				onClose: vi.fn()
			});
			await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
			expect(arrow(container, 'Vorheriges Foto')?.disabled).toBe(true);
			expect(arrow(container, 'Nächstes Foto')?.disabled).toBe(false);

			await rerender({ photo: photos[2], photos, onClose: vi.fn() });
			expect(arrow(container, 'Nächstes Foto')?.disabled).toBe(true);
			expect(arrow(container, 'Vorheriges Foto')?.disabled).toBe(false);
		});

		it('blättert per Pfeiltasten, aber nicht beim Cursor-Bewegen in einem Eingabefeld', async () => {
			const photos = threePhotos();
			const onSelect = vi.fn();
			const { container } = await render(PhotoLightbox, {
				photo: photos[1],
				photos,
				onSelect,
				onClose: vi.fn(),
				footer: createRawSnippet(() => ({ render: () => '<input aria-label="Feld" />' }))
			});
			await expect.poll(() => container.querySelector('dialog')?.open).toBe(true);
			const dialog = container.querySelector('dialog')!;

			dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			expect(onSelect).toHaveBeenLastCalledWith(photos[2]);
			dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
			expect(onSelect).toHaveBeenLastCalledWith(photos[0]);

			onSelect.mockClear();
			container
				.querySelector('input')
				?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			expect(onSelect).not.toHaveBeenCalled();
		});

		it('setzt den Zoom beim Fotowechsel zurück', async () => {
			const photos = threePhotos();
			const { container, rerender } = await render(PhotoLightbox, {
				photo: photos[0],
				photos,
				onClose: vi.fn()
			});
			await waitForImageLoad(container.querySelector('img'));
			container.querySelector<HTMLButtonElement>('button[aria-label="Vergrößern"]')?.click();
			await expect
				.poll(() => container.querySelector('img')?.style.transform)
				.toContain('scale(1.5)');

			await rerender({ photo: photos[1], photos, onClose: vi.fn() });

			await expect
				.poll(() => container.querySelector('img')?.style.transform)
				.toContain('scale(1)');
		});
		it('verschiebt ein gezoomtes Foto per Pfeiltasten, statt zu blättern', async () => {
			const photos = threePhotos();
			const onSelect = vi.fn();
			const { container } = await render(PhotoLightbox, {
				photo: photos[1],
				photos,
				onSelect,
				onClose: vi.fn()
			});
			await waitForImageLoad(container.querySelector('img'));
			const dialog = container.querySelector('dialog')!;
			const image = () => container.querySelector('img');
			for (let zoom = 0; zoom < 4; zoom += 1) {
				container.querySelector<HTMLButtonElement>('button[aria-label="Vergrößern"]')?.click();
			}
			await expect.poll(() => image()?.style.transform).toContain('scale(5)');

			dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));

			await expect.poll(() => image()?.style.transform).not.toContain('translate(0px, 0px)');
			expect(onSelect).not.toHaveBeenCalled();
		});
	});

	describe('Verpixeln', () => {
		const button = (container: HTMLElement, label: string) =>
			container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

		/** Zieht mit einem Zeiger von einem Punkt zum anderen, relativ zur Anzeigefläche. */
		const drag = (
			panArea: HTMLElement,
			from: { x: number; y: number },
			to: { x: number; y: number }
		) => {
			const rect = panArea.getBoundingClientRect();
			const pointer = (type: string, point: { x: number; y: number }) =>
				panArea.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						pointerId: 7,
						clientX: rect.left + point.x,
						clientY: rect.top + point.y
					})
				);
			pointer('pointerdown', from);
			pointer('pointermove', to);
			pointer('pointerup', to);
		};

		/** Rendert die Lightbox im Modus „Verpixeln“ mit geladenem Foto. */
		const renderInPixelateMode = async (properties: Record<string, unknown> = {}) => {
			const photo = makePhoto();
			const onPixelate = vi.fn().mockResolvedValue(undefined);
			const result = await render(PhotoLightbox, {
				photo,
				onClose: vi.fn(),
				onPixelate,
				...properties
			});
			const panArea = result.container.querySelector<HTMLDivElement>('[role="presentation"]')!;
			panArea.setPointerCapture = vi.fn();
			await waitForImageLoad(result.container.querySelector('img'));
			button(result.container, 'Verpixeln')!.click();
			await expect.poll(() => button(result.container, 'Verpixeln')?.ariaPressed).toBe('true');
			return { ...result, photo, onPixelate, panArea };
		};

		it('bietet den Modus nur an, wenn onPixelate übergeben wird', async () => {
			const { container } = await render(PhotoLightbox, { photo: makePhoto(), onClose: vi.fn() });

			expect(button(container, 'Verpixeln')).toBeNull();
			expect(button(container, 'Rückgängig')).toBeNull();
		});

		it('schaltet den Modus per Button um und zeigt dabei Hinweis und gesperrtes Rückgängig', async () => {
			const { container } = await renderInPixelateMode();

			expect(container.querySelector('[data-testid="pixelate-status"]')?.textContent).toContain(
				'Rechteck über Personen ziehen'
			);
			expect(button(container, 'Rückgängig')?.disabled).toBe(true);

			button(container, 'Verpixeln')!.click();

			await expect.poll(() => button(container, 'Verpixeln')?.ariaPressed).toBe('false');
			expect(button(container, 'Rückgängig')).toBeNull();
		});

		it('meldet ein gezogenes Rechteck als Bildbereich, statt zu verschieben', async () => {
			const { container, photo, onPixelate, panArea } = await renderInPixelateMode();
			const { width, height } = panArea.getBoundingClientRect();

			drag(panArea, { x: 0, y: 0 }, { x: width / 2, y: height });

			await expect.poll(() => onPixelate.mock.calls.length).toBe(1);
			const [reportedPhoto, rectangle] = onPixelate.mock.calls[0];
			expect(reportedPhoto).toBe(photo);
			// Das 2 × 2 große Foto ist eingepasst: Die linke Hälfte der Fläche trifft Spalte 0 bis 1.
			expect(rectangle.x).toBe(0);
			expect(rectangle.width).toBeCloseTo(1);
			expect(rectangle.height).toBeCloseTo(2);
			expect(container.querySelector('img')?.style.transform).toContain('translate(0px, 0px)');
		});

		it('zeigt die Auswahl beim Ziehen als Rechteck an', async () => {
			const { container, panArea } = await renderInPixelateMode();
			const rect = panArea.getBoundingClientRect();
			const pointer = (type: string, x: number, y: number) =>
				panArea.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						pointerId: 3,
						clientX: rect.left + x,
						clientY: rect.top + y
					})
				);

			pointer('pointerdown', 10, 20);
			pointer('pointermove', 60, 90);

			const selection = () =>
				container.querySelector<HTMLElement>('[data-testid="pixelate-selection"]');
			await expect.poll(() => selection()?.style.width).toBe('50px');
			expect(selection()?.style.height).toBe('70px');

			pointer('pointercancel', 60, 90);
			await expect.poll(() => selection()).toBeNull();
		});

		it('ignoriert ein versehentlich kurzes Ziehen', async () => {
			const { onPixelate, panArea } = await renderInPixelateMode();

			drag(panArea, { x: 50, y: 50 }, { x: 53, y: 52 });

			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(onPixelate).not.toHaveBeenCalled();
		});

		it('behält den Zoom, wenn das verpixelte Foto das alte ersetzt', async () => {
			const { container, onPixelate, panArea, rerender } = await renderInPixelateMode();
			button(container, 'Vergrößern')!.click();
			const img = () => container.querySelector('img');
			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');
			const { width, height } = panArea.getBoundingClientRect();

			drag(panArea, { x: width / 4, y: height / 4 }, { x: width / 2, y: height / 2 });
			await expect.poll(() => onPixelate.mock.calls.length).toBe(1);
			await rerender({ photo: makePhoto() });

			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');
		});

		it('beginnt nach dem Schließen während des Verpixelns wieder ungezoomt', async () => {
			const onPixelate = vi.fn(() => new Promise<void>(() => {}));
			const { container, panArea, rerender } = await renderInPixelateMode({ onPixelate });
			button(container, 'Vergrößern')!.click();
			const img = () => container.querySelector('img');
			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');
			const { width, height } = panArea.getBoundingClientRect();
			drag(panArea, { x: width / 4, y: height / 4 }, { x: width / 2, y: height / 2 });
			await expect.poll(() => onPixelate.mock.calls.length).toBe(1);

			await rerender({ photo: null });
			await rerender({ photo: makePhoto() });

			await expect.poll(() => img()?.style.transform).toContain('scale(1)');
		});

		it('behält den Fokus auf „Rückgängig“ und ignoriert Klicks, solange verpixelt wird', async () => {
			const onUndoPixelate = vi.fn(() => true);
			const { container, panArea } = await renderInPixelateMode({
				canUndoPixelate: true,
				onUndoPixelate,
				onPixelate: vi.fn(() => new Promise<void>(() => {}))
			});
			const undo = button(container, 'Rückgängig')!;
			undo.focus();
			const { width, height } = panArea.getBoundingClientRect();

			drag(panArea, { x: 0, y: 0 }, { x: width, y: height });
			await expect.poll(() => undo.getAttribute('aria-disabled')).toBe('true');
			undo.click();

			expect(undo.disabled).toBe(false);
			expect(document.activeElement).toBe(undo);
			expect(onUndoPixelate).not.toHaveBeenCalled();
		});

		it('blättert nicht, solange ein Bereich verpixelt wird', async () => {
			const photos = [makePhoto(), makePhoto()];
			const onSelect = vi.fn();
			const { container, panArea } = await renderInPixelateMode({
				photo: photos[0],
				photos,
				onSelect,
				onPixelate: vi.fn(() => new Promise<void>(() => {}))
			});
			const { width, height } = panArea.getBoundingClientRect();

			drag(panArea, { x: 0, y: 0 }, { x: width, y: height });
			await expect
				.poll(() => button(container, 'Nächstes Foto')?.getAttribute('aria-disabled'))
				.toBe('true');
			container
				.querySelector('dialog')!
				.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

			expect(onSelect).not.toHaveBeenCalled();
		});

		it('setzt den Zoom beim nächsten Foto zurück, wenn „Verpixelung entfernen“ nichts ersetzt hat', async () => {
			const { container, rerender } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn(),
				onRestoreOriginal: vi.fn(() => false),
				hasOriginal: true
			});
			await waitForImageLoad(container.querySelector('img'));
			button(container, 'Vergrößern')!.click();
			const img = () => container.querySelector('img');
			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');

			button(container, 'Verpixelung entfernen')!.click();
			await rerender({ photo: makePhoto() });

			await expect.poll(() => img()?.style.transform).toContain('scale(1)');
		});

		it('meldet einen Fehler beim Verpixeln in der Statuszeile', async () => {
			const error = vi.spyOn(console, 'error').mockImplementation(() => {});
			const { container, panArea } = await renderInPixelateMode({
				onPixelate: vi.fn().mockRejectedValue(new Error('kaputt'))
			});
			const { width, height } = panArea.getBoundingClientRect();

			drag(panArea, { x: 0, y: 0 }, { x: width, y: height });

			await expect
				.poll(() => container.querySelector('[data-testid="pixelate-status"]')?.textContent)
				.toContain('Verpixeln hat nicht funktioniert');
			error.mockRestore();
		});

		it('ruft bei vorhandenem Schritt onUndoPixelate über Rückgängig auf', async () => {
			const onUndoPixelate = vi.fn(() => true);
			const { container } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn(),
				onUndoPixelate,
				canUndoPixelate: true
			});

			const undo = button(container, 'Rückgängig')!;
			expect(undo.disabled).toBe(false);
			undo.click();

			expect(onUndoPixelate).toHaveBeenCalledOnce();
		});

		it('bietet „Verpixelung entfernen“ nur für ein Foto mit Original an und behält den Zoom', async () => {
			const onRestoreOriginal = vi.fn(() => true);
			const { container, rerender } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn(),
				onRestoreOriginal,
				hasOriginal: false
			});
			await waitForImageLoad(container.querySelector('img'));
			expect(button(container, 'Verpixelung entfernen')).toBeNull();

			await rerender({ hasOriginal: true });
			button(container, 'Vergrößern')!.click();
			const img = () => container.querySelector('img');
			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');

			const restore = button(container, 'Verpixelung entfernen')!;
			expect(restore.closest('[role="group"]')).not.toBeNull();
			restore.click();
			expect(onRestoreOriginal).toHaveBeenCalledOnce();

			await rerender({ photo: makePhoto(), hasOriginal: false });
			await expect.poll(() => img()?.style.transform).toContain('scale(1.5)');
			expect(button(container, 'Verpixelung entfernen')).toBeNull();
		});

		it('zeigt „Verpixelung entfernen“ ohne onRestoreOriginal nicht', async () => {
			const { container } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn(),
				hasOriginal: true
			});

			expect(button(container, 'Verpixelung entfernen')).toBeNull();
		});

		it('startet auf der Leiste weder Auswahl noch Verschiebung', async () => {
			const { container, onPixelate } = await renderInPixelateMode();
			const toolbar = container.querySelector<HTMLElement>('[role="group"]')!;
			const rect = toolbar.getBoundingClientRect();
			const pointer = (type: string, x: number) =>
				toolbar.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						pointerId: 9,
						clientX: rect.left + x,
						clientY: rect.top + 2
					})
				);

			pointer('pointerdown', 2);
			pointer('pointermove', rect.width - 2);
			pointer('pointerup', rect.width - 2);

			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(container.querySelector('[data-testid="pixelate-selection"]')).toBeNull();
			expect(onPixelate).not.toHaveBeenCalled();
		});

		it('zoomt bei einem Doppelklick auf Leiste oder Schließen-Button nicht', async () => {
			const { container } = await render(PhotoLightbox, {
				photo: makePhoto(),
				onClose: vi.fn(),
				onPixelate: vi.fn()
			});
			const img = container.querySelector('img');
			await waitForImageLoad(img);

			for (const target of [
				container.querySelector('[role="group"]')!,
				button(container, 'Vorschau schließen')!
			]) {
				target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
			}

			await new Promise((resolve) => setTimeout(resolve, 50));
			expect(img?.style.transform).toContain('scale(1)');
		});

		it('verlässt mit Escape zuerst den Modus, ohne zu schließen', async () => {
			const onClose = vi.fn();
			const { container } = await renderInPixelateMode({ onClose });
			const dialog = container.querySelector('dialog')!;

			dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

			await expect.poll(() => button(container, 'Verpixeln')?.ariaPressed).toBe('false');
			expect(dialog.open).toBe(true);
			expect(onClose).not.toHaveBeenCalled();
		});

		it('verlässt den Modus beim Schließen', async () => {
			const { container, rerender } = await renderInPixelateMode();

			await rerender({ photo: null });
			await rerender({ photo: makePhoto() });

			await expect.poll(() => button(container, 'Verpixeln')?.ariaPressed).toBe('false');
		});
	});
});

<script lang="ts">
	/**
	 * Vorschau eines Fotos mit Zoom und Pan per Doppeltipp, Pinch, Mausrad und Tastatur. Der Dialog
	 * ist offen, solange `photo` gesetzt ist. Oben und unten sitzen feste graue Leisten (Schließen,
	 * Zoom); der `footer` erscheint in der unteren Leiste. Über `getVisibleRegion` erfährt der
	 * Aufrufer, welchen Teil des Fotos die aktuelle Zoom- und Pan-Ansicht zeigt.
	 */
	import { browser } from '$app/env';
	import { visibleImageRegion, type VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
	import { Minus, Plus, X } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	export interface LightboxPhoto {
		blob: Blob;
		alt?: string;
	}

	interface Props {
		/** `null` schließt die Lightbox. */
		photo: LightboxPhoto | null;
		onClose: () => void;
		/** Inhalt der unteren Leiste über den Zoom-Buttons, z. B. ein Eingabefeld. */
		footer?: Snippet<[LightboxPhoto]>;
		/** Wird von der Vorschau gesetzt: liefert den sichtbaren Teil des Fotos, solange es geladen ist. */
		getVisibleRegion?: () => VisibleRegion | null;
	}

	let { photo, onClose, footer, getVisibleRegion = $bindable() }: Props = $props();

	let dialog: HTMLDialogElement | undefined;
	let container: HTMLDivElement | undefined = $state();
	let imgEl: HTMLImageElement | undefined = $state();
	let objectUrl: string | null = $state(null);

	let scale = $state(1);
	let translateX = $state(0);
	let translateY = $state(0);
	let snapping = $state(false);

	const MIN_SCALE = 1;
	const MAX_SCALE = 5;
	const DOUBLE_TAP_SCALE = 3;
	const SNAP_DURATION_MS =
		browser && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;

	let baseSize = { width: 0, height: 0 };
	let snapTimeout: ReturnType<typeof setTimeout> | undefined;

	/** Setzt Zoom und Verschiebung auf die Ausgangsansicht zurück. */
	const resetTransform = () => {
		scale = 1;
		translateX = 0;
		translateY = 0;
	};

	/** Begrenzt einen Zoomfaktor auf den erlaubten Bereich. */
	const clampScale = (value: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));

	/** Hält die Verschiebung so, dass der Bildrand nie in den Container hineinwandert. */
	const clampTranslate = () => {
		if (!container || baseSize.width === 0) return;
		const rect = container.getBoundingClientRect();
		const maxX = Math.max(0, (baseSize.width * scale - rect.width) / 2);
		const maxY = Math.max(0, (baseSize.height * scale - rect.height) / 2);
		translateX = Math.min(maxX, Math.max(-maxX, translateX));
		translateY = Math.min(maxY, Math.max(-maxY, translateY));
	};

	/**
	 * Zoomt so, dass der Bildpunkt unter (clientX, clientY) an derselben Bildschirmposition
	 * bleibt (Standardformel für ankertreues Zoomen), statt um die Bildmitte zu skalieren.
	 */
	const zoomAt = (newScale: number, clientX: number, clientY: number) => {
		if (!container) {
			scale = newScale;
			return;
		}
		const rect = container.getBoundingClientRect();
		const anchorX = clientX - (rect.left + rect.width / 2);
		const anchorY = clientY - (rect.top + rect.height / 2);
		const ratio = newScale / scale;
		translateX = anchorX - ratio * (anchorX - translateX);
		translateY = anchorY - ratio * (anchorY - translateY);
		scale = newScale;
		clampTranslate();
	};

	/** Springt animiert auf eine Zoomstufe; `snapping` schaltet dafür die CSS-Transition an. */
	const snapTo = (newScale: number, clientX: number, clientY: number) => {
		snapping = true;
		if (newScale === MIN_SCALE) {
			resetTransform();
		} else {
			zoomAt(newScale, clientX, clientY);
		}
		clearTimeout(snapTimeout);
		snapTimeout = setTimeout(() => (snapping = false), SNAP_DURATION_MS);
	};

	/** Misst, wie groß das Bild bei Zoomstufe 1 im Container dargestellt wird (object-contain). */
	const updateBaseSize = () => {
		if (!imgEl || !container || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
		const rect = container.getBoundingClientRect();
		const naturalRatio = imgEl.naturalWidth / imgEl.naturalHeight;
		const containerRatio = rect.width / rect.height;
		baseSize =
			naturalRatio > containerRatio
				? { width: rect.width, height: rect.width / naturalRatio }
				: { width: rect.height * naturalRatio, height: rect.height };
	};

	// Object-URL lebt genau so lange wie das angezeigte Foto — die Cleanup-Funktion des Effekts
	// gibt ihn bei jedem Wechsel und beim Schließen wieder frei.
	$effect(() => {
		if (!photo) {
			objectUrl = null;
			return;
		}
		const url = URL.createObjectURL(photo.blob);
		objectUrl = url;
		return () => URL.revokeObjectURL(url);
	});

	$effect(() => {
		if (!dialog) return;
		if (photo) {
			resetTransform();
			baseSize = { width: 0, height: 0 };
			if (!dialog.open) dialog.showModal();
		} else if (dialog.open) {
			dialog.close();
		}
	});

	getVisibleRegion = () => {
		if (!container || !imgEl?.naturalWidth) return null;
		const { width, height } = container.getBoundingClientRect();
		return visibleImageRegion({
			container: { width, height },
			image: { width: imgEl.naturalWidth, height: imgEl.naturalHeight },
			scale,
			translateX,
			translateY
		});
	};

	/** Mausrad- und Trackpad-Zoom auf die Zeigerposition. */
	const handleWheel = (event: WheelEvent) => {
		event.preventDefault();
		// Trackpad-Pinch liefert wheel-Events mit ctrlKey und braucht mehr Empfindlichkeit als ein
		// klassisches Mausrad, damit sich beides gleich "kräftig" anfühlt.
		const intensity = event.ctrlKey ? 0.02 : 0.01;
		const factor = Math.exp(-event.deltaY * intensity);
		zoomAt(clampScale(scale * factor), event.clientX, event.clientY);
	};

	/** Doppelklick/-tipp schaltet zwischen Ausgangsansicht und fester Zoomstufe um. */
	const handleDoubleClick = (event: MouseEvent) => {
		if (scale > MIN_SCALE) {
			snapTo(MIN_SCALE, event.clientX, event.clientY);
		} else {
			snapTo(DOUBLE_TAP_SCALE, event.clientX, event.clientY);
		}
	};

	interface ActivePointer {
		x: number;
		y: number;
	}

	// Nur interner Pointer-Tracking-State, nicht Teil des reaktiven Renderings — SvelteMap unnötig.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const activePointers = new Map<number, ActivePointer>();
	let panPointerId: number | null = null;
	let panStart = { x: 0, y: 0, translateX: 0, translateY: 0 };
	let lastPinchMid: { x: number; y: number } | null = null;
	let lastPinchDistance = 0;

	/** Mittelpunkt zwischen den beiden aktiven Pinch-Fingern. */
	const pinchMidpoint = () => {
		const [a, b] = [...activePointers.values()];
		return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	};

	/** Abstand zwischen den beiden aktiven Pinch-Fingern. */
	const pinchDistance = () => {
		const [a, b] = [...activePointers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y);
	};

	/** Startet je nach Fingerzahl eine Pinch- oder (nur im gezoomten Zustand) eine Pan-Geste. */
	const handlePointerDown = (event: PointerEvent) => {
		snapping = false;
		activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);

		if (activePointers.size === 2) {
			panPointerId = null;
			lastPinchMid = pinchMidpoint();
			lastPinchDistance = pinchDistance();
		} else if (activePointers.size === 1 && scale > MIN_SCALE) {
			panPointerId = event.pointerId;
			panStart = { x: event.clientX, y: event.clientY, translateX, translateY };
		}
	};

	/** Führt die laufende Pinch- bzw. Pan-Geste fort. */
	const handlePointerMove = (event: PointerEvent) => {
		if (!activePointers.has(event.pointerId)) return;
		activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

		if (activePointers.size === 2) {
			const mid = pinchMidpoint();
			const distance = pinchDistance();

			// Pinch = Pan (Mittelpunkt-Versatz) + Zoom (Distanzänderung), beides inkrementell
			// gegenüber dem letzten Frame statt gegenüber dem Gestenstart — so bleibt die Geste
			// exakt unter den Fingern statt bei starkem Zoom "wegzulaufen".
			if (lastPinchMid) {
				translateX += mid.x - lastPinchMid.x;
				translateY += mid.y - lastPinchMid.y;
			}
			if (lastPinchDistance > 0) {
				zoomAt(clampScale(scale * (distance / lastPinchDistance)), mid.x, mid.y);
			}
			clampTranslate();

			lastPinchMid = mid;
			lastPinchDistance = distance;
		} else if (panPointerId === event.pointerId) {
			translateX = panStart.translateX + (event.clientX - panStart.x);
			translateY = panStart.translateY + (event.clientY - panStart.y);
			clampTranslate();
		}
	};

	/** Beendet einen Finger/Zeiger und verwirft den zugehörigen Gesten-Zustand. */
	const endPointer = (event: PointerEvent) => {
		activePointers.delete(event.pointerId);
		if (panPointerId === event.pointerId) panPointerId = null;
		if (activePointers.size < 2) {
			lastPinchMid = null;
			lastPinchDistance = 0;
		}
	};

	/** Schließt die Lightbox bei einem Klick neben das Bild. */
	const handleBackdropClick = (event: MouseEvent) => {
		// Klicks auf den Inhalt haben ein Kindelement als target — nur der Backdrop trifft
		// das <dialog> selbst.
		if (event.target === dialog) onClose();
	};

	const ZOOM_STEP = 1.5;

	/**
	 * Tastatur-Alternative zum Pinch-/Wheel-Zoom: zoomt auf die Bildmitte, da hier kein Maus-
	 * oder Touch-Event mit Koordinaten vorliegt.
	 */
	const zoomByStep = (factor: number) => {
		if (!container) return;
		const rect = container.getBoundingClientRect();
		zoomAt(clampScale(scale * factor), rect.left + rect.width / 2, rect.top + rect.height / 2);
	};
</script>

<svelte:window onresize={updateBaseSize} />

<dialog
	bind:this={dialog}
	onclose={onClose}
	onclick={handleBackdropClick}
	aria-label="Foto-Vorschau"
	class="lightbox m-auto max-h-none max-w-none overflow-hidden rounded-card bg-surface p-0 shadow-card backdrop:bg-ink/70"
>
	{#if photo && objectUrl}
		<!-- dvh statt vh: die Höhe folgt der sichtbaren Fläche, auch wenn die Browserleiste einfährt. -->
		<div class="flex h-[92dvh] w-[94vw] flex-col sm:h-[85dvh] sm:w-[90vw] sm:max-w-3xl">
			<div class="flex shrink-0 items-center justify-between bg-surface-sunken px-3 py-2">
				<div class="flex gap-2">
					<button
						type="button"
						onclick={() => zoomByStep(1 / ZOOM_STEP)}
						disabled={scale <= MIN_SCALE}
						aria-label="Verkleinern"
						class="flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-card disabled:opacity-50"
					>
						<Minus class="size-5" aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={() => zoomByStep(ZOOM_STEP)}
						disabled={scale >= MAX_SCALE}
						aria-label="Vergrößern"
						class="flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-card disabled:opacity-50"
					>
						<Plus class="size-5" aria-hidden="true" />
					</button>
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Vorschau schließen"
					class="flex size-11 items-center justify-center rounded-full bg-surface text-ink shadow-card"
				>
					<X class="size-5" aria-hidden="true" />
				</button>
			</div>
			<div
				bind:this={container}
				class="relative min-h-0 flex-1 touch-none overflow-hidden bg-surface-sunken"
				role="presentation"
				onwheel={handleWheel}
				ondblclick={handleDoubleClick}
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={endPointer}
				onpointercancel={endPointer}
				onpointerleave={endPointer}
			>
				<img
					bind:this={imgEl}
					src={objectUrl}
					alt={photo.alt ?? 'Beweisfoto'}
					class="size-full object-contain will-change-transform"
					style="transform: translate({translateX}px, {translateY}px) scale({scale}); transition: {snapping
						? `transform ${SNAP_DURATION_MS}ms ease-out`
						: 'none'};"
					draggable="false"
					onload={updateBaseSize}
				/>
			</div>
			{#if footer}
				<div class="shrink-0 bg-surface-sunken px-3 pt-2 pb-sheet-bottom">
					{@render footer(photo)}
				</div>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	/* Auf dem Weg hinaus kürzer als hinein: Das Schließen soll sich nicht zäh anfühlen. Die
	   Eigenschaften selbst stehen in layout.css (dialog); hier nur die Dauer. */
	.lightbox {
		transition-duration: 150ms;
	}

	.lightbox[open] {
		transition-duration: 250ms;
	}

	@media (prefers-reduced-motion: reduce) {
		.lightbox,
		.lightbox[open] {
			transition: none;
		}
	}
</style>

<script lang="ts">
	/**
	 * Vorschau eines Fotos mit Zoom und Pan per Doppeltipp, Pinch, Mausrad und Tastatur. Der Dialog
	 * ist offen, solange `photo` gesetzt ist, und schmiegt sich an das Seitenverhältnis des Fotos.
	 * Schließen und Position liegen oben auf dem Foto, Zoom und Verpixeln als schwebende Leiste
	 * unten in der Mitte; der `footer` folgt unter dem Foto. Über `getVisibleRegion` erfährt der
	 * Aufrufer, welchen Teil des Fotos die aktuelle Zoom- und Pan-Ansicht zeigt. Gibt es in `photos`
	 * mehr als ein Foto, blättern Pfeil-Buttons und die Pfeiltasten durch; das gezeigte Foto bestimmt
	 * weiterhin der Aufrufer über `photo`. Mit `onPixelate` gibt es den Modus „Verpixeln“: Ein mit
	 * Finger oder Maus gezogenes Rechteck wird statt einer Verschiebung an den Aufrufer gemeldet.
	 * Mit `onRestoreOriginal` lässt sich die Verpixelung eines Fotos mit Original ganz entfernen.
	 */
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';
	import type { PixelRectangle } from '#lib/image/rasterImages.ts';
	import {
		anchoredTranslation,
		clampScale,
		clampTranslation,
		keyboardPanTranslation,
		type PanKey,
		DOUBLE_TAP_SCALE,
		MAX_SCALE,
		MIN_SCALE,
		pinchScaleRatio,
		pointDistance,
		pointMidpoint,
		rectangleBetween,
		wheelZoomFactor
	} from '#lib/image/lightboxZoom.ts';
	import {
		selectionToImageRectangle,
		type ContainerPoint
	} from '#lib/image/selectionToImageRectangle.ts';
	import {
		visibleImageRegion,
		type ViewState,
		type VisibleRegion
	} from '#lib/ocr/visibleImageRegion.ts';
	import {
		ChevronLeft,
		ChevronRight,
		Eraser,
		Grid3x3,
		Minus,
		Plus,
		Undo2,
		X
	} from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	export interface LightboxPhoto {
		blob: Blob;
		alt?: string;
	}

	interface Props {
		/** `null` schließt die Lightbox. */
		photo: LightboxPhoto | null;
		onClose: () => void;
		/** Alle Fotos, durch die geblättert werden kann; `photo` muss darin enthalten sein. */
		photos?: LightboxPhoto[];
		/** Wird beim Blättern mit dem neuen Foto aufgerufen; der Aufrufer setzt es als `photo`. */
		onSelect?: (photo: LightboxPhoto) => void;
		/** Inhalt der Leiste unter dem Foto, z. B. ein Eingabefeld. */
		footer?: Snippet<[LightboxPhoto]>;
		/** Wird von der Vorschau gesetzt: liefert den sichtbaren Teil des Fotos, solange es geladen ist. */
		getVisibleRegion?: () => VisibleRegion | null;
		/**
		 * Verpixelt den Bereich des Fotos (in Bildpunkten); ohne Angabe fehlt der Modus „Verpixeln“.
		 * Der Aufrufer ersetzt daraufhin `photo`, Zoom und Verschiebung bleiben dabei erhalten.
		 */
		onPixelate?: (photo: LightboxPhoto, rectangle: PixelRectangle) => Promise<void>;
		/**
		 * Macht den letzten Verpixelungsschritt des gezeigten Fotos rückgängig; der Aufrufer ersetzt
		 * daraufhin `photo` und meldet mit `true`, dass er es ersetzt hat.
		 */
		onUndoPixelate?: () => boolean;
		/** Ob es einen Verpixelungsschritt gibt, den „Rückgängig“ zurücknehmen kann. */
		canUndoPixelate?: boolean;
		/**
		 * Ersetzt `photo` durch sein unverpixeltes Original und meldet mit `true`, dass es ersetzt
		 * wurde; ohne Angabe fehlt der Button.
		 */
		onRestoreOriginal?: () => boolean;
		/** Ob es zum gezeigten Foto ein Original gibt, das „Verpixelung entfernen“ zurückholt. */
		hasOriginal?: boolean;
	}

	let {
		photo,
		onClose,
		photos = [],
		onSelect,
		footer,
		getVisibleRegion = $bindable(),
		onPixelate,
		onUndoPixelate,
		canUndoPixelate = false,
		onRestoreOriginal,
		hasOriginal = false
	}: Props = $props();

	/** Gemeinsames Aussehen der Bedienelemente, die direkt auf dem Foto liegen. */
	const scrimControl =
		'bg-photo-scrim text-on-photo ring-1 ring-on-photo/40 backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-photo';
	/** Buttons in der schwebenden Leiste; die Leiste selbst trägt den abgedunkelten Grund. */
	const toolbarButton =
		'hover:bg-on-photo/15 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-on-photo disabled:opacity-40 disabled:hover:bg-transparent aria-disabled:opacity-40 aria-disabled:hover:bg-transparent';

	let dialog: HTMLDialogElement | undefined;
	let container: HTMLDivElement | undefined = $state();
	let imgEl: HTMLImageElement | undefined = $state();
	let objectUrl: string | null = $state(null);
	/** Breite durch Höhe des geladenen Fotos; bestimmt die Höhe der Bildfläche. */
	let imageAspectRatio: number | null = $state(null);

	let scale = $state(1);
	let translateX = $state(0);
	let translateY = $state(0);
	let snapping = $state(false);

	const SNAP_DURATION_MS = 200;

	let baseSize = { width: 0, height: 0 };

	let isPixelateMode = $state(false);
	let isPixelating = $state(false);
	let pixelateFailed = $state(false);
	let selection = $state<{ start: ContainerPoint; end: ContainerPoint } | null>(null);
	let selectionPointerId: number | null = null;
	// Ein verpixeltes oder zurückgenommenes Foto ersetzt `photo`; die Ansicht soll dann nicht
	// auf ungezoomt zurückspringen, sonst müsste man für jede Person neu heranzoomen.
	let keepViewOnNextPhoto = false;

	const pixelateStatus = $derived.by(() => {
		if (isPixelating) return 'Wird verpixelt …';
		if (pixelateFailed) return 'Verpixeln hat nicht funktioniert. Bitte neu ziehen.';
		if (isPixelateMode) return 'Rechteck über Personen ziehen';
		return '';
	});
	let snapTimeout: ReturnType<typeof setTimeout> | undefined;

	const photoIndex = $derived(photo ? photos.findIndex((entry) => entry.blob === photo.blob) : -1);
	const canNavigate = $derived(photos.length > 1 && photoIndex >= 0);

	/**
	 * Wechselt zum Foto davor (`-1`) bzw. danach (`1`); an den Enden passiert nichts. Beim
	 * Verpixeln bleibt das Foto stehen, damit das Ergebnis nicht auf einem anderen Foto landet.
	 */
	const navigate = (step: -1 | 1) => {
		if (isPixelating) return;
		const target = photos[photoIndex + step];
		if (canNavigate && target) onSelect?.(target);
	};

	const PAN_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
	const isPanKey = (key: string): key is PanKey => PAN_KEYS.includes(key);

	/**
	 * Escape verlässt zuerst den Modus „Verpixeln“ statt die Lightbox zu schließen. Pfeiltasten
	 * verschieben das gezoomte Foto, sonst blättern sie; in einem Eingabefeld bewegen sie nur den
	 * Cursor.
	 */
	const handleKeydown = (event: KeyboardEvent) => {
		if (event.key === 'Escape' && isPixelateMode) {
			event.preventDefault();
			leavePixelateMode();
			return;
		}
		if (!isPanKey(event.key)) return;
		if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
		if (scale > MIN_SCALE) {
			event.preventDefault();
			panByKey(event.key);
			return;
		}
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		navigate(event.key === 'ArrowLeft' ? -1 : 1);
	};

	/** Verschiebt das gezoomte Foto um einen Tastaturschritt. */
	const panByKey = (key: PanKey) => {
		if (!container || baseSize.width === 0) return;
		const rect = container.getBoundingClientRect();
		const panned = keyboardPanTranslation(
			{ x: translateX, y: translateY },
			key,
			baseSize,
			rect,
			scale
		);
		translateX = panned.x;
		translateY = panned.y;
	};

	/** Setzt Zoom und Verschiebung auf die Ausgangsansicht zurück. */
	const resetTransform = () => {
		scale = 1;
		translateX = 0;
		translateY = 0;
	};

	/** Hält die Verschiebung so, dass der Bildrand nie in den Container hineinwandert. */
	const clampTranslate = () => {
		if (!container || baseSize.width === 0) return;
		const rect = container.getBoundingClientRect();
		const clamped = clampTranslation({ x: translateX, y: translateY }, baseSize, rect, scale);
		translateX = clamped.x;
		translateY = clamped.y;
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
		const anchor = {
			x: clientX - (rect.left + rect.width / 2),
			y: clientY - (rect.top + rect.height / 2)
		};
		const anchored = anchoredTranslation({ x: translateX, y: translateY }, anchor, scale, newScale);
		translateX = anchored.x;
		translateY = anchored.y;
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
		snapTimeout = setTimeout(() => (snapping = false), transitionDuration(SNAP_DURATION_MS));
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

	/** Merkt sich das Seitenverhältnis des geladenen Fotos und misst die Einpassung neu. */
	const handleImageLoad = () => {
		if (imgEl?.naturalWidth && imgEl.naturalHeight) {
			imageAspectRatio = imgEl.naturalWidth / imgEl.naturalHeight;
		}
		updateBaseSize();
	};

	// Die Bildfläche ändert ihre Größe nicht nur mit dem Fenster, sondern auch, sobald das
	// Seitenverhältnis eines neuen Fotos bekannt ist; die Einpassung muss dann neu gemessen werden.
	$effect(() => {
		if (!container) return;
		const observer = new ResizeObserver(() => {
			updateBaseSize();
			clampTranslate();
		});
		observer.observe(container);
		return () => observer.disconnect();
	});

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
			// Bei jedem Fotowechsel beginnt die Ansicht wieder ungezoomt, außer das Foto ist nur
			// verpixelt worden (gleiche Abmessungen).
			if (keepViewOnNextPhoto) {
				keepViewOnNextPhoto = false;
			} else {
				resetTransform();
				baseSize = { width: 0, height: 0 };
			}
			if (!dialog.open) dialog.showModal();
		} else {
			// Ein Verpixeln, das beim Schließen noch lief, darf die Ansicht nicht ins nächste
			// Öffnen tragen.
			keepViewOnNextPhoto = false;
			leavePixelateMode();
			if (dialog.open) dialog.close();
		}
	});

	/** Größen, Zoom und Verschiebung der aktuellen Ansicht; `null`, solange das Foto lädt. */
	const currentViewState = (): ViewState | null => {
		if (!container || !imgEl?.naturalWidth) return null;
		const { width, height } = container.getBoundingClientRect();
		return {
			container: { width, height },
			image: { width: imgEl.naturalWidth, height: imgEl.naturalHeight },
			scale,
			translateX,
			translateY
		};
	};

	getVisibleRegion = () => {
		const view = currentViewState();
		return view ? visibleImageRegion(view) : null;
	};

	/** Beendet den Modus „Verpixeln“ samt einer angefangenen Auswahl. */
	const leavePixelateMode = () => {
		isPixelateMode = false;
		pixelateFailed = false;
		selection = null;
		selectionPointerId = null;
	};

	/** Schaltet den Modus „Verpixeln“ ein bzw. aus. */
	const togglePixelateMode = () => {
		if (isPixelateMode) {
			leavePixelateMode();
		} else {
			isPixelateMode = true;
		}
	};

	/** Position eines Zeigers relativ zur Anzeigefläche. */
	const toContainerPoint = (event: PointerEvent): ContainerPoint => {
		const rect = container?.getBoundingClientRect();
		return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
	};

	/** Meldet die fertig gezogene Auswahl als Bildbereich an den Aufrufer. */
	const finishSelection = async () => {
		const finished = selection;
		const view = currentViewState();
		selection = null;
		if (!finished || !view || !photo || !onPixelate) return;
		const rectangle = selectionToImageRectangle(view, finished.start, finished.end);
		if (!rectangle) return;

		isPixelating = true;
		pixelateFailed = false;
		keepViewOnNextPhoto = true;
		try {
			await onPixelate(photo, rectangle);
		} catch (error) {
			console.error('Verpixeln fehlgeschlagen', error);
			keepViewOnNextPhoto = false;
			pixelateFailed = true;
		} finally {
			isPixelating = false;
		}
	};

	/** Nimmt den letzten Verpixelungsschritt zurück, ohne die Ansicht zurückzusetzen. */
	const undoPixelate = () => {
		if (isPixelating) return;
		pixelateFailed = false;
		keepViewOnNextPhoto = onUndoPixelate?.() ?? false;
	};

	/** Ersetzt das Foto durch sein Original, ohne die Ansicht zurückzusetzen. */
	const restoreOriginal = () => {
		if (isPixelating) return;
		pixelateFailed = false;
		keepViewOnNextPhoto = onRestoreOriginal?.() ?? false;
	};

	/** Das gezogene Rechteck in Bildschirmpixeln der Anzeigefläche. */
	const selectionBox = $derived(selection && rectangleBetween(selection.start, selection.end));

	/** Mausrad- und Trackpad-Zoom auf die Zeigerposition. */
	const handleWheel = (event: WheelEvent) => {
		event.preventDefault();
		// Trackpad-Pinch liefert wheel-Events mit ctrlKey und braucht mehr Empfindlichkeit als ein
		// klassisches Mausrad, damit sich beides gleich "kräftig" anfühlt.
		const factor = wheelZoomFactor(event.deltaY, event.ctrlKey);
		zoomAt(clampScale(scale * factor), event.clientX, event.clientY);
	};

	/** Doppelklick/-tipp schaltet zwischen Ausgangsansicht und fester Zoomstufe um. */
	const handleDoubleClick = (event: MouseEvent) => {
		// Beim Verpixeln wären zwei kurze Auswahlversuche sonst ein ungewollter Zoom.
		if (isPixelateMode) return;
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
		return pointMidpoint(a, b);
	};

	/** Abstand zwischen den beiden aktiven Pinch-Fingern. */
	const pinchDistance = () => {
		const [a, b] = [...activePointers.values()];
		return pointDistance(a, b);
	};

	/**
	 * Startet je nach Fingerzahl eine Pinch-Geste, im Modus „Verpixeln“ eine Auswahl oder (nur im
	 * gezoomten Zustand) eine Pan-Geste.
	 */
	const handlePointerDown = (event: PointerEvent) => {
		snapping = false;
		activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);

		if (activePointers.size === 2) {
			// Ein zweiter Finger heißt Zoomen, nicht Auswählen.
			selection = null;
			selectionPointerId = null;
			panPointerId = null;
			lastPinchMid = pinchMidpoint();
			lastPinchDistance = pinchDistance();
		} else if (activePointers.size === 1 && isPixelateMode) {
			if (isPixelating) return;
			const point = toContainerPoint(event);
			selectionPointerId = event.pointerId;
			selection = { start: point, end: point };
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
				zoomAt(clampScale(scale * pinchScaleRatio(distance, lastPinchDistance)), mid.x, mid.y);
			}
			clampTranslate();

			lastPinchMid = mid;
			lastPinchDistance = distance;
		} else if (selectionPointerId === event.pointerId && selection) {
			selection = { start: selection.start, end: toContainerPoint(event) };
		} else if (panPointerId === event.pointerId) {
			translateX = panStart.translateX + (event.clientX - panStart.x);
			translateY = panStart.translateY + (event.clientY - panStart.y);
			clampTranslate();
		}
	};

	/**
	 * Beendet einen Finger/Zeiger und verwirft den zugehörigen Gesten-Zustand. Nur ein Loslassen
	 * schließt eine Auswahl ab, ein Abbruch verwirft sie.
	 */
	const endPointer = (event: PointerEvent) => {
		activePointers.delete(event.pointerId);
		if (selectionPointerId === event.pointerId) {
			selectionPointerId = null;
			if (event.type === 'pointerup') {
				void finishSelection();
			} else {
				selection = null;
			}
		}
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

<dialog
	bind:this={dialog}
	onclose={onClose}
	onclick={handleBackdropClick}
	onkeydown={handleKeydown}
	aria-label="Foto-Vorschau"
	class="lightbox m-auto max-h-none max-w-none overflow-hidden rounded-group bg-surface p-0 shadow-overlay backdrop:bg-viewer-scrim"
>
	{#if photo && objectUrl}
		<!-- dvh statt vh: Die Höhe folgt der sichtbaren Fläche, auch wenn die Browserleiste einfährt.
		     Ist die Box höher als erlaubt, schrumpft die Bildfläche (min-h-0), nicht der footer. -->
		<div class="lightbox-box flex max-h-[92dvh] flex-col sm:max-h-[85dvh]">
			<div
				bind:this={container}
				class="lightbox-stage relative min-h-0 shrink touch-none overflow-hidden bg-viewer-stage {isPixelateMode
					? 'cursor-crosshair'
					: ''}"
				style={imageAspectRatio ? `--image-aspect-ratio: ${imageAspectRatio};` : undefined}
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
						? `transform ${transitionDuration(SNAP_DURATION_MS)}ms ease-out`
						: 'none'};"
					draggable="false"
					onload={handleImageLoad}
				/>
				{#if selectionBox}
					<div
						class="pointer-events-none absolute border-2 border-dashed border-on-photo bg-on-photo/20 outline-1 outline-photo-scrim"
						style="left: {selectionBox.left}px; top: {selectionBox.top}px; width: {selectionBox.width}px; height: {selectionBox.height}px;"
						data-testid="pixelate-selection"
					></div>
				{/if}
				{#if canNavigate}
					<span
						class="pointer-events-none absolute top-viewer-top left-2 flex h-11 items-center rounded-full bg-photo-scrim px-3 text-base font-medium text-on-photo backdrop-blur-sm"
						aria-live="polite"
					>
						{photoIndex + 1} / {photos.length}
					</span>
					{#each [-1, 1] as const as step (step)}
						{@const disabled = photoIndex + step < 0 || photoIndex + step >= photos.length}
						<button
							type="button"
							onclick={() => navigate(step)}
							{disabled}
							aria-disabled={isPixelating || undefined}
							aria-label={step === -1 ? 'Vorheriges Foto' : 'Nächstes Foto'}
							onpointerdown={(event) => event.stopPropagation()}
							ondblclick={(event) => event.stopPropagation()}
							class="absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full {scrimControl} disabled:opacity-40 aria-disabled:opacity-40 {step ===
							-1
								? 'left-2'
								: 'right-2'}"
						>
							{#if step === -1}
								<ChevronLeft class="size-6" strokeWidth={2.5} aria-hidden="true" />
							{:else}
								<ChevronRight class="size-6" strokeWidth={2.5} aria-hidden="true" />
							{/if}
						</button>
					{/each}
				{/if}
				<button
					type="button"
					onclick={onClose}
					aria-label="Vorschau schließen"
					onpointerdown={(event) => event.stopPropagation()}
					ondblclick={(event) => event.stopPropagation()}
					class="absolute top-viewer-top right-viewer-right flex size-11 items-center justify-center rounded-full {scrimControl}"
				>
					<X class="size-6" strokeWidth={2.5} aria-hidden="true" />
				</button>
				<!-- Hinweis und Werkzeuge stapeln sich unten in der Mitte, in Daumenreichweite und
				     ohne sich zu überdecken. -->
				<div
					class="pointer-events-none absolute inset-x-2 bottom-2 flex flex-col items-center gap-2"
				>
					<!-- aria-live statt role="status": Die Statuszeile der Texterkennung im footer ist die
					     Statusmeldung der Lightbox, diese Zeile nur ein Hinweis zum Modus. -->
					<p
						aria-live="polite"
						data-testid="pixelate-status"
						class="max-w-full text-center text-base text-on-photo {pixelateStatus
							? 'rounded-control bg-photo-scrim px-3 py-1.5 backdrop-blur-sm'
							: 'sr-only'}"
					>
						{pixelateStatus}
					</p>
					<!-- Gesten auf der Leiste sollen weder verschieben noch auswählen noch zoomen. -->
					<div
						role="group"
						aria-label="Ansicht und Verpixeln"
						class="pointer-events-auto flex gap-1 rounded-full bg-photo-scrim p-1 ring-1 ring-on-photo/40 backdrop-blur-sm"
						onpointerdown={(event) => event.stopPropagation()}
						ondblclick={(event) => event.stopPropagation()}
					>
						<button
							type="button"
							onclick={() => zoomByStep(1 / ZOOM_STEP)}
							disabled={scale <= MIN_SCALE}
							aria-label="Verkleinern"
							class="flex size-11 items-center justify-center rounded-full text-on-photo {toolbarButton}"
						>
							<Minus class="size-5" aria-hidden="true" />
						</button>
						<button
							type="button"
							onclick={() => zoomByStep(ZOOM_STEP)}
							disabled={scale >= MAX_SCALE}
							aria-label="Vergrößern"
							class="flex size-11 items-center justify-center rounded-full text-on-photo {toolbarButton}"
						>
							<Plus class="size-5" aria-hidden="true" />
						</button>
						{#if onPixelate}
							<button
								type="button"
								onclick={togglePixelateMode}
								aria-pressed={isPixelateMode}
								aria-label="Verpixeln"
								title="Personen verpixeln"
								class="flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 {toolbarButton} {isPixelateMode
									? 'bg-on-photo text-viewer-stage hover:bg-on-photo'
									: 'text-on-photo'}"
							>
								<Grid3x3 class="size-5" aria-hidden="true" />
								<span class="hidden text-base font-medium sm:inline" aria-hidden="true">
									Verpixeln
								</span>
							</button>
							{#if isPixelateMode || canUndoPixelate}
								<button
									type="button"
									onclick={undoPixelate}
									disabled={!canUndoPixelate}
									aria-disabled={isPixelating || undefined}
									aria-label="Rückgängig"
									title="Letzten Schritt rückgängig machen"
									class="flex size-11 items-center justify-center rounded-full text-on-photo {toolbarButton}"
								>
									<Undo2 class="size-5" aria-hidden="true" />
								</button>
							{/if}
							{#if hasOriginal && onRestoreOriginal}
								<button
									type="button"
									onclick={restoreOriginal}
									aria-disabled={isPixelating || undefined}
									aria-label="Verpixelung entfernen"
									title="Verpixelung entfernen und Original wiederherstellen"
									class="flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-on-photo {toolbarButton}"
								>
									<Eraser class="size-5" aria-hidden="true" />
									<span class="hidden text-base font-medium sm:inline" aria-hidden="true">
										Verpixelung entfernen
									</span>
								</button>
							{/if}
						{/if}
					</div>
				</div>
			</div>
			{#if footer}
				<div class="shrink-0 bg-surface-sunken px-3 pt-2 pb-3">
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

	/* Die Bildfläche liegt in der Höhe genau zwischen dem eingepassten Foto und der vollen
	   verfügbaren Höhe: Der dunkle Rand ober- und unterhalb des Fotos ist halb so hoch wie bei voller
	   Höhe, die Box schmiegt sich an das Foto. 9.5rem lassen Platz für den footer. Die Breite steht
	   hier statt als Utility, weil die Containment-Abfrage (`cqw`) eine feste Breite voraussetzt:
	   Ohne sie wäre die Box null Pixel breit. */
	.lightbox-box {
		container-type: inline-size;
		width: 94vw;
		--stage-max-height: calc(92dvh - 9.5rem);
	}

	@media (width >= 40rem) {
		.lightbox-box {
			width: min(90vw, var(--container-3xl, 48rem));
			--stage-max-height: calc(85dvh - 9.5rem);
		}
	}

	/* Solange das Seitenverhältnis fehlt, macht der winzige Ersatzwert das Foto rechnerisch
	   unendlich hoch: Die Bildfläche nutzt dann die volle Höhe. */
	.lightbox-stage {
		height: calc(
			(
					var(--stage-max-height) +
						min(var(--stage-max-height), 100cqw / var(--image-aspect-ratio, 0.001))
				) /
				2
		);
	}

	@media (prefers-reduced-motion: reduce) {
		.lightbox,
		.lightbox[open] {
			transition: none;
		}
	}
</style>

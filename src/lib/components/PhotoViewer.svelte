<script lang="ts">
	/**
	 * Einfache Vollbild-Ansicht eines Fotos ohne Zoom und Verschieben: Das Bild füllt mobil die
	 * Bildschirmbreite (der Schließen-Button liegt oben rechts auf dem Bild) und wächst beim Öffnen aus dem angetippten Vorschaubild (FLIP, Shared-Element-
	 * Transition); beim Schließen schrumpft es dorthin zurück. Der Dialog ist offen, solange
	 * `photo` gesetzt ist — das Schließen läuft immer über den Aufrufer (`onClose`).
	 */
	import { X } from '@lucide/svelte';
	import { tick, untrack } from 'svelte';
	import { computeFlipTransform, isRectVisible } from '#lib/motion/flipTransform.ts';
	import { prefersReducedMotion } from '#lib/motion/reducedMotion.ts';
	import { blobSrc } from '#lib/photo/blobSrc.ts';

	export interface ViewerPhoto {
		blob: Blob;
		alt?: string;
	}

	interface Props {
		/** `null` schließt die Ansicht. */
		photo: ViewerPhoto | null;
		/** Das angetippte Vorschaubild; von ihm wächst das Foto und zu ihm kehrt es zurück. */
		origin?: HTMLElement | null;
		onClose: () => void;
	}

	let { photo, origin = null, onClose }: Props = $props();

	const ENTER_DURATION_MS = 280;
	const EXIT_DURATION_MS = 200;
	const ENTER_EASING = 'cubic-bezier(0.2, 0, 0, 1)';
	const EXIT_EASING = 'cubic-bezier(0.4, 0, 1, 1)';

	let dialog: HTMLDialogElement | undefined = $state();
	let image: HTMLImageElement | undefined = $state();
	let scrim: HTMLDivElement | undefined = $state();
	let closeButton: HTMLButtonElement | undefined = $state();

	/** Das gerade dargestellte Foto; bleibt während der Schließen-Animation erhalten. */
	let shown: ViewerPhoto | null = $state(null);
	let imageVisible = $state(false);

	// Das Ursprungselement wird beim Öffnen gemerkt, weil der Aufrufer es beim Schließen
	// womöglich schon zurückgesetzt hat.
	let originElement: HTMLElement | null = null;
	let previousBodyOverflow = '';
	let generation = 0;
	let runningAnimations: Animation[] = [];

	/** Wartet auf das Ende einer Animation; ein Abbruch (`cancel()`) gilt als beendet. */
	const finished = async (animation: Animation) => {
		try {
			await animation.finished;
		} catch {
			// Abgebrochene Animationen lösen `finished` mit einem Fehler auf — hier erwartet.
		}
	};

	/** Misst das Ursprungselement; `null`, wenn es fehlt, ausgehängt oder nicht sichtbar ist. */
	const measureOrigin = () => {
		if (!originElement?.isConnected) return null;
		const rect = originElement.getBoundingClientRect();
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		return isRectVisible(rect, viewport) ? rect : null;
	};

	/**
	 * Spielt Scrim, Schließen-Button und Foto ab. Das Foto fährt per transform/clip-path vom
	 * Ursprung zur Endposition (oder umgekehrt); ohne sichtbaren Ursprung blendet es mit leichtem
	 * Scale ein bzw. aus. Bei reduzierter Bewegung entfällt die Animation.
	 */
	const play = async (direction: 'enter' | 'exit') => {
		if (!image || !scrim || !closeButton || prefersReducedMotion()) return;
		const entering = direction === 'enter';
		const options: KeyframeAnimationOptions = {
			duration: entering ? ENTER_DURATION_MS : EXIT_DURATION_MS,
			easing: entering ? ENTER_EASING : EXIT_EASING,
			fill: 'both'
		};

		const fade: Keyframe[] = entering
			? [{ opacity: 0 }, { opacity: 1 }]
			: [{ opacity: 1 }, { opacity: 0 }];
		const originRect = measureOrigin();
		const flip = originRect
			? computeFlipTransform(originRect, image.getBoundingClientRect())
			: null;

		let imageFrames: Keyframe[];
		if (flip) {
			const start: Keyframe = {
				transform: `translate(${flip.translateX}px, ${flip.translateY}px) scale(${flip.scale})`,
				clipPath: `inset(${flip.clipInsetY}px ${flip.clipInsetX}px)`
			};
			const end: Keyframe = {
				transform: 'translate(0px, 0px) scale(1)',
				clipPath: 'inset(0px 0px)'
			};
			imageFrames = entering ? [start, end] : [end, start];
		} else {
			const small: Keyframe = { opacity: 0, transform: 'scale(0.96)' };
			const full: Keyframe = { opacity: 1, transform: 'scale(1)' };
			imageFrames = entering ? [small, full] : [full, small];
		}

		runningAnimations = [
			scrim.animate(fade, options),
			closeButton.animate(fade, options),
			image.animate(imageFrames, options)
		];
		await Promise.all(runningAnimations.map(finished));
	};

	const cancelAnimations = () => {
		for (const animation of runningAnimations) animation.cancel();
		runningAnimations = [];
	};

	const open = async (next: ViewerPhoto, nextOrigin: HTMLElement | null) => {
		if (shown && dialog?.open) {
			shown = next;
			return;
		}
		const current = ++generation;
		originElement = nextOrigin;
		imageVisible = false;
		shown = next;
		await tick();
		if (!dialog || current !== generation) return;

		if (!dialog.open) dialog.showModal();
		// Der Scroll der Seite dahinter bleibt gesperrt, solange die Ansicht offen ist.
		previousBodyOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';

		// Ohne Bildmaße ist das Ziel der Animation unbekannt; schlägt das Dekodieren fehl, startet
		// die Animation trotzdem (dann mit dem Fallback).
		await image?.decode().catch(() => undefined);
		if (current !== generation) return;
		imageVisible = true;
		await tick();
		if (current !== generation) return;
		await play('enter');
		if (current === generation) cancelAnimations();
	};

	const close = async () => {
		if (!shown) return;
		const current = ++generation;
		cancelAnimations();
		await play('exit');
		if (current !== generation) return;

		if (dialog?.open) dialog.close();
		document.body.style.overflow = previousBodyOverflow;
		shown = null;
		imageVisible = false;
		runningAnimations = [];
		// `close()` gibt den Fokus meist selbst zurück; der explizite Aufruf deckt Fälle ab, in denen
		// der Browser das auslösende Element nicht mehr kennt.
		if (originElement?.isConnected) originElement.focus({ preventScroll: true });
		originElement = null;
	};

	$effect(() => {
		const next = photo;
		const nextOrigin = origin;
		untrack(() => {
			if (next) void open(next, nextOrigin);
			else void close();
		});
	});

	// Räumt den Scroll-Lock auf, falls die Komponente mit offener Ansicht abgebaut wird.
	$effect(() => () => {
		generation++;
		cancelAnimations();
		if (dialog?.open) document.body.style.overflow = previousBodyOverflow;
	});

	/** Escape läuft über den Aufrufer, damit auch dann die Rückwärts-Animation spielt. */
	const handleCancel = (event: Event) => {
		event.preventDefault();
		onClose();
	};

	/** Tippen neben Bild und Button (auf den Hintergrund) schließt die Ansicht. */
	const handleClick = (event: MouseEvent) => {
		if (event.target instanceof Element && event.target.closest('img, button')) return;
		onClose();
	};
</script>

<dialog
	bind:this={dialog}
	oncancel={handleCancel}
	onclick={handleClick}
	onclose={() => {
		if (photo) onClose();
	}}
	aria-label="Bildansicht"
	class="fixed inset-0 m-0 size-full max-h-none max-w-none touch-none overflow-hidden overscroll-contain bg-transparent p-0 backdrop:bg-transparent"
>
	{#if shown}
		<div bind:this={scrim} class="absolute inset-0 bg-viewer-scrim"></div>
		<div class="absolute inset-0 flex items-center justify-center">
			<div class="relative w-full max-w-3xl">
				<img
					bind:this={image}
					{@attach blobSrc(shown.blob)}
					alt={shown.alt ?? 'Beweisfoto'}
					draggable="false"
					class="block h-auto max-h-dvh w-full object-contain select-none"
					class:opacity-0={!imageVisible}
				/>
				<button
					bind:this={closeButton}
					type="button"
					onclick={onClose}
					aria-label="Bild schließen"
					class="absolute top-viewer-top right-viewer-right flex size-11 items-center justify-center rounded-full bg-photo-scrim text-on-primary ring-1 ring-on-primary/40 backdrop-blur-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-primary"
				>
					<X class="size-6" strokeWidth={2.5} aria-hidden="true" />
				</button>
			</div>
		</div>
	{/if}
</dialog>

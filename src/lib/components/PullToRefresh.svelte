<script lang="ts">
	/**
	 * Hüllt den Seiteninhalt in eine eigene Pull-to-refresh-Geste mit Spinner und Blur-Effekt.
	 * Das native Gesture des Browsers ist per `overscroll-behavior-y: none` (layout.css) bewusst
	 * blockiert — dieses hier erzwingt zusätzlich ein Service-Worker-Update statt nur die
	 * gecachte App-Shell neu anzuzeigen (reloadLatest.ts).
	 */
	import { Loader2 } from '@lucide/svelte';
	import { reloadWithLatestVersion } from '#lib/pwa/reloadLatest.ts';

	let { children } = $props();

	const PULL_THRESHOLD = 72;
	const MAX_PULL = 120;
	const DAMPING = 0.5;
	const MAX_BLUR_PX = 6;

	let container: HTMLDivElement | undefined = $state();
	let pulling = $state(false);
	let refreshing = $state(false);
	let pullDistance = $state(0);
	let startY = 0;

	const progress = $derived(Math.min(pullDistance / PULL_THRESHOLD, 1));

	/** Ob die Seite ganz oben steht — nur dort darf die Geste starten. */
	const atTop = () => (document.scrollingElement?.scrollTop ?? 0) <= 0;

	/** Merkt sich den Startpunkt einer möglichen Zieh-Geste. */
	const onTouchStart = (event: TouchEvent) => {
		if (refreshing || !atTop()) return;
		pulling = true;
		startY = event.touches[0].clientY;
	};

	/** Übersetzt die Zieh-Distanz gedämpft in `pullDistance`. */
	const onTouchMove = (event: TouchEvent) => {
		if (!pulling || refreshing) return;
		const delta = event.touches[0].clientY - startY;
		if (delta <= 0 || !atTop()) {
			pulling = false;
			pullDistance = 0;
			return;
		}
		event.preventDefault();
		pullDistance = Math.min(delta * DAMPING, MAX_PULL);
	};

	/** Löst den Reload aus, wenn weit genug gezogen wurde — sonst schnappt die Anzeige zurück. */
	const endPull = async () => {
		if (!pulling) return;
		pulling = false;
		if (pullDistance >= PULL_THRESHOLD) {
			refreshing = true;
			await reloadWithLatestVersion();
		} else {
			pullDistance = 0;
		}
	};

	$effect(() => {
		if (!container) return;
		const el = container;
		el.addEventListener('touchstart', onTouchStart, { passive: true });
		// Non-passive, damit preventDefault() greift — sonst übernimmt Chrome die Geste als
		// natives Scrollen. Pointer-Events reichen dafür nicht: deren preventDefault() wirkt nur,
		// solange der Browser die Geste noch nicht fürs Scrollen „committed“ hat.
		el.addEventListener('touchmove', onTouchMove, { passive: false });
		el.addEventListener('touchend', endPull);
		el.addEventListener('touchcancel', endPull);
		return () => {
			el.removeEventListener('touchstart', onTouchStart);
			el.removeEventListener('touchmove', onTouchMove);
			el.removeEventListener('touchend', endPull);
			el.removeEventListener('touchcancel', endPull);
		};
	});
	const blurAmount = $derived(refreshing ? 1 : progress);
</script>

<div bind:this={container} role="presentation">
	<div
		class="pointer-events-none fixed inset-0 z-50 flex items-center justify-center"
		style:opacity={refreshing ? 1 : progress}
		style:transition={pulling ? 'none' : 'opacity 200ms ease-out'}
	>
		<div
			class="rounded-full bg-surface p-4 shadow-overlay"
			style:transform="scale({refreshing ? 1 : progress})"
			style:transition={pulling ? 'none' : 'transform 200ms ease-out'}
		>
			<Loader2
				class="size-8 text-primary-600 {refreshing ? 'animate-spin' : ''}"
				style={refreshing ? undefined : `transform: rotate(${progress * 360}deg)`}
			/>
		</div>
	</div>
	<!-- Ein gesetzter filter macht das Element zum Bezugsrahmen für position: fixed seiner Kinder
	     (Aktionsleiste). Er steht deshalb nur, solange tatsächlich unscharf gezeichnet wird. -->
	<div
		style:filter={blurAmount > 0 ? `blur(${blurAmount * MAX_BLUR_PX}px)` : undefined}
		style:transition={pulling ? 'none' : 'filter 200ms ease-out'}
	>
		{@render children()}
	</div>
</div>

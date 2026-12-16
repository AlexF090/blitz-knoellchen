<script lang="ts">
	/**
	 * Installationshinweis für Browser mit nativem Installations-Prompt (Chromium).
	 * Für iOS Safari übernimmt stattdessen IosInstallBanner.svelte.
	 */
	import { SquarePlus } from '@lucide/svelte';
	import { fly } from 'svelte/transition';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { installPrompt } from '#lib/pwa/installPrompt.svelte.ts';
	import {
		INSTALL_BANNER_TRANSITION_MS,
		reserveInstallBannerSpace
	} from '#lib/pwa/installBannerSpace.ts';

	// Bewusst kein dauerhaftes Ausblenden per localStorage — solange die App nicht installiert ist
	// (installPrompt.canInstall wird erst durch das appinstalled-Event false), soll der Hinweis
	// bei jedem Öffnen wiederkommen.
	let dismissed = $state(false);

	/** Blendet den Hinweis nur für die aktuelle Ansicht aus. */
	const dismiss = () => {
		dismissed = true;
	};

	/** Öffnet den nativen Installations-Dialog des Browsers. */
	const install = async () => {
		await installPrompt.prompt();
	};
</script>

{#if installPrompt.canInstall && !dismissed}
	<div
		role="note"
		{@attach reserveInstallBannerSpace}
		transition:fly={{ y: 80, duration: transitionDuration(INSTALL_BANNER_TRANSITION_MS) }}
		class="fixed inset-x-0 bottom-0 z-50 flex items-center justify-between gap-3 bg-primary-button/90 px-4 pt-3 pb-banner-bottom text-base text-on-primary shadow-overlay backdrop-blur-sm"
	>
		<p class="flex items-center gap-2">
			<SquarePlus class="size-5 shrink-0" aria-hidden="true" />
			Installiere die App für schnellen Zugriff.
		</p>
		<div class="flex shrink-0 items-center gap-2">
			<button
				type="button"
				onclick={install}
				class="rounded-control bg-surface px-3 py-3 font-medium text-primary-600"
			>
				Installieren
			</button>
			<button
				type="button"
				onclick={dismiss}
				aria-label="Hinweis schließen"
				class="flex size-11 shrink-0 items-center justify-center rounded text-on-primary/80 hover:text-on-primary"
			>
				✕
			</button>
		</div>
	</div>
{/if}

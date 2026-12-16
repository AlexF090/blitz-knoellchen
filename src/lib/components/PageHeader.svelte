<script lang="ts">
	import { ArrowLeft, History } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import { appMode } from '#lib/appMode.svelte.ts';
	import LogoLockup from '#lib/components/branding/LogoLockup.svelte';

	interface Props {
		/** Ziel des Icon-Links rechts; muss vom Aufrufer bereits per `resolve()` aufgelöst sein. */
		linkHref: string;
		/** Beschriftung des Icon-Links für Screenreader und Tooltip. */
		linkLabel: string;
		linkIcon: 'history' | 'back';
		/** Breite der Inhaltsspalte der Seite, damit Wortmarke und Inhalt bündig stehen. */
		contentWidth?: 'form' | 'reading';
	}

	let { linkHref, linkLabel, linkIcon, contentWidth = 'form' }: Props = $props();
</script>

<!-- Kopfleiste aus Glas-Material (bar-material). Die Innenbreite entspricht der Inhaltsspalte der
     Seite (page-container bzw. reading-container), damit Wortmarke und Inhalt bündig stehen. -->
<header class="sticky top-0 z-40 border-b-hairline border-bar-hairline bar-material">
	<div
		class="{contentWidth === 'reading'
			? 'reading-container'
			: 'page-container'} flex min-h-14 items-center justify-between gap-2"
	>
		<div class="flex items-center gap-3">
			<a
				href={resolve('/')}
				aria-label="Zur Startseite"
				class="flex min-h-11 items-center rounded-md"
			>
				<LogoLockup />
			</a>
			<!-- Sichtbar 36 px hoch, damit die Kapsel in der Kopfleiste nicht wuchtig wirkt; before:
			     erweitert die Trefferfläche unsichtbar auf 44 px (SC 2.5.5). -->
			<button
				type="button"
				onclick={() => appMode.requestChange()}
				disabled={!appMode.isRestored}
				aria-label="Modus wechseln (aktuell {appMode.current === 'live' ? 'Live' : 'Demo'})"
				class="relative min-h-9 rounded-pill border-control px-3 text-base font-semibold before:absolute before:inset-x-0 before:-inset-y-1 {appMode.current ===
				'live'
					? 'border-error-fg bg-error-bg text-error-fg'
					: 'border-border text-ink-muted'}"
			>
				{appMode.current === 'live' ? 'Live' : 'Demo'}
			</button>
		</div>
		<!-- eslint-disable svelte/no-navigation-without-resolve -- linkHref wird vom Aufrufer bereits per resolve() übergeben -->
		<a
			href={linkHref}
			aria-label={linkLabel}
			title={linkLabel}
			class="-mr-2.5 flex size-11 items-center justify-center rounded-full text-primary-600 hover:bg-pressed active:bg-pressed"
		>
			{#if linkIcon === 'history'}
				<History class="size-6" aria-hidden="true" />
			{:else}
				<ArrowLeft class="size-6" aria-hidden="true" />
			{/if}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
</header>

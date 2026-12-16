<script lang="ts">
	import { pwaInfo } from 'virtual:pwa-info';
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ReportForm from '#lib/components/ReportForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Blitz-Knöllchen – Falschparker melden</title>
	{#if pwaInfo?.webManifest?.href}
		<link
			rel="manifest"
			href={pwaInfo.webManifest.href}
			crossorigin={pwaInfo.webManifest.useCredentials ? 'use-credentials' : undefined}
		/>
	{/if}
</svelte:head>

<PageHeader linkHref={resolve('/historie')} linkLabel="Historie" linkIcon="history" />
<main
	id="main"
	tabindex="-1"
	class="page-container flex min-h-screen flex-col gap-4 pb-8 outline-none"
>
	<!-- Large Title wie in iOS; der Markenname bleibt für Screenreader Teil der Überschrift. -->
	<div class="pt-4 lg:pt-7 lg:pb-4">
		<h1 class="text-large-title font-bold">
			<span class="sr-only">Blitz-Knöllchen – </span>Falschparker melden
		</h1>
		<!-- Nur auf Desktop: Mobil zählt jede Zeile über dem Formular. -->
		<p class="mt-1 hidden text-lg text-ink-muted lg:block">
			Fotos hochladen, Angaben prüfen, absenden – je Fahrzeug geht eine Anzeige an die
			Bußgeldstelle.
		</p>
	</div>
	<ReportForm
		demoRecipientEmail={data.demoRecipientEmail}
		liveRecipientEmail={data.liveRecipientEmail}
		senderEmail={data.senderEmail}
	/>
</main>

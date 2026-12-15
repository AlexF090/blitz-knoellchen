<script lang="ts">
	/**
	 * Optionales Freitextfeld. Auf Mobile lässt es sich auf- und zuklappen, ab dem `sm`-Breakpoint
	 * ist es immer offen. Mit Inhalt oder Fehler ist es auch auf Mobile offen.
	 */
	import { fieldErrorBase, labelBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { ChevronDown } from '@lucide/svelte';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		/** Dient zugleich als `name` der Textarea und als Basis der Fehler-Id. */
		id: string;
		label: string;
		/** Optional: ohne Fallback, weil `$bindable('')` bei `undefined` aus dem Entwurf abstürzt. */
		value?: string;
		maxlength: number;
		error?: string;
	}

	let { id, label, value = $bindable(), maxlength, error }: Props = $props();

	// Entspricht dem Tailwind-Breakpoint `sm`: Dort ist genug Platz, um das Feld immer zu zeigen.
	const isWideViewport = new MediaQuery('min-width: 40rem');

	const hasContent = $derived((value ?? '').trim().length > 0);

	// svelte-ignore state_referenced_locally
	let open = $state(hasContent || Boolean(error));
	// svelte-ignore state_referenced_locally
	let hadContent = hasContent;

	// Kommt Inhalt von außen dazu (wiederhergestellter Entwurf, GPS-Notiz), öffnet sich das Feld,
	// damit der Text nicht unbemerkt eingeklappt mitgeschickt wird. Zuklappen bleibt danach möglich.
	$effect(() => {
		if (hasContent && !hadContent) open = true;
		hadContent = hasContent;
	});

	// Ein Fehler in einem eingeklappten Feld wäre unsichtbar und nicht fokussierbar.
	$effect(() => {
		if (error) open = true;
	});
</script>

{#snippet field()}
	<textarea
		{id}
		name={id}
		{maxlength}
		rows="5"
		aria-labelledby="{id}-label"
		{...ariaFieldProps(id, error)}
		bind:value
		class="field-sizing-content max-h-80 min-h-32 w-full resize-y rounded-control border border-border p-2 text-lg"
	></textarea>
	{#if error}<p id="{id}-error" role="alert" class={fieldErrorBase}>{error}</p>{/if}
{/snippet}

{#if isWideViewport.current}
	<div class="mt-3">
		<label id="{id}-label" for={id} class={labelBase}>{label}</label>
		<div class="mt-1">{@render field()}</div>
	</div>
{:else}
	<details bind:open class="free-text-details group mt-3 rounded-control border border-border">
		<summary
			id="{id}-label"
			class="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.25 text-lg font-medium text-ink [&::-webkit-details-marker]:hidden"
		>
			<span>{label}</span>
			<ChevronDown
				class="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
				aria-hidden="true"
			/>
		</summary>
		<div class="px-3 pb-3">{@render field()}</div>
	</details>
{/if}

<style>
	/* Progressive Verbesserung: Browser ohne `::details-content` klappen sofort auf und zu.
	   Dauer und Kurve entsprechen CollapsibleFieldset. */
	@media (prefers-reduced-motion: no-preference) {
		.free-text-details {
			interpolate-size: allow-keywords;
		}

		.free-text-details::details-content {
			block-size: 0;
			overflow: clip;
			transition:
				block-size 240ms cubic-bezier(0.22, 1, 0.36, 1),
				content-visibility 240ms cubic-bezier(0.22, 1, 0.36, 1) allow-discrete;
		}

		/* Beim Öffnen gilt der Übergang des Ziel-Zustands: Der Inhalt ist sofort sichtbar und
		   fokussierbar, nur die Höhe fährt auf. */
		.free-text-details[open]::details-content {
			block-size: auto;
			transition: block-size 240ms cubic-bezier(0.22, 1, 0.36, 1);
		}
	}
</style>

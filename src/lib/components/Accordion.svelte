<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { slide } from 'svelte/transition';
	import { ChevronDown } from '@lucide/svelte';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';

	export interface AccordionItem {
		id: string;
		question: string;
		answer: Snippet;
	}

	interface Props {
		items: AccordionItem[];
	}

	let { items }: Props = $props();

	let openId = $state<string | null>(null);

	// Ein Link wie /faq#bussgeld öffnet die passende Frage direkt, statt nur dorthin zu scrollen.
	onMount(() => {
		const hashId = decodeURIComponent(location.hash.slice(1));
		if (items.some((item) => item.id === hashId)) openId = hashId;
	});

	/** Öffnet ein Panel und schließt das zuvor offene — es ist stets höchstens eines offen. */
	const toggle = (id: string) => {
		openId = openId === id ? null : id;
	};
</script>

<div class="flex flex-col gap-2">
	{#each items as item (item.id)}
		<div id={item.id} class="scroll-mt-20 group-inset">
			<h3>
				<button
					type="button"
					onclick={() => toggle(item.id)}
					aria-expanded={openId === item.id}
					aria-controls="{item.id}-panel"
					id="{item.id}-button"
					class="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left font-semibold text-ink hover:bg-pressed active:bg-pressed"
				>
					{item.question}
					<ChevronDown
						class="size-5 shrink-0 text-ink-muted transition-transform duration-200 {openId ===
						item.id
							? 'rotate-180'
							: ''}"
						aria-hidden="true"
					/>
				</button>
			</h3>
			{#if openId === item.id}
				<div
					id="{item.id}-panel"
					role="region"
					aria-labelledby="{item.id}-button"
					transition:slide={{ duration: transitionDuration(200) }}
				>
					<div class="px-4 pb-4 leading-relaxed text-ink">
						{@render item.answer()}
					</div>
				</div>
			{/if}
		</div>
	{/each}
</div>

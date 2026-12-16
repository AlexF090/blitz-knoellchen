<script lang="ts">
	/**
	 * Zeigt die grobe Rechnung einer Bußgeld-Schätzung als Definitionsliste: Bußgeld, Gebühren samt
	 * Auslagen und den Gesamtbetrag. Der optionale Hinweis steht hinter dem Gesamtbetrag.
	 */
	import type { Snippet } from 'svelte';
	import type { FineEstimateWithFees } from '#lib/fines/estimateFees.ts';
	import { formatFineBreakdown } from '#lib/fines/formatFees.ts';

	interface Props {
		estimate: FineEstimateWithFees;
		/** Bezeichnung des Bußgeld-Postens, z. B. „Bußgeld“ oder „Bußgelder“. */
		fineLabel?: string;
		disclaimer?: Snippet;
		class?: string;
	}

	let { estimate, fineLabel = 'Bußgeld', disclaimer, class: className = '' }: Props = $props();

	const breakdown = $derived(formatFineBreakdown(estimate));
</script>

<dl class="flex flex-col gap-2 text-lg text-ink {className}">
	<div class="flex flex-wrap justify-between gap-x-3">
		<dt class="text-ink-muted">{fineLabel}</dt>
		<dd class="ms-auto text-end">{breakdown.fine}</dd>
	</div>
	<div class="flex flex-wrap justify-between gap-x-3">
		<dt class="text-ink-muted">Gebühren und Auslagen</dt>
		<dd class="ms-auto text-end">{breakdown.fees}</dd>
		{#if breakdown.feesNote}
			<dd class="basis-full text-base text-ink-muted">{breakdown.feesNote}</dd>
		{/if}
	</div>
	<div class="flex flex-wrap justify-between gap-x-3 border-t-hairline border-separator pt-2">
		<dt class="font-semibold">Insgesamt</dt>
		<dd class="ms-auto text-end">
			<strong class="font-semibold">{breakdown.total}</strong>
			{@render disclaimer?.()}
		</dd>
	</div>
</dl>

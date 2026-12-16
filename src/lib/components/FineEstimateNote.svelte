<script lang="ts">
	/**
	 * Zeigt das geschätzte Bußgeld eines Fahrzeugs samt Gebühren als grobe Rechnung und mit dem
	 * Hinweis, dass die Angabe unverbindlich ist. Ohne gewählten Verstoß bleibt sie leer.
	 */
	import { resolve } from '$app/paths';
	import { estimateFees } from '#lib/fines/estimateFees.ts';
	import type { FineRange } from '#lib/fines/estimateFine.ts';
	import { formatApproximateCentRange } from '#lib/fines/formatFees.ts';
	import FineBreakdown from './FineBreakdown.svelte';

	interface Props {
		estimate: FineRange | null;
	}

	let { estimate }: Props = $props();

	const estimateWithFees = $derived(estimateFees(estimate));
</script>

<div class="mt-4">
	<!-- Nur der Gesamtbetrag wird angesagt; die Aufstellung darunter lesen Screenreader bei Bedarf. -->
	<p aria-live="polite" class="sr-only">
		{#if estimateWithFees}
			Geschätzter Gesamtbetrag einschließlich Gebühren {formatApproximateCentRange(
				estimateWithFees.total
			)}, ohne Gewähr.
		{/if}
	</p>
	{#if estimateWithFees}
		<FineBreakdown estimate={estimateWithFees} class="group-inset px-4 py-3">
			{#snippet disclaimer()}
				<a href="{resolve('/faq')}#bussgeld" class="text-base text-ink-muted underline">
					(ohne Gewähr)
				</a>
			{/snippet}
		</FineBreakdown>
	{/if}
</div>

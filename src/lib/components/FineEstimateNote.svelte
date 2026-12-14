<script lang="ts">
	/**
	 * Zeigt das geschätzte Bußgeld eines Fahrzeugs mit dem Hinweis, dass die Angabe unverbindlich
	 * ist. Ohne gewählten Verstoß bleibt sie leer.
	 */
	import { resolve } from '$app/paths';
	import { formatFineRange, type FineRange } from '#lib/fines/estimateFine.ts';

	interface Props {
		estimate: FineRange | null;
	}

	let { estimate }: Props = $props();
</script>

<!-- aria-live: Die Schätzung ändert sich mit jeder Auswahl darüber. -->
<p aria-live="polite" class="mt-3 text-lg text-ink">
	{#if estimate}
		Geschätztes Bußgeld: <strong class="font-semibold">{formatFineRange(estimate)}</strong>
		<a href="{resolve('/faq')}#bussgeld" class="text-base text-ink-muted underline">
			(ohne Gewähr)
		</a>
	{/if}
</p>

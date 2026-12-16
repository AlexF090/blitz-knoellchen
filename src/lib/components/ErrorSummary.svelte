<script lang="ts">
	/**
	 * Übersicht aller fehlenden Angaben nach einem Absende-Versuch. Jede Meldung springt zu ihrem
	 * Feld; die Liste schrumpft, während die Angaben ergänzt werden.
	 */
	import type { ErrorTarget } from '#lib/validation/fieldOrder.ts';
	import type { FormIssue } from '#lib/validation/missingFields.ts';

	interface Props {
		issues: FormIssue[];
		onJump: (target: ErrorTarget) => void;
	}

	let { issues, onJump }: Props = $props();
</script>

<section
	role="alert"
	aria-labelledby="error-summary-heading"
	class="rounded-group border-[1.5px] border-error-fg bg-error-bg px-4 py-3 text-error-fg"
>
	<h2 id="error-summary-heading" class="text-lg font-bold">Angaben unvollständig</h2>
	<ul class="mt-1">
		<!-- Schlüssel ist die Position: Bei einem Fahrzeug können Meldungen wortgleich sein (z. B.
		     „Ort ist erforderlich.“ für die eigene Adresse und den Tatort). -->
		{#each issues as issue, index (index)}
			<li>
				<button
					type="button"
					onclick={() => onJump(issue.target)}
					class="min-h-11 w-full text-left font-medium underline underline-offset-3"
				>
					{issue.message}
				</button>
			</li>
		{/each}
	</ul>
</section>

<script lang="ts">
	/**
	 * Ein Formularabschnitt, der sich über die Legende auf- und zuklappen lässt (Disclosure-Muster
	 * nach WAI-ARIA APG). Zugeklappt zeigt er statt der Eingabefelder schreibgeschützt, was
	 * ausgewählt bzw. eingetragen ist.
	 */
	import type { Snippet } from 'svelte';
	import { slide } from 'svelte/transition';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { requiredMark } from '#lib/ui/inputStyles.ts';
	import { ChevronDown } from '@lucide/svelte';

	interface Props {
		legend: string;
		required?: boolean;
		/** Id des Fieldsets; fokussierbar, damit nach einem Validierungsfehler dorthin gesprungen wird. */
		id?: string;
		describedBy?: string;
		/** Ein Fehler im Abschnitt klappt ihn auf, sonst bliebe das fehlerhafte Feld unsichtbar. */
		hasError?: boolean;
		open?: boolean;
		/** Die Eingabefelder im aufgeklappten Zustand. */
		children: Snippet;
		/** Die schreibgeschützte Zusammenfassung im zugeklappten Zustand. */
		summary: Snippet;
	}

	let {
		legend,
		required = false,
		id,
		describedBy,
		hasError = false,
		open = $bindable(true),
		children,
		summary
	}: Props = $props();

	const contentId = $props.id();

	$effect(() => {
		if (hasError) open = true;
	});
</script>

<fieldset
	{id}
	tabindex="-1"
	aria-describedby={describedBy}
	class="mt-3 rounded-control border border-border p-3"
>
	<legend class="w-full px-1">
		<button
			type="button"
			onclick={() => (open = !open)}
			aria-expanded={open}
			aria-controls={contentId}
			class="flex min-h-11 w-full items-center justify-between gap-2 text-left text-lg font-medium text-ink"
		>
			<span>
				{legend}{#if required}&nbsp;<span class={requiredMark} aria-hidden="true">*</span><span
						class="sr-only"
					>
						(Pflichtfeld)
					</span>{/if}
			</span>
			<ChevronDown
				class="size-5 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none {open
					? 'rotate-180'
					: ''}"
				aria-hidden="true"
			/>
		</button>
	</legend>
	<div id={contentId}>
		<!-- Nur Einblenden animiert: Mit Ausblenden stünden kurz beide Zustände übereinander. -->
		{#if open}
			<div in:slide={{ duration: transitionDuration(200) }}>{@render children()}</div>
		{:else}
			<div in:slide={{ duration: transitionDuration(200) }}>{@render summary()}</div>
		{/if}
	</div>
</fieldset>

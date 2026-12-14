<script lang="ts">
	/**
	 * Ein Formularabschnitt, der sich über die Legende auf- und zuklappen lässt (Disclosure-Muster
	 * nach WAI-ARIA APG). Zugeklappt zeigt er statt der Eingabefelder schreibgeschützt, was
	 * ausgewählt bzw. eingetragen ist.
	 */
	import type { Snippet } from 'svelte';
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

	const enterDuration = 240;
	const exitDuration = 180;
	const easeOut = 'cubic-bezier(0.22, 1, 0.36, 1)';

	let contentElement = $state<HTMLDivElement>();
	let heightBefore = 0;
	let isFirstRun = true;

	// Läuft vor dem DOM-Update: Hier steht noch der alte Zustand, auch mitten in einer
	// laufenden Animation (dann die aktuell sichtbare Höhe), sodass ein Umschalten nahtlos anschließt.
	$effect.pre(() => {
		void open;
		heightBefore = contentElement?.offsetHeight ?? 0;
	});

	// Läuft nach dem DOM-Update: Ein einziger Container fährt von der alten auf die neue Höhe,
	// der neue Inhalt blendet dabei ein. Der alte Inhalt ist schon ersetzt, liegt aber unter der
	// noch kleinen Höhe und unsichtbarer Deckkraft, sodass nie zwei Zustände übereinander stehen.
	$effect(() => {
		const isOpen = open;
		const element = contentElement;
		if (!element) return;
		if (isFirstRun) {
			isFirstRun = false;
			return;
		}
		const duration = transitionDuration(isOpen ? enterDuration : exitDuration);
		if (duration === 0) return;
		const heightAfter = element.scrollHeight;
		if (heightAfter === heightBefore) return;
		element.getAnimations().forEach((animation) => animation.cancel());
		element.style.overflow = 'hidden';
		const animation = element.animate(
			[
				{ height: `${heightBefore}px`, opacity: 0 },
				{ opacity: 1, offset: 0.5 },
				{ height: `${heightAfter}px`, opacity: 1 }
			],
			{ duration, easing: easeOut }
		);
		animation.onfinish = () => (element.style.overflow = '');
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
	<div id={contentId} bind:this={contentElement}>
		{#if open}
			{@render children()}
		{:else}
			{@render summary()}
		{/if}
	</div>
</fieldset>

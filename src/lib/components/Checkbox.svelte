<script lang="ts">
	/**
	 * Runde Auswahl-Markierung im iOS-Stil: leerer Kreis mit Kontur, gewählt in der Akzentfarbe
	 * gefüllt mit Haken. Bleibt ein natives `<input type="checkbox">` für Tastatur, Formular und
	 * Screenreader; nur das Aussehen ist eigen.
	 */
	import { Check } from '@lucide/svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLInputAttributes, 'type' | 'class'> {
		checked?: boolean;
	}

	let { checked = $bindable(false), ...rest }: Props = $props();
</script>

<span class="relative inline-flex size-6.5 shrink-0 items-center justify-center">
	<input
		type="checkbox"
		bind:checked
		{...rest}
		class="peer size-6.5 cursor-pointer appearance-none rounded-full border-2 border-border bg-surface transition-colors duration-150 checked:border-primary-button checked:bg-primary-button aria-disabled:cursor-not-allowed motion-reduce:transition-none"
	/>
	<!-- Der Haken liegt über dem Input und lässt Klicks durch, damit das Input das Ziel bleibt. -->
	<Check
		class="pointer-events-none absolute size-3.5 scale-50 text-on-primary opacity-0 transition duration-150 peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:transition-none"
		strokeWidth={3.5}
		aria-hidden="true"
	/>
</span>

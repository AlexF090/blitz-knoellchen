<script lang="ts">
	/**
	 * Checkbox im Stil des Gültig-Zustands: abgerundetes Kästchen, gewählt grün gefüllt mit weißem
	 * bzw. dunklem Haken. Bleibt ein natives `<input type="checkbox">` für Tastatur, Formular und
	 * Screenreader; nur das Aussehen ist eigen.
	 */
	import { Check } from '@lucide/svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

	interface Props extends Omit<HTMLInputAttributes, 'type' | 'class'> {
		checked?: boolean;
	}

	let { checked = $bindable(false), ...rest }: Props = $props();
</script>

<span class="relative inline-flex size-6 shrink-0 items-center justify-center">
	<input
		type="checkbox"
		bind:checked
		{...rest}
		class="peer size-6 cursor-pointer appearance-none rounded-md border-2 border-border bg-surface transition-colors duration-150 checked:border-success-indicator checked:bg-success-indicator hover:border-success-indicator motion-reduce:transition-none"
	/>
	<!-- Der Haken liegt über dem Input und lässt Klicks durch, damit das Input das Ziel bleibt. -->
	<Check
		class="pointer-events-none absolute size-4 scale-50 text-surface opacity-0 transition duration-150 peer-checked:scale-100 peer-checked:opacity-100 motion-reduce:transition-none"
		strokeWidth={3.5}
		aria-hidden="true"
	/>
</span>

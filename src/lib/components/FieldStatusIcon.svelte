<script lang="ts">
	/**
	 * Der Haken eines gültig ausgefüllten Eingabefelds. Rein dekorativ: Er wird nicht angesagt,
	 * die Bedeutung steckt für Screenreader im Wert selbst. Sitzt im reservierten Padding am
	 * Feldende; der Aufrufer legt ihn in einen `relative`-Container um das Eingabefeld.
	 */
	import { Check } from '@lucide/svelte';
	import { cubicOut } from 'svelte/easing';
	import { scale } from 'svelte/transition';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';

	interface Props {
		visible: boolean;
		/** `beforeChevron` rückt den Haken links neben den eigenen Pfeil einer Auswahlliste. */
		position?: 'end' | 'beforeChevron';
	}

	let { visible, position = 'end' }: Props = $props();
</script>

<!-- `top-1` gleicht den Außenabstand `mt-1` des Eingabefelds aus, der zur Höhe des Containers zählt. Der Wrapper positioniert, das innere Element animiert: Eine Skalierung am selben Element
     würde die Zentrierung per `transform` überschreiben. Das Einblenden spielt nur bei einem
     Wechsel zu „gültig“, nicht beim ersten Rendern eines bereits gültigen Feldes. -->
<span
	class="pointer-events-none absolute top-1 bottom-0 flex items-center {position === 'end'
		? 'right-3'
		: 'right-10'}"
>
	{#if visible}
		<span
			class="flex text-success-indicator"
			aria-hidden="true"
			data-field-status-check
			in:scale={{ start: 0.6, duration: transitionDuration(180), easing: cubicOut }}
		>
			<Check class="size-5" strokeWidth={2.5} />
		</span>
	{/if}
</span>

<script lang="ts">
	/**
	 * Das Eingabefeld „Kennzeichen“: schreibt live groß und bringt den Wert beim Verlassen des
	 * Feldes ins kanonische Format. Wird im Formular und in der Foto-Vorschau verwendet.
	 */
	import { inputBase, inputStatus } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
	import type { FieldControlContext } from '#lib/validation/fieldStatus.ts';
	import type { Snippet } from 'svelte';
	import FieldStatusIcon from './FieldStatusIcon.svelte';
	import FormField from './FormField.svelte';

	interface Props {
		/** Dient zugleich als `id` und `name`; muss auf der Seite eindeutig sein. */
		id: string;
		value: string;
		/** Länderkennzeichen; das kanonische Format gilt nur für deutsche Kennzeichen. */
		country: string;
		error?: string;
		/** Ergebnis der Live-Validierung; leer = erfüllt die Regeln (nur mit `liveValidation`). */
		liveError?: string;
		/** Zeigt den Gültig-Zustand und Fehler beim Verlassen des Feldes; siehe `FormField`. */
		liveValidation?: boolean;
		/** Für `focus()` und `select()` durch den Aufrufer. */
		input?: HTMLInputElement;
		/** Wird aufgerufen, nachdem der Feldinhalt beim Verlassen normalisiert wurde. */
		onblur?: () => void;
		/** Steht in derselben Zeile rechts neben dem Feld, z. B. ein Icon-Button. */
		trailing?: Snippet;
	}

	let {
		id,
		value = $bindable(),
		country,
		error,
		liveError,
		liveValidation = false,
		input = $bindable(),
		onblur,
		trailing
	}: Props = $props();

	/** Schreibt die Eingabe live groß — Kennzeichen bestehen international nur aus Großbuchstaben. */
	const onInput = (event: Event & { currentTarget: HTMLInputElement }) => {
		const field = event.currentTarget;
		const { selectionStart, selectionEnd } = field;
		const uppercased = field.value.toUpperCase();
		field.value = uppercased;
		// Das manuelle Setzen von `input.value` springt mit dem Cursor ans Ende. `toUpperCase()`
		// ändert die String-Länge nicht, daher lässt sich die alte Position unverändert setzen.
		field.setSelectionRange(selectionStart, selectionEnd);
		value = uppercased;
	};

	/**
	 * Bringt das Kennzeichen beim Verlassen des Feldes ins kanonische Format ("K AB 1234" →
	 * "K-AB1234"). Dieselbe Normalisierung läuft beim Absenden noch einmal; hier dient sie nur
	 * dem sichtbaren Feedback.
	 */
	const onBlur = (context: FieldControlContext) => {
		value = normalizeLicensePlate(value, country);
		context.onblur();
		onblur?.();
	};
</script>

<!-- Ein per OCR eingetragenes Kennzeichen wird erst nach Fokus und Verlassen grün: Ein Lesefehler
     wie „K-AB1284“ statt „K-AB1234“ ist formal gültig, und Grün würde falsche Sicherheit geben. -->
<FormField
	{id}
	label="Kennzeichen"
	required
	{error}
	{value}
	{liveError}
	{liveValidation}
	externalChangeCompletes={false}
>
	{#snippet control(context)}
		<div class="flex items-center gap-2">
			<div class="relative min-w-0 flex-1">
				<input
					bind:this={input}
					{id}
					name={id}
					{value}
					oninput={onInput}
					onfocus={context.onfocus}
					onblur={() => onBlur(context)}
					required
					aria-required="true"
					autocapitalize="characters"
					spellcheck="false"
					{...ariaFieldProps(id, context.shownError)}
					class="{inputBase} {inputStatus[context.status]}"
				/>
				{#if liveValidation}
					<FieldStatusIcon visible={context.status === 'valid'} />
				{/if}
			</div>
			{@render trailing?.()}
		</div>
	{/snippet}
</FormField>

<script lang="ts">
	/**
	 * Das Eingabefeld „Kennzeichen“: schreibt live groß und bringt den Wert beim Verlassen des
	 * Feldes ins kanonische Format. Wird im Formular und in der Foto-Vorschau verwendet.
	 */
	import { inputBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
	import FormField from './FormField.svelte';

	interface Props {
		/** Dient zugleich als `id` und `name`; muss auf der Seite eindeutig sein. */
		id: string;
		value: string;
		/** Länderkennzeichen; das kanonische Format gilt nur für deutsche Kennzeichen. */
		country: string;
		error?: string;
		/** Für `focus()` und `select()` durch den Aufrufer. */
		input?: HTMLInputElement;
		/** Wird aufgerufen, nachdem der Feldinhalt beim Verlassen normalisiert wurde. */
		onblur?: () => void;
	}

	let { id, value = $bindable(), country, error, input = $bindable(), onblur }: Props = $props();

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
	const onBlur = () => {
		value = normalizeLicensePlate(value, country);
		onblur?.();
	};
</script>

<FormField {id} label="Kennzeichen" required {error}>
	{#snippet control()}
		<input
			bind:this={input}
			{id}
			name={id}
			{value}
			oninput={onInput}
			onblur={onBlur}
			required
			aria-required="true"
			autocapitalize="characters"
			spellcheck="false"
			{...ariaFieldProps(id, error)}
			class={inputBase}
		/>
	{/snippet}
</FormField>

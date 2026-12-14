<script lang="ts">
	/**
	 * Optionales Freitextfeld zum Auf- und Zuklappen. Mit Inhalt oder Fehler startet es offen,
	 * leer bleibt es eingeklappt, damit die Karte kurz bleibt.
	 */
	import { fieldErrorBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { ChevronDown } from '@lucide/svelte';

	interface Props {
		/** Dient zugleich als `name` der Textarea und als Basis der Fehler-Id. */
		id: string;
		label: string;
		/** Optional: ohne Fallback, weil `$bindable('')` bei `undefined` aus dem Entwurf abstürzt. */
		value?: string;
		maxlength: number;
		error?: string;
	}

	let { id, label, value = $bindable(), maxlength, error }: Props = $props();

	// Startwert aus dem Inhalt; danach bestimmt allein die Person, ob das Feld offen ist.
	// svelte-ignore state_referenced_locally
	let open = $state((value ?? '').trim().length > 0 || Boolean(error));

	// Ein Fehler in einem eingeklappten Feld wäre unsichtbar und nicht fokussierbar.
	$effect(() => {
		if (error) open = true;
	});
</script>

<details bind:open class="group mt-3 rounded-control border border-border">
	<summary
		id="{id}-label"
		class="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-lg font-medium text-ink [&::-webkit-details-marker]:hidden"
	>
		<span>{label}</span>
		<ChevronDown
			class="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
			aria-hidden="true"
		/>
	</summary>
	<div class="px-3 pb-3">
		<textarea
			{id}
			name={id}
			{maxlength}
			rows="5"
			aria-labelledby="{id}-label"
			{...ariaFieldProps(id, error)}
			bind:value
			class="field-sizing-content max-h-80 min-h-32 w-full resize-y rounded-control border border-border p-2 text-lg"
		></textarea>
		{#if error}<p id="{id}-error" role="alert" class={fieldErrorBase}>{error}</p>{/if}
	</div>
</details>

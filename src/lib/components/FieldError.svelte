<script lang="ts">
	/**
	 * Fehlermeldung unter einem Feld. Fehlt eine Pflichtangabe, steht dort kurz „erforderlich“, und
	 * Screenreader lesen die volle Meldung vor (z. B. „Vorname ist erforderlich.“). Andere Fehler,
	 * etwa ein ungültiges Format, stehen vollständig da.
	 */
	import { fieldErrorBase } from '#lib/ui/inputStyles.ts';
	import { isRequiredMessage } from '#lib/validation/formSchema.ts';

	interface Props {
		message: string;
		id?: string;
		class?: string;
	}

	let { message, id, class: className = fieldErrorBase }: Props = $props();
</script>

<p {id} role="alert" class={className}>
	{#if isRequiredMessage(message)}<span aria-hidden="true">erforderlich</span><span class="sr-only">
			{message}
		</span>{:else}{message}{/if}
</p>

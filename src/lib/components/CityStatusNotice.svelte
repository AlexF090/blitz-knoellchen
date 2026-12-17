<script lang="ts">
	/**
	 * Statushinweis zur Bußgeldstelle (Wechsel, abweichende Wahl). Die Live-Region (`role="status"`) steht dauerhaft
	 * im DOM und nur ihr Inhalt wechselt, sonst sagen Screenreader den Hinweis nicht an. Leer ist
	 * sie nur für Screenreader vorhanden und belegt keinen Platz.
	 */
	interface Props {
		message: string | null;
		id?: string;
		class?: string;
	}

	let { message, id, class: className = '' }: Props = $props();
</script>

<p {id} role="status" class="text-base font-medium text-warning-fg empty:sr-only {className}">
	{#if message}{message}{/if}
</p>

<script lang="ts">
	import { requiredMark } from '#lib/ui/inputStyles.ts';
</script>

<!-- Pflichtstern für Überschriften und Beschriftungen; Screenreader hören „Pflichtfeld“ statt „Stern“. -->
<span class={requiredMark} aria-hidden="true">*</span><span class="sr-only"> (Pflichtfeld) </span>

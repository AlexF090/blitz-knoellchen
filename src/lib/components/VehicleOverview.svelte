<script lang="ts">
	/**
	 * Übersicht aller Vorfälle für die Desktop-Zusammenfassung: je Vorfall Kennzeichen und Stand
	 * (vollständig oder Zahl der fehlenden Angaben). Die Zahl erscheint nur für Vorfälle aus
	 * `checkedVehicleIds`, also solche, die beim letzten Absende-Versuch schon bestanden. Ein Klick springt zum Vorfall bzw. zu seiner ersten fehlenden
	 * Angabe.
	 */
	import { Check, ChevronRight } from '@lucide/svelte';
	import {
		formatMissingCountShort,
		type VehicleOverviewEntry
	} from '#lib/validation/missingFields.ts';

	interface Props {
		entries: VehicleOverviewEntry[];
		checkedVehicleIds: ReadonlySet<string>;
		onSelect: (entry: VehicleOverviewEntry) => void;
	}

	let { entries, checkedVehicleIds, onSelect }: Props = $props();
</script>

<section aria-labelledby="vehicle-overview-heading">
	<h2 id="vehicle-overview-heading" class="section-header">Vorfälle</h2>
	<div class="group-inset">
		{#each entries as entry, index (entry.vehicleId)}
			<button
				type="button"
				onclick={() => onSelect(entry)}
				class="group-row w-full text-left hover:bg-pressed active:bg-pressed"
			>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="text-lg font-semibold text-ink">Vorfall {index + 1}</span>
					<span class="truncate text-base text-ink-muted">
						{#if entry.licensePlate}{entry.licensePlate}{:else}<span aria-hidden="true">
								—
							</span><span class="sr-only">ohne Kennzeichen</span>{/if}
					</span>
				</span>
				{#if entry.missingCount === 0}
					<span class="flex items-center gap-1 text-base font-medium text-primary-600">
						<Check class="size-4 shrink-0" aria-hidden="true" />
						vollständig
					</span>
				{:else if checkedVehicleIds.has(entry.vehicleId)}
					<span class="text-base font-semibold text-warning-fg">
						{formatMissingCountShort(entry.missingCount)}
					</span>
				{/if}
				<ChevronRight class="size-5 shrink-0 text-ink-faint" aria-hidden="true" />
			</button>
		{:else}
			<p class="group-row text-lg text-ink-muted">Noch keine – sie entstehen aus den Fotos.</p>
		{/each}
	</div>
</section>

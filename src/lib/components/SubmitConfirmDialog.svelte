<script lang="ts">
	/**
	 * Rückfrage vor dem endgültigen Absenden: kurze Zusammenfassung je Fahrzeug, Empfänger und
	 * Betriebsmodus. Erst „Jetzt senden“ löst den Versand aus.
	 */
	import type { AppMode } from '#lib/appMode.svelte.ts';
	import type { IncidentType } from '#lib/config/cities.ts';
	import { getVehicleAccentClass } from '#lib/config/vehicleColors.ts';
	import { buildSubmitSummaryRows } from '#lib/report/vehicleSummary.ts';
	import { buttonPrimary, buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import type { VehicleEntry } from '#lib/validation/formSchema.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import SummaryList from './SummaryList.svelte';

	interface Props {
		/** Wird per `bind:this` gesetzt; darüber öffnet der Aufrufer den Dialog. */
		dialog: HTMLDialogElement | undefined;
		vehicles: VehicleEntry[];
		incidentTypes: IncidentType[];
		recipientEmail: string;
		mode: AppMode;
		onConfirm: () => void;
	}

	let {
		dialog = $bindable(),
		vehicles,
		incidentTypes,
		recipientEmail,
		mode,
		onConfirm
	}: Props = $props();

	/** Schließt die Rückfrage und startet den Versand. */
	const confirm = () => {
		dialog?.close();
		onConfirm();
	};
</script>

<ConfirmDialog
	bind:dialog
	titleId="submit-confirm-dialog-title"
	title={vehicles.length > 1 ? `${vehicles.length} Anzeigen absenden?` : 'Anzeige absenden?'}
	desktopMaxWidthClass="sm:max-w-lg"
>
	<div class="mt-2 flex flex-col gap-3">
		<p class="text-lg text-ink-muted">
			{#if mode === 'live'}
				Geht an die Bußgeldstelle: <strong class="font-semibold text-ink">{recipientEmail}</strong>
			{:else}
				Demo-Modus, geht nur an die Test-Adresse:
				<strong class="font-semibold text-ink">{recipientEmail}</strong>
			{/if}
		</p>
		{#each vehicles as vehicle, index (vehicle.id)}
			<section
				aria-labelledby={vehicles.length > 1 ? `submit-summary-vehicle-${vehicle.id}` : undefined}
				class="rounded-control border-2 border-l-8 {getVehicleAccentClass(index)} p-3"
			>
				{#if vehicles.length > 1}
					<h4 id="submit-summary-vehicle-{vehicle.id}" class="text-lg font-semibold text-ink">
						Fahrzeug {index + 1}
					</h4>
				{/if}
				<SummaryList
					rows={buildSubmitSummaryRows(vehicle, incidentTypes)}
					class="flex flex-col gap-2 text-lg"
				/>
			</section>
		{/each}
	</div>
	{#snippet actions()}
		<!-- Steht als erstes fokussierbares Element vorn: showModal() fokussiert es, ein
		     versehentliches Enter sendet also nicht. -->
		<button type="button" onclick={() => dialog?.close()} class="flex-1 {buttonSecondary}">
			Zurück
		</button>
		<button type="button" onclick={confirm} class="flex-1 {buttonPrimary}">Jetzt senden</button>
	{/snippet}
</ConfirmDialog>

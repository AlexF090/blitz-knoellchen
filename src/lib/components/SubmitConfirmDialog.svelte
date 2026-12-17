<script lang="ts">
	/**
	 * Rückfrage vor dem endgültigen Absenden: kurze Zusammenfassung je Fahrzeug, Empfänger und
	 * Betriebsmodus. Erst „Jetzt senden“ löst den Versand aus.
	 */
	import type { AppMode } from '#lib/appMode.svelte.ts';
	import type { IncidentType } from '#lib/config/cities.ts';
	import type { ReportRecipient } from '#lib/report/reportRecipients.ts';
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
		/** Empfänger je Adresse; mehrere, wenn die Fahrzeuge an verschiedene Städte gehen. */
		recipients: ReportRecipient[];
		/** Bußgeldstellen ohne hinterlegten Empfänger; deren Anzeigen werden nicht gesendet. */
		citiesWithoutRecipient: string[];
		mode: AppMode;
		onConfirm: () => void;
	}

	let {
		dialog = $bindable(),
		vehicles,
		incidentTypes,
		recipients,
		citiesWithoutRecipient,
		mode,
		onConfirm
	}: Props = $props();

	// Ohne Empfänger geht nichts hinaus (Bußgeldstellen ohne Adresse); Absenden bleibt gesperrt.
	const canSend = $derived(recipients.length > 0);
	// Der gesperrte Button verweist auf den Grund, damit Screenreader ihn zum Button mitlesen.
	const blockedReasonId = 'submit-confirm-dialog-blocked-reason';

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
		{#if !canSend}
			<p id={blockedReasonId} role="alert" class="text-lg font-semibold text-error-fg">
				{citiesWithoutRecipient.length > 0
					? `Für ${citiesWithoutRecipient.join(', ')} ist kein Empfänger hinterlegt.`
					: 'Es ist kein Empfänger hinterlegt.'}
				Es kann nichts gesendet werden.
			</p>
		{:else if mode !== 'live'}
			<p class="text-lg text-ink-muted">
				Demo-Modus, geht nur an die Test-Adresse:
				{#each recipients as recipient (recipient.email)}
					<strong class="font-semibold text-ink">{recipient.email}</strong>
				{/each}
			</p>
		{:else if recipients.length === 1}
			<p class="text-lg text-ink-muted">
				Geht an die Bußgeldstelle {recipients[0].cityLabels.join(', ')}:
				<strong class="font-semibold text-ink">{recipients[0].email}</strong>
			</p>
		{:else}
			<div class="text-lg text-ink-muted">
				<p>Geht an die Bußgeldstellen:</p>
				<ul class="mt-1 list-disc pl-5">
					{#each recipients as recipient (recipient.email)}
						<li>
							{recipient.cityLabels.join(', ')}:
							<strong class="font-semibold text-ink">{recipient.email}</strong>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		{#if canSend && citiesWithoutRecipient.length > 0}
			<p role="alert" class="text-lg font-semibold text-error-fg">
				Für {citiesWithoutRecipient.join(', ')} ist kein Empfänger hinterlegt. Diese Anzeigen werden nicht
				gesendet.
			</p>
		{/if}
		{#each vehicles as vehicle, index (vehicle.id)}
			<section
				aria-labelledby={vehicles.length > 1 ? `submit-summary-vehicle-${vehicle.id}` : undefined}
				class="rounded-group border-control border-border p-3"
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
		<button
			type="button"
			onclick={confirm}
			disabled={!canSend}
			aria-describedby={canSend ? undefined : blockedReasonId}
			class="flex-1 {buttonPrimary}"
		>
			Jetzt senden
		</button>
	{/snippet}
</ConfirmDialog>

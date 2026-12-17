<script lang="ts">
	/**
	 * Zeigt vor dem Absenden, wie die E-Mail für ein Fahrzeug aussieht: Empfänger, Betreff,
	 * Nachrichtentext und Anhänge.
	 */
	import type { City } from '#lib/config/cities.ts';
	import {
		buildEmailTemplateInput,
		resolveVehicleIncidentTypes
	} from '#lib/email/buildEmailTemplateInput.ts';
	import type { PreviousReport } from '#lib/history/previousReport.ts';
	import { blobSrc } from '#lib/photo/blobSrc.ts';
	import { describeCitiesWithoutRecipient } from '#lib/report/resolveVehicleRecipient.ts';
	import {
		SINGLE_VEHICLE_MAIL_NUMBERING,
		type VehicleMailNumbering
	} from '#lib/report/vehicleMailNumbering.ts';
	import { buttonSecondary } from '#lib/ui/buttonStyles.ts';
	import type { PhotoEntry, ProfileFields, VehicleEntry } from '#lib/validation/formSchema.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import PhotoViewer, { type ViewerPhoto } from './PhotoViewer.svelte';

	interface Props {
		/** Wird per `bind:this` gesetzt; darüber öffnet der Aufrufer den Dialog. */
		dialog: HTMLDialogElement | undefined;
		vehicle: VehicleEntry;
		/** Position im Formular; nur für den Titel des Dialogs. */
		index: number;
		total: number;
		/**
		 * Nummer der Mail unter den Mails an dieselbe Bußgeldstelle, wie sie der Versand vergibt;
		 * ohne Angabe gilt das Fahrzeug als einzige Anzeige an seine Stelle.
		 */
		mailNumbering?: VehicleMailNumbering;
		/** Alle Fotos der Anzeige — daraus werden die diesem Fahrzeug zugeordneten gefiltert. */
		pool: PhotoEntry[];
		/** Zuständige Stadt; `null` außerhalb aller Städte, dann gibt es keine Vorschau. */
		city: City | null;
		profile: ProfileFields;
		recipientEmail: string | null;
		/** Frühere Meldungen zum Fahrzeug; die E-Mail nennt sie nur mit Opt-in des Melders. */
		previousReports?: PreviousReport[];
		/**
		 * Leer = alle Pflichtfelder ausgefüllt; sonst wird statt der Vorschau aufgelistet, was
		 * fehlt.
		 */
		missingFieldMessages: string[];
	}

	let {
		dialog = $bindable(),
		vehicle,
		index,
		total,
		mailNumbering = SINGLE_VEHICLE_MAIL_NUMBERING,
		pool,
		city,
		profile,
		recipientEmail,
		previousReports = [],
		missingFieldMessages
	}: Props = $props();

	const photos = $derived(
		vehicle.photoIds
			.map((id) => pool.find((p) => p.id === id))
			.filter((photo): photo is PhotoEntry => photo !== undefined)
	);

	let viewerPhoto = $state<ViewerPhoto | null>(null);
	let viewerOrigin = $state<HTMLElement | null>(null);

	const email = $derived.by(() => {
		if (missingFieldMessages.length > 0 || !city) return null;
		return city.buildEmailBody(
			buildEmailTemplateInput({
				profile,
				vehicle,
				incidentTypes: resolveVehicleIncidentTypes(vehicle),
				photoCount: vehicle.photoIds.length,
				vehicleIndex: mailNumbering.index,
				vehicleTotal: mailNumbering.total,
				previousReports: vehicle.mentionPreviousReports ? previousReports : [],
				city
			})
		);
	});
</script>

<ConfirmDialog
	bind:dialog
	titleId="preview-dialog-title-{vehicle.id}"
	title={total > 1 ? `Vorschau: Fahrzeug ${index + 1} von ${total}` : 'Vorschau'}
	desktopMaxWidthClass="sm:max-w-2xl"
>
	{#if !email}
		<p class="mt-1 text-lg text-ink-muted">Noch nicht einklappbar, bitte prüfen:</p>
		<ul class="mt-1 list-disc pl-5 text-lg text-ink-muted">
			<!-- Schlüssel ist die Position: Meldungen können wortgleich sein (z. B. die Längengrenze
			     beider Freitexte). -->
			{#each missingFieldMessages as message, index (index)}
				<li>{message}</li>
			{/each}
		</ul>
	{:else}
		<div class="mt-3 flex flex-col gap-3 text-lg">
			<div>
				<p class="text-base font-medium text-ink-muted">An</p>
				{#if recipientEmail}
					<p class="text-ink">{recipientEmail}</p>
				{:else}
					<p class="text-error-fg">
						{describeCitiesWithoutRecipient(city ? [city.label] : [])}
					</p>
				{/if}
			</div>
			<p class="text-base text-ink-muted">
				Eine Kopie geht zusätzlich an deine eigene Adresse{profile.email
					? ` (${profile.email})`
					: ''} — als Antwort-Adresse und BCC.
			</p>
			<div>
				<p class="text-base font-medium text-ink-muted">Betreff</p>
				<p class="text-ink">{email.subject}</p>
			</div>
			<div>
				<p class="text-base font-medium text-ink-muted">Nachricht</p>
				<!-- Text und Fotos in einem Rahmen mit dem Abstand aus withAttachmentSpacing, so wie
				     Apple Mail die Anhänge unter dem Text zeigt. -->
				<div class="mt-1.5 max-h-[50dvh] overflow-y-auto rounded-group bg-surface-sunken p-3">
					<pre class="text-base whitespace-pre-wrap text-ink">{email.body}</pre>
					{#if photos.length > 0}
						<ul class="mt-12 grid grid-cols-2 gap-2" aria-label="Anhänge">
							{#each photos as photo, photoIndex (photo.id)}
								<li>
									<button
										type="button"
										onclick={(event) => {
											viewerOrigin = event.currentTarget;
											viewerPhoto = {
												blob: photo.blob,
												alt: `Beweisfoto ${photoIndex + 1} von ${photos.length}`
											};
										}}
										aria-label="Beweisfoto {photoIndex + 1} von {photos.length} vergrößern"
										class="block w-full overflow-hidden rounded-control border border-border"
									>
										<img
											{@attach blobSrc(photo.blob)}
											alt=""
											loading="lazy"
											class="aspect-4/3 w-full object-cover"
										/>
									</button>
								</li>
							{/each}
						</ul>
					{/if}
				</div>
			</div>
		</div>
	{/if}
	{#snippet actions()}
		<button type="button" onclick={() => dialog?.close()} class="flex-1 {buttonSecondary}">
			Schließen
		</button>
	{/snippet}
</ConfirmDialog>

<PhotoViewer photo={viewerPhoto} origin={viewerOrigin} onClose={() => (viewerPhoto = null)} />

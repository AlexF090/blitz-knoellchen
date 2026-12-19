<script lang="ts">
	/**
	 * Rückfrage beim Wiederherstellen: zeigt Meldungen, die in App und Sicherung abweichen, und
	 * mögliche Dubletten, und sammelt pro Meldung die Entscheidung des Nutzers.
	 */
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import SegmentedControl from '#lib/components/SegmentedControl.svelte';
	import {
		DEFAULT_CONFLICT_RESOLUTION,
		DEFAULT_DUPLICATE_RESOLUTION,
		type ConflictResolution,
		type DuplicateResolution,
		type MergeDecisions
	} from '#lib/backup/applyHistoryMerge.ts';
	import type { HistoryConflict, HistoryDuplicate } from '#lib/backup/mergeHistory.ts';
	import { formatTimestampDE } from '#lib/format/germanDate.ts';
	import type { HistoryEntry } from '#lib/history/db.ts';
	import { buttonPrimary, buttonSecondary } from '#lib/ui/buttonStyles.ts';

	interface Props {
		dialog: HTMLDialogElement | undefined;
		conflicts: HistoryConflict[];
		possibleDuplicates: HistoryDuplicate[];
		/** Entscheidungen nach „Übernehmen“, `null` nach Abbrechen, Escape oder Backdrop-Klick. */
		onDecide: (decisions: MergeDecisions | null) => void;
	}

	let { dialog = $bindable(), conflicts, possibleDuplicates, onDecide }: Props = $props();

	let conflictChoices = $state<Record<string, ConflictResolution>>({});
	let duplicateChoices = $state<Record<string, DuplicateResolution>>({});
	let decided = false;

	const describeEntry = (entry: HistoryEntry): string => {
		const plate = entry.incident?.licensePlate || entry.licensePlate;
		const sentAt = `gesendet ${formatTimestampDE(entry.timestamp)}`;
		return plate ? `${plate} · ${sentAt}` : sentAt;
	};

	const confirm = () => {
		decided = true;
		onDecide({
			conflicts: new Map(Object.entries(conflictChoices)),
			duplicates: new Map(Object.entries(duplicateChoices))
		});
		dialog?.close();
	};

	// Jedes andere Schließen (Abbrechen, Escape, Backdrop) bricht das Wiederherstellen ab.
	const handleClose = () => {
		if (!decided) onDecide(null);
	};
</script>

<ConfirmDialog
	bind:dialog
	titleId="backup-conflict-dialog-title"
	title="Sicherung abgleichen"
	desktopMaxWidthClass="sm:max-w-2xl"
	onclose={handleClose}
>
	<p class="mt-1 text-lg text-ink-muted">
		Neue Meldungen ohne Abweichung werden übernommen. Bei den folgenden Meldungen entscheidest du,
		was gilt.
	</p>

	{#if conflicts.length > 0}
		<h4 class="mt-5 text-lg font-semibold text-ink">Abweichende Meldungen</h4>
		{#each conflicts as conflict (conflict.incoming.id)}
			<!-- fieldset statt section: Die Auswahl gehört als benannte Gruppe zur Meldung, ohne pro
			     Meldung eine eigene Landmark-Region im Dialog anzulegen. -->
			<fieldset class="mt-3">
				<legend class="section-header">Abweichung {describeEntry(conflict.local)}</legend>
				<dl class="overflow-hidden rounded-group bg-surface-sunken">
					{#each conflict.differences as difference (difference.label)}
						<div class="group-row flex-col items-stretch gap-1">
							<dt class="text-base font-medium text-ink-muted">{difference.label}</dt>
							<dd class="line-clamp-4 text-base whitespace-pre-line text-ink">
								App: {difference.localValue}
							</dd>
							<dd class="line-clamp-4 text-base whitespace-pre-line text-ink">
								Sicherung: {difference.incomingValue}
							</dd>
						</div>
					{/each}
				</dl>
				<SegmentedControl
					name="conflict-{conflict.incoming.id}"
					value={conflictChoices[conflict.incoming.id] ?? DEFAULT_CONFLICT_RESOLUTION}
					options={[
						{
							value: 'keepLocal',
							label: 'App behalten',
							ariaLabel: `Stand der App behalten: ${describeEntry(conflict.local)}`
						},
						{
							value: 'useBackup',
							label: 'Sicherung',
							ariaLabel: `Stand der Sicherung übernehmen: ${describeEntry(conflict.local)}`
						}
					]}
					onChange={(value) => (conflictChoices[conflict.incoming.id] = value)}
				/>
			</fieldset>
		{/each}
	{/if}

	{#if possibleDuplicates.length > 0}
		<h4 class="mt-5 text-lg font-semibold text-ink">Mögliche Dubletten</h4>
		<p class="mt-1 text-base text-ink-muted">
			Gleiches Kennzeichen, gleicher Tattag und gleiche Tatzeit wie eine Meldung in der App, aber
			als eigene Meldung gespeichert.
		</p>
		{#each possibleDuplicates as duplicate (duplicate.incoming.id)}
			<fieldset class="mt-3">
				<legend class="section-header">
					Mögliche Dublette {describeEntry(duplicate.incoming)}
				</legend>
				<dl class="overflow-hidden rounded-group bg-surface-sunken">
					<div class="group-row flex-col items-stretch gap-1">
						<dt class="text-base font-medium text-ink-muted">In der App</dt>
						<dd class="text-base text-ink">{describeEntry(duplicate.local)}</dd>
					</div>
					<div class="group-row flex-col items-stretch gap-1">
						<dt class="text-base font-medium text-ink-muted">In der Sicherung</dt>
						<dd class="text-base text-ink">{describeEntry(duplicate.incoming)}</dd>
					</div>
				</dl>
				<SegmentedControl
					name="duplicate-{duplicate.incoming.id}"
					value={duplicateChoices[duplicate.incoming.id] ?? DEFAULT_DUPLICATE_RESOLUTION}
					options={[
						{
							value: 'skip',
							label: 'Weglassen',
							ariaLabel: `Meldung aus der Sicherung weglassen: ${describeEntry(duplicate.incoming)}`
						},
						{
							value: 'keepBoth',
							label: 'Beide behalten',
							ariaLabel: `Beide behalten: ${describeEntry(duplicate.incoming)}`
						}
					]}
					onChange={(value) => (duplicateChoices[duplicate.incoming.id] = value)}
				/>
			</fieldset>
		{/each}
	{/if}

	{#snippet actions()}
		<button type="button" onclick={() => dialog?.close()} class="flex-1 {buttonSecondary}">
			Abbrechen
		</button>
		<button type="button" onclick={confirm} class="flex-1 {buttonPrimary}">Übernehmen</button>
	{/snippet}
</ConfirmDialog>

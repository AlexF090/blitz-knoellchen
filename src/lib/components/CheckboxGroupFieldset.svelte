<script lang="ts">
	/**
	 * Eine Mehrfachauswahl als auf- und zuklappbare Checkbox-Gruppe mit Legende, Hinweis und
	 * Fehlermeldung. Zugeklappt zeigt sie die gewählten Optionen schreibgeschützt. Die Fieldset-Id
	 * ist fokussierbar, damit nach einem Validierungsfehler dorthin gesprungen wird.
	 */
	import type { Snippet } from 'svelte';
	import type { OptionIconMap } from '#lib/config/optionIcon.ts';
	import { fieldErrorBase } from '#lib/ui/inputStyles.ts';
	import { toggleId } from '#lib/validation/toggleId.ts';
	import Checkbox from './Checkbox.svelte';
	import FieldError from './FieldError.svelte';
	import CollapsibleFieldset from './CollapsibleFieldset.svelte';
	import OptionIcon from './OptionIcon.svelte';

	/** Eine auswählbare Option; Verstoßarten und Behinderungs-Optionen erfüllen beide die Form. */
	interface CheckboxOption {
		id: string;
		label: string;
	}

	interface Props {
		legend: string;
		hint?: string;
		/** Hervorgehobener Hinweis unter `hint`, z. B. eine rechtliche Einordnung der Auswahl. */
		notice?: string;
		required?: boolean;
		options: CheckboxOption[];
		selectedIds: string[];
		/** Basis für Fieldset-Id und Fehler-Id; muss zum Schlüssel in `fieldOrder.ts` passen. */
		idPrefix: string;
		error?: string;
		/** Optionales Orientierungs-Icon je Options-id. */
		icons?: OptionIconMap;
		/**
		 * Startet zugeklappt, z. B. für selten genutzte Gruppen; aufklappen bleibt möglich. Mit
		 * bereits gewählten Optionen startet die Gruppe trotzdem offen.
		 */
		initiallyCollapsed?: boolean;
		/** Optionaler Zusatz je Options-id, rechts neben dem Label (z. B. ungefähres Bußgeld). */
		optionHints?: Record<string, string>;
		/**
		 * Gesperrte Options-ids mit kurzem Grund, der statt des Zusatzes unter dem Label steht. Eine
		 * gesperrte Option lässt sich nicht anhaken, eine schon gewählte aber noch abwählen.
		 */
		disabledReasons?: Record<string, string>;
		/** Zusätzlicher Inhalt unter den Optionen im selben Abschnitt, z. B. ein Freitextfeld. */
		footer?: Snippet;
		/** Fehler im Zusatzinhalt; klappt den Abschnitt ebenso auf wie ein eigener Fehler. */
		hasFooterError?: boolean;
	}

	let {
		legend,
		hint,
		notice,
		required = false,
		options,
		selectedIds = $bindable(),
		idPrefix,
		error,
		icons = {},
		initiallyCollapsed = false,
		optionHints = {},
		disabledReasons = {},
		footer,
		hasFooterError = false
	}: Props = $props();

	const describedBy = $derived(
		[
			hint ? `${idPrefix}-hint` : undefined,
			notice ? `${idPrefix}-notice` : undefined,
			error ? `${idPrefix}-error` : undefined
		]
			.filter(Boolean)
			.join(' ') || undefined
	);

	// Eine Gruppe mit Auswahl (z. B. aus einem Entwurf) startet offen, damit ihr Inhalt und ein
	// zugehöriges Pflichtfeld erreichbar sind.
	const startsWithSelection = selectedIds.length > 0;

	const selectedOptions = $derived(options.filter((option) => selectedIds.includes(option.id)));
</script>

<CollapsibleFieldset
	{legend}
	{required}
	id={idPrefix}
	{describedBy}
	hasError={Boolean(error) || hasFooterError}
	open={!initiallyCollapsed || startsWithSelection}
	flush
>
	{#if hint}<p id="{idPrefix}-hint" class="px-4 text-base text-ink-muted">{hint}</p>{/if}
	{#if notice}<p id="{idPrefix}-notice" class="mt-1 px-4 text-base font-medium text-error-fg">
			{notice}
		</p>{/if}
	<!-- Zeilen wie in iOS-Listen: Icon links, Text und Bußgeld in der Mitte, Markierung rechts. Ab
	     xl zwei Spalten, zeilenweise gefüllt; die erste Zeile der rechten Spalte braucht dann keine
	     Haarlinie. -->
	<div class="mt-2 xl:grid xl:grid-cols-2 xl:[&>:nth-child(2)]:before:hidden">
		{#each options as option (option.id)}
			{@const icon = icons[option.id]}
			{@const disabledReason = disabledReasons[option.id]}
			{@const isSelected = selectedIds.includes(option.id)}
			{@const reasonId = `${idPrefix}-${option.id}-disabled-reason`}
			{@const isBlocked = Boolean(disabledReason) && !isSelected}
			<label
				class={[
					'group-row py-2.5 text-lg',
					isBlocked
						? 'cursor-not-allowed text-ink-muted'
						: 'cursor-pointer text-ink hover:bg-pressed active:bg-pressed'
				]}
			>
				{#if icon}<OptionIcon {icon} muted={isBlocked} />{/if}
				<span class="flex min-w-0 flex-1 flex-col">
					{option.label}
					{#if disabledReason}
						<!-- Der Grund gehört zur Beschreibung (aria-describedby), nicht zum Namen der Checkbox;
						     sonst lesen Screenreader ihn zweimal. -->
						<span id={reasonId} aria-hidden="true" class="text-base text-ink-muted">
							{disabledReason}
						</span>
					{:else if optionHints[option.id]}
						<span class="text-base text-ink-muted">{optionHints[option.id]}</span>
					{/if}
				</span>
				<!-- aria-disabled statt disabled: Die Checkbox bleibt fokussierbar, damit Screenreader den
				     Grund der Sperre über aria-describedby erreichen. -->
				<Checkbox
					checked={isSelected}
					aria-disabled={isBlocked ? 'true' : undefined}
					aria-describedby={disabledReason ? reasonId : undefined}
					onclick={(event) => {
						if (isBlocked) event.preventDefault();
					}}
					onchange={(event) =>
						(selectedIds = toggleId(selectedIds, option.id, event.currentTarget.checked))}
				/>
			</label>
		{/each}
	</div>
	{#if error}<FieldError
			id="{idPrefix}-error"
			message={error}
			class="px-4 pb-3 {fieldErrorBase}"
		/>{/if}
	{@render footer?.()}

	{#snippet summary()}
		{#if selectedOptions.length > 0}
			<ul class="flex flex-col gap-2 px-4 pt-1 pb-3 text-lg text-ink" aria-label="Ausgewählt">
				{#each selectedOptions as option (option.id)}
					{@const icon = icons[option.id]}
					<li class="flex items-center gap-2">
						{#if icon}<OptionIcon {icon} />{/if}
						{option.label}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="px-4 pt-1 pb-3 text-lg text-ink-muted">Keine Auswahl</p>
		{/if}
	{/snippet}
</CollapsibleFieldset>

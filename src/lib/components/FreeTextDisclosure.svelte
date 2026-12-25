<script lang="ts">
	/**
	 * Freitextfeld. Optional lässt es sich auf Mobile auf- und zuklappen, ab dem `sm`-Breakpoint
	 * ist es immer offen; Inhalt, Fehler oder Hinweis öffnen es auch auf Mobile. Ein Pflichtfeld,
	 * ein deaktiviertes Feld oder ein in eine Gruppe eingebettetes Feld ist immer offen: Die Pflicht
	 * bzw. der Grund der Sperre muss sichtbar sein.
	 */
	import FieldError from './FieldError.svelte';
	import RequiredMark from './RequiredMark.svelte';
	import { labelBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { ChevronDown } from '@lucide/svelte';
	import { MediaQuery } from 'svelte/reactivity';

	interface Props {
		/** Dient zugleich als `name` der Textarea und als Basis der Fehler-Id. */
		id: string;
		label: string;
		/** Optional: ohne Fallback, weil `$bindable('')` bei `undefined` aus dem Entwurf abstürzt. */
		value?: string;
		maxlength: number;
		error?: string;
		required?: boolean;
		/** Gesperrt, z. B. solange eine Voraussetzung fehlt; der Inhalt bleibt erhalten. */
		disabled?: boolean;
		/** Hinweis unter der Beschriftung, z. B. der Grund der Sperre; öffnet das Feld. */
		hint?: string;
		/** Liegt als Zeile in einer bestehenden Gruppe statt als eigene Gruppe. */
		embedded?: boolean;
	}

	let {
		id,
		label,
		value = $bindable(),
		maxlength,
		error,
		required = false,
		disabled = false,
		hint,
		embedded = false
	}: Props = $props();

	// Ohne `hint`: Der Hinweis kann beim Tippen erscheinen, und ein Wechsel zwischen den beiden
	// Darstellungen erzeugt die Textarea neu, wodurch der Fokus verloren geht.
	const alwaysOpen = $derived(required || disabled || embedded);
	const describedBy = $derived(
		[hint ? `${id}-hint` : undefined, error ? `${id}-error` : undefined]
			.filter(Boolean)
			.join(' ') || undefined
	);

	// Entspricht dem Tailwind-Breakpoint `sm`: Dort ist genug Platz, um das Feld immer zu zeigen.
	const isWideViewport = new MediaQuery('min-width: 40rem');

	const hasContent = $derived((value ?? '').trim().length > 0);

	// svelte-ignore state_referenced_locally
	let open = $state(hasContent || Boolean(error) || Boolean(hint));
	// svelte-ignore state_referenced_locally
	let hadContent = hasContent;

	// Kommt Inhalt von außen dazu (wiederhergestellter Entwurf, GPS-Notiz), öffnet sich das Feld,
	// damit der Text nicht unbemerkt eingeklappt mitgeschickt wird. Zuklappen bleibt danach möglich.
	$effect(() => {
		if (hasContent && !hadContent) open = true;
		hadContent = hasContent;
	});

	// Ein Fehler in einem eingeklappten Feld wäre unsichtbar und nicht fokussierbar.
	$effect(() => {
		if (error) open = true;
	});

	// Ein neuer Hinweis soll gelesen werden. Zuklappen bleibt danach möglich.
	$effect(() => {
		if (hint) open = true;
	});
</script>

{#snippet field()}
	<textarea
		{id}
		name={id}
		{maxlength}
		rows="5"
		aria-labelledby="{id}-label"
		{...ariaFieldProps(id, error)}
		aria-describedby={describedBy}
		{required}
		aria-required={required || undefined}
		{disabled}
		bind:value
		class="field-sizing-content max-h-80 min-h-30 w-full resize-y rounded-control border-control border-border bg-surface px-3 py-2.5 text-lg disabled:cursor-not-allowed disabled:resize-none disabled:border-dashed disabled:bg-surface-sunken disabled:text-ink-muted"
	></textarea>
	{#if error}<FieldError id="{id}-error" message={error} />{/if}
{/snippet}

{#if isWideViewport.current || alwaysOpen}
	<!-- Eingebettet trennt eine Haarlinie das Feld von den Zeilen darüber, wie zwischen Gruppenzeilen. -->
	<div
		class={embedded
			? 'relative px-4 pt-3 pb-4 before:absolute before:top-0 before:right-0 before:left-4 before:h-(--border-width-hairline) before:bg-separator'
			: 'mt-4 group-inset p-4'}
	>
		<label id="{id}-label" for={id} class={labelBase}>
			{label}{#if required}&nbsp;<RequiredMark />{/if}
		</label>
		{#if hint}<p id="{id}-hint" class="mt-1 text-base text-ink-muted">{hint}</p>{/if}
		<div class="mt-1.5">{@render field()}</div>
	</div>
{:else}
	<details bind:open class="free-text-details group mt-4 group-inset">
		<summary
			id="{id}-label"
			class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-lg font-semibold text-ink hover:bg-pressed active:bg-pressed [&::-webkit-details-marker]:hidden"
		>
			<span>{label}</span>
			<ChevronDown
				class="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
				aria-hidden="true"
			/>
		</summary>
		<div class="px-4 pb-4">
			{#if hint}<p id="{id}-hint" class="mb-1.5 text-base text-ink-muted">{hint}</p>{/if}
			{@render field()}
		</div>
	</details>
{/if}

<style>
	/* Progressive Verbesserung: Browser ohne `::details-content` klappen sofort auf und zu.
	   Dauer und Kurve entsprechen CollapsibleFieldset. */
	@media (prefers-reduced-motion: no-preference) {
		.free-text-details {
			interpolate-size: allow-keywords;
		}

		.free-text-details::details-content {
			block-size: 0;
			overflow: clip;
			transition:
				block-size 240ms cubic-bezier(0.22, 1, 0.36, 1),
				content-visibility 240ms cubic-bezier(0.22, 1, 0.36, 1) allow-discrete;
		}

		/* Beim Öffnen gilt der Übergang des Ziel-Zustands: Der Inhalt ist sofort sichtbar und
		   fokussierbar, nur die Höhe fährt auf. */
		.free-text-details[open]::details-content {
			block-size: auto;
			transition: block-size 240ms cubic-bezier(0.22, 1, 0.36, 1);
		}
	}
</style>

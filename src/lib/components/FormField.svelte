<script lang="ts">
	/**
	 * Ein beschriftetes Eingabefeld mit Pflichtstern, ARIA-Verdrahtung und Fehlermeldung.
	 * Rendert standardmäßig ein `input`; Sonderfälle liefern ihr Control per Snippet.
	 *
	 * Mit `liveValidation` zeigt das Feld seinen Zustand: Ein gültiger, abgeschlossener Wert wird
	 * grün. Vor einem Absende-Versuch erscheint ein ungültiger Wert (auch ein leeres Pflichtfeld)
	 * erst nach dem Verlassen rot; beim Fokussieren und Tippen bleibt er neutral. Nach einem
	 * Absende-Versuch, den der umgebende Bereich über `readSubmitAttempt` meldet (oder wenn `error`
	 * gesetzt ist), zeigt das Feld seinen Fehler live: Er erscheint bei einer Lücke und verschwindet
	 * bei der Korrektur. Ohne `liveValidation` gilt nur `error`, der Fehler des letzten Absendens.
	 */
	import { tick, untrack, type Snippet } from 'svelte';
	import { inputBase, inputStatus, labelBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import type { FieldControlContext } from '#lib/validation/fieldStatus.ts';
	import { resolveFieldStatus, resolveShownError } from '#lib/validation/fieldStatus.ts';
	import { nextErrorRevealed, nextVisited } from '#lib/validation/fieldVisit.ts';
	import { readSubmitAttempt } from '#lib/validation/submitAttempt.ts';
	import RequiredMark from './RequiredMark.svelte';
	import FieldError from './FieldError.svelte';
	import FieldStatusIcon from './FieldStatusIcon.svelte';

	interface Props {
		/** Dient zugleich als `name` des Eingabefelds und als Basis der Fehler-Id. */
		id: string;
		label: string;
		/** Nur für das eingebaute `input` relevant; eigene Controls binden selbst. */
		value?: string;
		type?: string;
		required?: boolean;
		/** Fehler aus dem letzten Absenden. */
		error?: string;
		/** Ergebnis der Live-Validierung für den aktuellen Wert; leer = erfüllt die Regeln. */
		liveError?: string;
		/** Schaltet Gültig-Zustand, Fehler beim Verlassen und das Zurücknehmen korrigierter Fehler ein. */
		liveValidation?: boolean;
		/** Diskrete Eingaben (Datum, Uhrzeit) gelten bei `change` als abgeschlossen, nicht erst beim Verlassen. */
		commitOnChange?: boolean;
		/**
		 * Ein Wert, der von außen erscheint (Entwurf, EXIF, GPS), gilt als abgeschlossen. Beim
		 * OCR-Kennzeichen aus, damit ein Lesefehler erst nach der Kontrolle des Nutzers grün wird.
		 */
		externalChangeCompletes?: boolean;
		list?: string;
		placeholder?: string;
		autocompleteAttr?: string;
		inputmode?: 'text' | 'numeric' | 'tel' | 'email' | 'url' | 'search' | 'decimal' | 'none';
		spellcheck?: boolean;
		onblur?: () => void;
		wrapperClass?: string;
		/**
		 * Escape-Hatch für Controls, die FormField nicht selbst abbildet (select/textarea,
		 * Sonderfälle wie licensePlate mit Cursor-Erhalt) — Label, Pflichtstern und Fehlertext
		 * kommen weiterhin von FormField, nur das Eingabeelement wird selbst gerendert.
		 */
		control?: Snippet<[FieldControlContext]>;
		/** Für zusätzliches Markup zwischen Control und Fehlermeldung (z.B. `datalist`). */
		after?: Snippet;
	}

	let {
		id,
		label,
		// Bewusst ohne Fallback: optionale Felder (z.B. VehicleEntry.endTime) bleiben bis zur
		// ersten Eingabe `undefined`, und `$bindable('')` würde bei `bind:value={vehicle.endTime}`
		// mit `props_invalid_value` abstürzen („Cannot do bind:value={undefined} when value has a
		// fallback value“).
		value = $bindable(),
		type = 'text',
		required = false,
		error,
		liveError,
		liveValidation = false,
		commitOnChange = false,
		externalChangeCompletes = true,
		list,
		placeholder,
		autocompleteAttr,
		inputmode,
		spellcheck,
		onblur,
		wrapperClass = 'min-w-0',
		control,
		after
	}: Props = $props();

	const hasText = (text: string | undefined) => (text ?? '').trim() !== '';
	const hasValue = $derived(hasText(value));

	let focused = false;
	// Ein beim Anzeigen bereits gefüllter Wert (Entwurf, Profil) gilt als abgeschlossen und ist
	// ohne Einblend-Animation sofort grün.
	let visited = $state(untrack(() => hasText(value)));
	let errorRevealed = $state(false);
	let previousValue = untrack(() => value ?? '');

	const submitAttempt = readSubmitAttempt();
	const shownError = $derived(
		liveValidation
			? resolveShownError({
					attempted: Boolean(error) || Boolean(submitAttempt?.attempted),
					liveError,
					revealedOnBlur: errorRevealed
				})
			: error
	);
	const status = $derived(
		resolveFieldStatus({
			shownError,
			passesRules: liveValidation && !liveError,
			hasValue,
			visited
		})
	);

	// Ein korrigierter Fehler verschwindet sofort; wird der Wert später wieder ungültig, bleibt das
	// Feld beim Tippen neutral, bis es erneut verlassen wird.
	$effect.pre(() => {
		const hasLiveError = Boolean(liveError);
		untrack(() => {
			errorRevealed = nextErrorRevealed(errorRevealed, 'input', hasLiveError);
		});
	});

	// Ändert sich der Wert, während das Feld nicht fokussiert ist, stammt er nicht vom Tippen.
	$effect(() => {
		const current = value ?? '';
		untrack(() => {
			if (current === previousValue) return;
			previousValue = current;
			if (focused || !externalChangeCompletes) return;
			visited = nextVisited(visited, 'externalChange', hasText(current));
		});
	});

	const handleFocus = () => {
		focused = true;
	};

	const handleBlur = () => {
		focused = false;
		visited = nextVisited(visited, 'blur', hasValue);
		// Verliert das Fenster den Fokus (z. B. Alt-Tab), feuert `blur`, ohne dass der Nutzer das Feld
		// verlassen will; ein Fehler würde sonst unerwartet erscheinen.
		if (!document.hasFocus()) return;
		errorRevealed = nextErrorRevealed(errorRevealed, 'blur', Boolean(liveError));
	};

	/** Wartet auf das Übernehmen des Werts: Bei `select` setzt das Binding ihn evtl. erst nach `change`. */
	const handleCommit = async () => {
		await tick();
		visited = nextVisited(visited, 'commit', hasValue);
		errorRevealed = nextErrorRevealed(errorRevealed, 'commit', Boolean(liveError));
	};

	const controlContext: FieldControlContext = {
		get status() {
			return status;
		},
		get shownError() {
			return shownError;
		},
		onfocus: handleFocus,
		onblur: handleBlur,
		commit: () => void handleCommit()
	};
</script>

<div class={wrapperClass}>
	<label for={id} class={labelBase}>
		{label}
		{#if required}<RequiredMark />{/if}
	</label>
	{#if control}
		{@render control(controlContext)}
	{:else}
		<div class="relative">
			<input
				{id}
				name={id}
				{type}
				{required}
				aria-required={required}
				{list}
				{placeholder}
				{inputmode}
				{spellcheck}
				autocomplete={autocompleteAttr as HTMLInputElement['autocomplete']}
				{...ariaFieldProps(id, shownError)}
				{value}
				oninput={(event) => (value = event.currentTarget.value)}
				onfocus={handleFocus}
				onchange={commitOnChange ? () => void handleCommit() : undefined}
				onblur={() => {
					handleBlur();
					onblur?.();
				}}
				class="{inputBase} {inputStatus[status]}"
			/>
			{#if liveValidation}<FieldStatusIcon visible={status === 'valid'} />{/if}
		</div>
	{/if}
	{@render after?.()}
	{#if shownError}<FieldError id="{id}-error" message={shownError} />{/if}
</div>

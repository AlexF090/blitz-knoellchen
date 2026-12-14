<script lang="ts">
	/**
	 * Markenfeld als ARIA-Combobox (APG „List Autocomplete“): Chips für häufige Marken, darunter
	 * ein Eingabefeld mit filterbarer Vorschlagsliste. Freitext bleibt erlaubt. Ersetzt das
	 * `<datalist>`, das iOS Safari nur unzuverlässig und ohne anpassbare Trefferfläche darstellt.
	 */
	import { fly } from 'svelte/transition';
	import {
		POPULAR_VEHICLE_MAKES,
		UNKNOWN_VEHICLE_MAKE,
		VEHICLE_MAKES
	} from '#lib/config/vehicleMakes.ts';
	import { transitionDuration } from '#lib/motion/reducedMotion.ts';
	import { inputBase } from '#lib/ui/inputStyles.ts';
	import { ariaFieldProps } from '#lib/validation/ariaField.ts';
	import { filterVehicleMakes } from '#lib/vehicle/filterVehicleMakes.ts';
	import FormField from './FormField.svelte';

	interface Props {
		/** Dient als Id des Eingabefelds und als Basis der Fehler-Id. */
		id: string;
		value: string;
		error?: string;
	}

	let { id, value = $bindable(), error }: Props = $props();

	const CHIP_MAKES = [...POPULAR_VEHICLE_MAKES, UNKNOWN_VEHICLE_MAKE];

	let open = $state(false);
	let activeIndex = $state(-1);
	/** Der Text, nach dem die Liste filtert; leer, solange der Nutzer nach dem Öffnen nicht tippt. */
	let filterQuery = $state('');
	/** Verhindert, dass das Blur durch einen Tap in die Liste diese vor dem Klick schließt. */
	let pointerInsideList = false;
	let containerElement: HTMLDivElement | undefined;
	let inputElement: HTMLInputElement | undefined;

	let options = $derived(filterVehicleMakes(filterQuery, VEHICLE_MAKES));
	let isListVisible = $derived(open && options.length > 0);
	let listboxId = $derived(`${id}-listbox`);
	/** Id einer Option, auf die `aria-activedescendant` zeigen kann. */
	const optionId = (index: number) => `${id}-option-${index}`;

	const closeList = () => {
		open = false;
		activeIndex = -1;
		pointerInsideList = false;
	};

	/** Öffnet die Liste mit allen Marken; gefiltert wird erst ab der nächsten Eingabe. */
	const openList = () => {
		if (open) return;
		filterQuery = '';
		activeIndex = -1;
		open = true;
	};

	const selectMake = (make: string) => {
		value = make;
		closeList();
	};

	const onInput = () => {
		filterQuery = value;
		activeIndex = -1;
		open = true;
	};

	/** Tastaturbedienung: Pfeile (umlaufend, öffnen bei Bedarf), Enter übernimmt, Escape schließt. */
	const onKeydown = (event: KeyboardEvent) => {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			openList();
			if (options.length === 0) return;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			activeIndex = (activeIndex + step + options.length) % options.length;
		} else if (event.key === 'Enter') {
			// Ohne aktive Option bleibt Enter dem Formular überlassen.
			if (!isListVisible || activeIndex < 0) return;
			event.preventDefault();
			selectMake(options[activeIndex]);
		} else if (event.key === 'Escape' && open) {
			event.preventDefault();
			closeList();
		}
	};

	/** Schließt die Liste beim Verlassen des Feldes (z. B. per Tab), nicht aber beim Tap in die Liste. */
	const onBlur = () => {
		if (pointerInsideList) return;
		closeList();
	};

	const onDocumentClick = (event: MouseEvent) => {
		if (!containerElement?.contains(event.target as Node)) closeList();
	};

	// Hält die per Pfeiltaste aktive Option im sichtbaren Bereich der scrollbaren Liste.
	$effect(() => {
		if (activeIndex < 0) return;
		document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
	});
</script>

<svelte:window onclick={onDocumentClick} />

<div bind:this={containerElement}>
	<FormField {id} label="Marke" required {error}>
		{#snippet control()}
			<div role="group" aria-label="Häufige Marken" class="mt-1 flex flex-wrap gap-2">
				{#each CHIP_MAKES as make (make)}
					<button
						type="button"
						aria-pressed={value.trim() === make}
						onclick={() => selectMake(make)}
						class="min-h-11 rounded-control border px-3 text-lg {value.trim() === make
							? 'border-primary-600 bg-primary-600 text-on-primary'
							: 'border-border bg-surface text-ink'}"
					>
						{make}
					</button>
				{/each}
			</div>
			<div class="relative">
				<input
					{id}
					name={id}
					bind:this={inputElement}
					bind:value
					role="combobox"
					aria-expanded={isListVisible}
					aria-controls={listboxId}
					aria-autocomplete="list"
					aria-activedescendant={isListVisible && activeIndex >= 0
						? optionId(activeIndex)
						: undefined}
					aria-required="true"
					required
					autocomplete="off"
					autocapitalize="words"
					spellcheck="false"
					placeholder="Marke eingeben oder wählen"
					{...ariaFieldProps(id, error)}
					onfocus={() => {
						pointerInsideList = false;
					}}
					onclick={openList}
					oninput={onInput}
					onkeydown={onKeydown}
					onblur={onBlur}
					class={inputBase}
				/>
				{#if isListVisible}
					<!-- Hover per mousemove statt mouseenter: Eine unter dem ruhenden Zeiger auftauchende Liste
					     setzt sonst ungewollt die aktive Option. Die Optionen sind per Tastatur über das Eingabefeld bedienbar (aria-activedescendant);
					     Maus und Touch wählen per Klick. -->
					<ul
						id={listboxId}
						role="listbox"
						aria-label="Markenvorschläge"
						in:fly={{ y: -4, duration: transitionDuration(150) }}
						onmousedown={(event) => event.preventDefault()}
						onpointerdown={() => (pointerInsideList = true)}
						onpointercancel={() => (pointerInsideList = false)}
						class="absolute z-10 mt-1 max-h-60 w-full overflow-y-auto overscroll-contain rounded-control border border-border bg-surface shadow-card"
					>
						{#each options as make, index (make)}
							<!-- svelte-ignore a11y_click_events_have_key_events -->
							<li
								id={optionId(index)}
								role="option"
								aria-selected={index === activeIndex}
								class="flex min-h-11 cursor-pointer items-center p-2 text-lg {index === activeIndex
									? 'bg-primary-50 text-primary-600'
									: 'text-ink'}"
								onclick={() => {
									selectMake(make);
									inputElement?.focus();
								}}
								onmousemove={() => (activeIndex = index)}
							>
								{make}
							</li>
						{/each}
					</ul>
				{/if}
			</div>
			<p class="sr-only" role="status">
				{isListVisible ? `${options.length} Vorschläge verfügbar` : ''}
			</p>
		{/snippet}
	</FormField>
</div>

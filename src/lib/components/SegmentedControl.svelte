<script lang="ts" generics="T extends string">
	/**
	 * Eine Reihe sich gegenseitig ausschließender Optionen im iOS-Stil — technisch verdeckte
	 * Radio-Buttons, damit Tastatur und Screenreader die Gruppe normal bedienen können.
	 */
	interface Option<T> {
		value: T;
		label: string;
		/** Ausführliche Beschriftung für Screenreader, z.B. mit der Bedeutung der Option. */
		ariaLabel: string;
	}

	interface Props {
		/** Gemeinsamer Radio-Gruppenname; muss pro Instanz auf der Seite eindeutig sein. */
		name: string;
		value: T;
		options: Option<T>[];
		onChange: (value: T) => void;
	}

	let { name, value, options, onChange }: Props = $props();
</script>

<!-- Die gewählte Option trägt neben Farbe und Fläche eine 2-px-Kontur, damit der Zustand auch ohne
     Farbwahrnehmung erkennbar ist (SC 1.4.1). -->
<div
	class="mt-1.5 flex w-full gap-1 rounded-group border-[1.5px] border-border bg-surface-sunken p-1"
>
	{#each options as option (option.value)}
		<label
			class="relative grid min-h-11 flex-1 cursor-pointer place-items-center rounded-[calc(var(--radius-group)-0.25rem)] border-2
			border-transparent px-3 text-center text-lg font-medium text-ink-muted transition-colors
			has-checked:border-primary-600 has-checked:bg-surface has-checked:font-bold
			has-checked:text-primary-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2
			has-focus-visible:outline-primary-600 motion-reduce:transition-none"
		>
			<input
				type="radio"
				{name}
				aria-label={option.ariaLabel}
				checked={value === option.value}
				onchange={() => onChange(option.value)}
				class="absolute inset-0 size-full cursor-pointer opacity-0"
			/>
			{option.label}
		</label>
	{/each}
</div>

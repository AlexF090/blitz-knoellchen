import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { POPULAR_VEHICLE_MAKES, UNKNOWN_VEHICLE_MAKE } from '#lib/config/vehicleMakes.ts';
import MakeCombobox from './MakeCombobox.svelte';

// `bind:value` braucht ein reaktives Objekt, damit Eingaben der Komponente zurückgespiegelt werden.
const renderCombobox = async (initialValue = '', error?: string) => {
	const state = $state({ value: initialValue });
	await render(MakeCombobox, {
		get value() {
			return state.value;
		},
		set value(next: string) {
			state.value = next;
		},
		id: 'make-test',
		error
	});
	return state;
};

const getOptionLabels = () =>
	Array.from(document.querySelectorAll('#make-test-listbox [role="option"]')).map((option) =>
		option.textContent?.trim()
	);

const input = () => page.getByRole('combobox', { name: /Marke/ });

describe('MakeCombobox', () => {
	it('verdrahtet Label, Pflichtstern und Combobox-Attribute', async () => {
		await renderCombobox();

		await expect.element(input()).toHaveAttribute('id', 'make-test');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
		await expect.element(input()).toHaveAttribute('aria-autocomplete', 'list');
		await expect.element(input()).toHaveAttribute('aria-controls', 'make-test-listbox');
		await expect.element(page.getByText('*')).toBeInTheDocument();
	});

	it('verknüpft die Fehlermeldung über aria-describedby', async () => {
		await renderCombobox('', 'Bitte Marke wählen (oder „Unbekannt“).');

		await expect.element(input()).toHaveAttribute('aria-invalid', 'true');
		await expect.element(input()).toHaveAttribute('aria-describedby', 'make-test-error');
		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Bitte Marke wählen (oder „Unbekannt“).');
	});

	it('zeigt Chips für häufige Marken und „Unbekannt“ und setzt den Wert per Klick', async () => {
		const state = await renderCombobox();

		for (const make of [...POPULAR_VEHICLE_MAKES, UNKNOWN_VEHICLE_MAKE]) {
			await expect.element(page.getByRole('button', { name: make, exact: true })).toBeVisible();
		}

		await userEvent.click(page.getByRole('button', { name: 'BMW', exact: true }));
		expect(state.value).toBe('BMW');
		await expect
			.element(page.getByRole('button', { name: 'BMW', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: 'Audi', exact: true }))
			.toHaveAttribute('aria-pressed', 'false');
	});

	it('filtert beim Tippen, ohne Akzente zu beachten, und übernimmt per Klick', async () => {
		const state = await renderCombobox();

		await userEvent.fill(input(), 'skod');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'true');
		expect(getOptionLabels()).toEqual(['Skoda']);

		await userEvent.click(page.getByRole('option', { name: 'Skoda' }));
		expect(state.value).toBe('Skoda');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
	});

	it('bedient die Liste per Tastatur: Pfeile, Enter, Escape', async () => {
		const state = await renderCombobox();

		await userEvent.click(input());
		await userEvent.keyboard('{ArrowDown}');
		const firstOption = document.getElementById('make-test-option-0');
		await expect.element(input()).toHaveAttribute('aria-activedescendant', 'make-test-option-0');
		expect(firstOption?.getAttribute('aria-selected')).toBe('true');

		await userEvent.keyboard('{ArrowUp}');
		const lastIndex = getOptionLabels().length - 1;
		await expect
			.element(input())
			.toHaveAttribute('aria-activedescendant', `make-test-option-${lastIndex}`);

		await userEvent.keyboard('{ArrowDown}{Enter}');
		// Von der letzten Option umläuft ArrowDown zur ersten.
		expect(state.value).toBe('Alfa Romeo');

		await userEvent.keyboard('{ArrowDown}');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
		expect(state.value).toBe('Alfa Romeo');
	});

	it('wählt mit ArrowUp als erster Taste die letzte, mit ArrowDown die erste Option', async () => {
		await renderCombobox();

		await userEvent.click(input());
		await userEvent.keyboard('{ArrowUp}');
		const lastIndex = getOptionLabels().length - 1;
		await expect
			.element(input())
			.toHaveAttribute('aria-activedescendant', `make-test-option-${lastIndex}`);

		await userEvent.keyboard('{Escape}');
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(input()).toHaveAttribute('aria-activedescendant', 'make-test-option-0');
	});

	it('hebt den gewählten Chip mit Akzentkontur und Akzentschrift hervor', async () => {
		await renderCombobox('BMW');

		const chip = page.getByRole('button', { name: 'BMW', exact: true });
		await expect.element(chip).toHaveAttribute('aria-pressed', 'true');
		expect(chip.element().className).toContain('border-primary-600');
		expect(chip.element().className).toContain('text-primary-600');
		const other = page.getByRole('button', { name: 'Audi', exact: true });
		expect(other.element().className).toContain('border-border');
	});

	it('lässt Freitext zu und zeigt bei fehlenden Treffern keine Liste', async () => {
		const state = await renderCombobox();

		await userEvent.fill(input(), 'Trabant');
		expect(state.value).toBe('Trabant');
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
		expect(document.getElementById('make-test-listbox')).toBeNull();
	});

	it('schließt die Liste beim Verlassen des Feldes per Tab', async () => {
		await renderCombobox();

		await userEvent.click(input());
		await expect.element(input()).toHaveAttribute('aria-expanded', 'true');
		await userEvent.tab();
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
	});

	it('hält die Liste beim Tap hinein offen, schließt sie aber nach abgebrochenem Tap beim Verlassen', async () => {
		await renderCombobox();
		const list = () => document.querySelector('#make-test-listbox');

		await userEvent.click(input());
		list()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await userEvent.tab();
		await expect.element(input()).toHaveAttribute('aria-expanded', 'true');

		await userEvent.click(input());
		list()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		list()?.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
		await userEvent.tab();
		await expect.element(input()).toHaveAttribute('aria-expanded', 'false');
	});

	it('zeigt beim erneuten Öffnen mit gesetztem Wert wieder alle Marken', async () => {
		await renderCombobox('Volvo');

		await userEvent.click(input());
		expect(getOptionLabels().length).toBeGreaterThan(10);
	});
});

describe('MakeCombobox Gültig-Zustand', () => {
	const hasCheck = () => document.querySelector('[data-field-status-check]') !== null;

	const renderLiveCombobox = async () => {
		const state = $state({ value: '' });
		await render(MakeCombobox, {
			id: 'make-test',
			liveValidation: true,
			get value() {
				return state.value;
			},
			set value(next: string) {
				state.value = next;
			},
			get liveError() {
				return state.value.trim() ? undefined : 'Bitte Marke wählen.';
			}
		});
		return state;
	};

	it('zeigt den Haken sofort nach dem Tippen auf einen Chip', async () => {
		await renderLiveCombobox();

		await userEvent.click(page.getByRole('button', { name: POPULAR_VEHICLE_MAKES[0] }));

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
	});

	it('zeigt den Haken sofort nach „Unbekannt“', async () => {
		await renderLiveCombobox();

		await userEvent.click(page.getByRole('button', { name: UNKNOWN_VEHICLE_MAKE }));

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
	});

	it('zeigt den Haken bei Freitext erst nach dem Verlassen', async () => {
		await renderLiveCombobox();

		await userEvent.fill(input(), 'Zündapp');
		expect(hasCheck()).toBe(false);
		await userEvent.tab();

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
	});
});

import { Bike } from '@lucide/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ImpactOption } from '#lib/config/impactOptions.ts';
import CheckboxGroupFieldset from './CheckboxGroupFieldset.svelte';

const options: ImpactOption[] = [
	{ id: 'a', label: 'Option A', emailText: 'a' },
	{ id: 'b', label: 'Option B', emailText: 'b' }
];

const baseProps = () => ({
	legend: 'Auswahl',
	hint: 'Optional (Mehrfachauswahl möglich)',
	options,
	selectedIds: [] as string[],
	idPrefix: 'testIds-vehicle-1'
});

describe('CheckboxGroupFieldset', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('rendert eine Gruppe mit Legende und beschrifteten Checkboxen', async () => {
		await render(CheckboxGroupFieldset, baseProps());

		await expect.element(page.getByRole('group', { name: 'Auswahl' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Option A')).not.toBeChecked();
		await expect.element(page.getByText('Optional (Mehrfachauswahl möglich)')).toBeInTheDocument();
	});

	it('markiert vorausgewählte ids als angehakt', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), selectedIds: ['b'] });

		await expect.element(page.getByLabelText('Option B')).toBeChecked();
		await expect.element(page.getByLabelText('Option A')).not.toBeChecked();
	});

	it('wählt per Klick aus und wieder ab', async () => {
		await render(CheckboxGroupFieldset, baseProps());
		const checkbox = page.getByLabelText('Option A');

		await userEvent.click(checkbox);
		await expect.element(checkbox).toBeChecked();

		await userEvent.click(checkbox);
		await expect.element(checkbox).not.toBeChecked();
	});

	it('zeigt den Hinweis und verknüpft ihn per aria-describedby mit der Gruppe', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), notice: 'Nur bei konkreter Gefahr.' });

		await expect.element(page.getByText('Nur bei konkreter Gefahr.')).toBeInTheDocument();
		await expect
			.element(page.getByRole('group', { name: 'Auswahl' }))
			.toHaveAttribute('aria-describedby', 'testIds-vehicle-1-hint testIds-vehicle-1-notice');
	});

	it('verknüpft die Fehlermeldung per aria-describedby mit der Gruppe', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), error: 'Unbekannte Angabe.' });

		const group = page.getByRole('group', { name: 'Auswahl' });
		await expect
			.element(group)
			.toHaveAttribute('aria-describedby', 'testIds-vehicle-1-hint testIds-vehicle-1-error');
		await expect.element(page.getByRole('alert')).toHaveTextContent('Unbekannte Angabe.');
	});

	it('verknüpft den Hinweis per aria-describedby mit der Gruppe', async () => {
		await render(CheckboxGroupFieldset, baseProps());

		const group = page.getByRole('group', { name: 'Auswahl' });
		await expect.element(group).toHaveAttribute('aria-describedby', 'testIds-vehicle-1-hint');
	});

	it('verknüpft Hinweis und Fehlermeldung gemeinsam mit der Gruppe', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), error: 'Unbekannte Angabe.' });

		const group = page.getByRole('group', { name: 'Auswahl' });
		await expect
			.element(group)
			.toHaveAttribute('aria-describedby', 'testIds-vehicle-1-hint testIds-vehicle-1-error');
	});

	it('setzt ohne Hinweis und Fehler kein aria-describedby', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), hint: undefined });

		const group = page.getByRole('group', { name: 'Auswahl' });
		await expect.element(group).not.toHaveAttribute('aria-describedby');
	});

	it('ist über die Fieldset-Id fokussierbar', async () => {
		const screen = await render(CheckboxGroupFieldset, baseProps());
		const fieldset = screen.container.querySelector('#testIds-vehicle-1') as HTMLElement;

		fieldset.focus();

		expect(document.activeElement).toBe(fieldset);
	});

	it('zeigt Icons nur für Optionen mit Eintrag, ohne den zugänglichen Namen zu ändern', async () => {
		const { container } = await render(CheckboxGroupFieldset, {
			...baseProps(),
			icons: { a: { kind: 'symbol', component: Bike } }
		});

		await expect.element(page.getByRole('checkbox', { name: 'Option A' })).toBeInTheDocument();
		const labels = container.querySelectorAll('label');
		// Das Häkchen der Checkbox ist selbst ein SVG; die Option-Icon-Hülle gibt es nur mit Eintrag.
		expect(labels[0].querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
		expect(labels[1].querySelector('span[aria-hidden="true"] svg')).toBeNull();
	});

	it('zeigt zugeklappt die Auswahl schreibgeschützt und klappt per Legende wieder auf', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), selectedIds: ['b'] });
		const toggle = page.getByRole('button', { name: 'Auswahl' });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');

		await userEvent.click(toggle);

		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('list', { name: 'Ausgewählt' }))
			.toHaveTextContent('Option B');

		await userEvent.click(toggle);

		await expect.element(page.getByLabelText('Option B')).toBeChecked();
	});

	it('startet mit initiallyCollapsed zugeklappt und lässt sich aufklappen', async () => {
		await render(CheckboxGroupFieldset, { ...baseProps(), initiallyCollapsed: true });
		const toggle = page.getByRole('button', { name: 'Auswahl' });

		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByText('Keine Auswahl')).toBeInTheDocument();

		await userEvent.click(toggle);
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByLabelText('Option A')).toBeInTheDocument();
	});

	it('startet trotz initiallyCollapsed offen, wenn schon etwas ausgewählt ist', async () => {
		await render(CheckboxGroupFieldset, {
			...baseProps(),
			selectedIds: ['a'],
			initiallyCollapsed: true
		});

		await expect
			.element(page.getByRole('button', { name: 'Auswahl' }))
			.toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByLabelText('Option A')).toBeChecked();
	});

	it('rendert den footer in der Gruppe und öffnet sie bei dessen Fehler', async () => {
		await render(CheckboxGroupFieldset, {
			...baseProps(),
			initiallyCollapsed: true,
			hasFooterError: true,
			footer: createRawSnippet(() => ({ render: () => '<p>Fußzeile</p>' }))
		});

		await expect
			.element(page.getByRole('button', { name: 'Auswahl' }))
			.toHaveAttribute('aria-expanded', 'true');
		await expect
			.element(page.getByRole('group', { name: 'Auswahl' }).getByText('Fußzeile'))
			.toBeInTheDocument();
	});

	it('nennt zugeklappt ohne Auswahl „Keine Auswahl“', async () => {
		await render(CheckboxGroupFieldset, baseProps());

		await userEvent.click(page.getByRole('button', { name: 'Auswahl' }));

		await expect.element(page.getByText('Keine Auswahl')).toBeInTheDocument();
	});

	it('klappt bei einem Fehler auf', async () => {
		const props = $state({ ...baseProps(), error: undefined as string | undefined });
		await render(CheckboxGroupFieldset, props);
		await userEvent.click(page.getByRole('button', { name: 'Auswahl' }));
		await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();

		props.error = 'Bitte auswählen.';

		await expect.element(page.getByLabelText('Option A')).toBeInTheDocument();
		await expect.element(page.getByText('Bitte auswählen.')).toBeInTheDocument();
	});

	it('animiert das Auf- und Zuklappen', async () => {
		await render(CheckboxGroupFieldset, baseProps());
		const content = document.getElementById(
			page
				.getByRole('button', { name: /^Auswahl/ })
				.element()
				.getAttribute('aria-controls') ?? ''
		);

		await userEvent.click(page.getByRole('button', { name: /^Auswahl/ }));

		expect(content?.getAnimations()).toHaveLength(1);
	});

	it('klappt bei reduzierter Bewegung ohne Animation', async () => {
		vi.stubGlobal(
			'matchMedia',
			vi.fn((query: string) => ({
				matches: query.includes('prefers-reduced-motion'),
				media: query,
				onchange: null,
				addListener: vi.fn(),
				removeListener: vi.fn(),
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
				dispatchEvent: vi.fn()
			}))
		);
		await render(CheckboxGroupFieldset, baseProps());
		const content = document.getElementById(
			page
				.getByRole('button', { name: /^Auswahl/ })
				.element()
				.getAttribute('aria-controls') ?? ''
		);

		await userEvent.click(page.getByRole('button', { name: /^Auswahl/ }));

		await expect.element(page.getByText('Keine Auswahl')).toBeVisible();
		expect(content?.getAnimations()).toHaveLength(0);
	});

	it('sperrt eine Option mit Grund, lässt eine schon gewählte aber abwählen', async () => {
		const props = $state({
			...baseProps(),
			selectedIds: ['b'],
			disabledReasons: { a: 'Schon abgedeckt.', b: 'Schon abgedeckt.' }
		});
		await render(CheckboxGroupFieldset, props);
		const optionA = page.getByRole('checkbox', { name: 'Option A' });
		const optionB = page.getByRole('checkbox', { name: 'Option B' });

		await expect.element(optionA).toHaveAttribute('aria-disabled', 'true');
		await expect.element(optionA).toHaveAccessibleDescription('Schon abgedeckt.');

		// force: Playwright klickt aria-disabled-Elemente sonst nicht, der Browser lässt es aber zu.
		await userEvent.click(optionA, { force: true });
		await expect.element(optionA).not.toBeChecked();
		expect(props.selectedIds).toEqual(['b']);

		// Auch das Label gilt Playwright über die Checkbox als gesperrt.
		await userEvent.click(page.getByText('Option A'), { force: true });
		await expect.element(optionA).not.toBeChecked();
		expect(props.selectedIds).toEqual(['b']);

		await expect.element(optionB).not.toHaveAttribute('aria-disabled');
		await expect.element(optionB).toHaveAccessibleDescription('Schon abgedeckt.');
		await userEvent.click(optionB);
		await expect.element(optionB).not.toBeChecked();
		expect(props.selectedIds).toEqual([]);
	});
});

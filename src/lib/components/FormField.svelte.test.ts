import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { SUBMIT_ATTEMPT_KEY } from '#lib/validation/submitAttempt.ts';
import FormField from './FormField.svelte';

describe('FormField', () => {
	it('rendert Label ohne Pflichtstern, wenn nicht required', async () => {
		await render(FormField, { id: 'name', label: 'Name' });

		await expect.element(page.getByText('Name')).toBeInTheDocument();
		const label = document.querySelector('label');
		expect(label?.textContent).not.toContain('*');
	});

	it('rendert Label mit Pflichtstern, wenn required', async () => {
		await render(FormField, { id: 'name', label: 'Name', required: true });

		const label = document.querySelector('label');
		expect(label?.textContent).toContain('*');
	});

	it('rendert keine Fehlermeldung ohne error-Prop', async () => {
		await render(FormField, { id: 'name', label: 'Name' });

		expect(document.querySelector('[role="alert"]')).toBeNull();
	});

	it('rendert die Fehlermeldung, wenn error gesetzt ist', async () => {
		await render(FormField, { id: 'name', label: 'Name', error: 'Pflichtfeld' });

		const alert = page.getByRole('alert');
		await expect.element(alert).toBeInTheDocument();
		await expect.element(alert).toHaveTextContent('Pflichtfeld');
	});

	it('aktualisiert den bindable value bei Eingabe', async () => {
		await render(FormField, { id: 'name', label: 'Name', value: '' });

		const input = document.querySelector('input') as HTMLInputElement;
		await userEvent.fill(input, 'Max');

		expect(input.value).toBe('Max');
	});

	it('rendert das control-Snippet statt des Standard-Inputs', async () => {
		const control = createRawSnippet(() => ({
			render: () => `<textarea data-testid="custom-control"></textarea>`
		}));

		await render(FormField, { id: 'name', label: 'Name', control });

		expect(document.querySelector('input')).toBeNull();
		expect(document.querySelector('[data-testid="custom-control"]')).not.toBeNull();
	});

	it('nutzt den Leerstring-Fallback für die Fehler-<p>-ID bei fehlender id (zur Laufzeit)', async () => {
		// id ist laut Typ ein Pflichtfeld; Svelte kompiliert die abgeleitete Attribut-ID
		// (`id="{id}-error"`) dennoch mit einem `?? ''`-Fallback. Nur ein zur Laufzeit fehlendes id
		// (hier bewusst per null erzwungen, umgeht Svelte's Default-Handling für undefined) deckt
		// diesen Fallback-Zweig ab.
		await render(FormField, {
			id: null as unknown as string,
			label: 'Name',
			error: 'Pflichtfeld'
		});

		const alert = document.querySelector('[role="alert"]');
		expect(alert?.id).toBe('-error');
	});

	describe('Fehler beim Verlassen des Felds', () => {
		it('zeigt den Fehler nach dem Verlassen des Felds innerhalb der Seite', async () => {
			await render(FormField, {
				id: 'name',
				label: 'Name',
				required: true,
				liveValidation: true,
				liveError: 'Pflichtfeld'
			});

			const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);

			try {
				const input = document.querySelector('input')!;
				input.dispatchEvent(new FocusEvent('focus'));
				expect(document.querySelector('[role="alert"]')).toBeNull();
				input.dispatchEvent(new FocusEvent('blur'));

				await expect.element(page.getByRole('alert')).toHaveTextContent('Pflichtfeld');
			} finally {
				hasFocus.mockRestore();
			}
		});

		it('zeigt den Fehler nicht, wenn das Fenster den Fokus verliert', async () => {
			await render(FormField, {
				id: 'name',
				label: 'Name',
				required: true,
				liveValidation: true,
				liveError: 'Pflichtfeld'
			});
			const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);

			try {
				const input = document.querySelector('input')!;
				input.dispatchEvent(new FocusEvent('focus'));
				input.dispatchEvent(new FocusEvent('blur'));

				await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
			} finally {
				hasFocus.mockRestore();
			}
		});
	});

	describe('Gültig-Zustand', () => {
		const MINIMUM_LENGTH_ERROR = 'Mindestens 5 Zeichen.';
		const hasCheck = () => document.querySelector('[data-field-status-check]') !== null;
		const input = () => document.querySelector('input') as HTMLInputElement;

		const renderLiveField = async (initialValue = '', error?: string) => {
			const state = $state({ value: initialValue });
			await render(FormField, {
				id: 'code',
				label: 'Code',
				liveValidation: true,
				error,
				get value() {
					return state.value;
				},
				set value(next: string) {
					state.value = next;
				},
				get liveError() {
					return state.value.trim().length >= 5 ? undefined : MINIMUM_LENGTH_ERROR;
				}
			});
			return state;
		};

		it('zeigt beim Tippen weder Haken noch Fehler', async () => {
			await renderLiveField();

			await userEvent.fill(input(), 'abcde');
			expect(hasCheck()).toBe(false);

			await userEvent.fill(input(), 'ab');
			expect(hasCheck()).toBe(false);
			expect(document.querySelector('[role="alert"]')).toBeNull();
		});

		it('zeigt nach dem Verlassen mit gültigem Wert einen dekorativen Haken', async () => {
			await renderLiveField();

			await userEvent.fill(input(), 'abcde');
			await userEvent.tab();

			await vi.waitFor(() => expect(hasCheck()).toBe(true));
			expect(document.querySelector('[data-field-status-check]')?.getAttribute('aria-hidden')).toBe(
				'true'
			);
			expect(input().getAttribute('aria-invalid')).toBe('false');
			expect(document.querySelector('[role="status"], [aria-live]')).toBeNull();
		});

		it('wertet nach dem Abschließen live neu aus: ungültig wird neutral, nicht rot', async () => {
			await renderLiveField();
			await userEvent.fill(input(), 'abcde');
			await userEvent.tab();
			await vi.waitFor(() => expect(hasCheck()).toBe(true));

			await userEvent.fill(input(), 'ab');

			await vi.waitFor(() => expect(hasCheck()).toBe(false));
			expect(document.querySelector('[role="alert"]')).toBeNull();
			expect(input().getAttribute('aria-invalid')).toBe('false');
		});

		it('zeigt einen ungültigen Wert nach dem Verlassen rot und nimmt den Fehler bei Korrektur sofort zurück', async () => {
			await renderLiveField();

			await userEvent.fill(input(), 'ab');
			await userEvent.tab();

			await expect.element(page.getByRole('alert')).toHaveTextContent(MINIMUM_LENGTH_ERROR);
			expect(input().getAttribute('aria-invalid')).toBe('true');
			expect(input().className).toContain('border-error-fg');
			expect(hasCheck()).toBe(false);

			await userEvent.fill(input(), 'abcde');

			await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).toBeNull());
			expect(input().getAttribute('aria-invalid')).toBe('false');
		});

		it('zeigt beim Fokussieren eines leeren Feldes keinen Fehler', async () => {
			await renderLiveField();

			input().focus();

			expect(document.querySelector('[role="alert"]')).toBeNull();
			expect(input().getAttribute('aria-invalid')).toBe('false');
		});

		it('zeigt einen leeren Wert nach dem Verlassen rot und nicht grün', async () => {
			await renderLiveField();

			input().focus();
			await userEvent.tab();

			await expect.element(page.getByRole('alert')).toHaveTextContent(MINIMUM_LENGTH_ERROR);
			expect(input().getAttribute('aria-invalid')).toBe('true');
			expect(hasCheck()).toBe(false);
		});

		it('zeigt einen bereits gültigen Startwert sofort mit Haken', async () => {
			await renderLiveField('abcdef');

			expect(hasCheck()).toBe(true);
			expect(input().className).toContain('border-success-indicator');
		});

		it('schließt einen von außen gesetzten Wert ab, solange das Feld nicht fokussiert ist', async () => {
			const state = await renderLiveField();

			state.value = 'abcdef';

			await vi.waitFor(() => expect(hasCheck()).toBe(true));
		});

		it('schließt einen von außen gesetzten Wert nicht ab, wenn externalChangeCompletes aus ist', async () => {
			const state = $state({ value: '' });
			await render(FormField, {
				id: 'code',
				label: 'Code',
				liveValidation: true,
				externalChangeCompletes: false,
				get value() {
					return state.value;
				},
				set value(next: string) {
					state.value = next;
				}
			});

			state.value = 'abcdef';
			await Promise.resolve();
			expect(hasCheck()).toBe(false);

			input().focus();
			await userEvent.tab();
			await vi.waitFor(() => expect(hasCheck()).toBe(true));
		});

		it('zeigt einen Absende-Fehler mit dem aktuellen Text der Live-Validierung', async () => {
			await renderLiveField('ab', 'Pflichtfeld');

			await expect.element(page.getByRole('alert')).toHaveTextContent(MINIMUM_LENGTH_ERROR);
		});

		it('blendet einen Absende-Fehler aus, sobald der Wert die Regel erfüllt', async () => {
			await renderLiveField('ab', 'Pflichtfeld');

			await userEvent.fill(input(), 'abcde');

			await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).toBeNull());
		});

		it('schließt bei commitOnChange schon mit dem change-Ereignis ab', async () => {
			await render(FormField, {
				id: 'day',
				label: 'Tag',
				type: 'date',
				liveValidation: true,
				commitOnChange: true,
				value: ''
			});

			const field = input();
			field.focus();
			await userEvent.fill(field, '2024-01-05');

			await vi.waitFor(() => expect(hasCheck()).toBe(true));
		});

		it('zeigt ohne liveValidation weder Haken noch Live-Fehler', async () => {
			await render(FormField, { id: 'plain', label: 'Plain', value: 'x' });

			expect(hasCheck()).toBe(false);
			expect(document.querySelector('[data-field-status-check]')).toBeNull();
		});
	});

	describe('Absende-Versuch aus dem Context', () => {
		const attemptContext = (attempted: boolean) => new Map([[SUBMIT_ATTEMPT_KEY, { attempted }]]);

		it('zeigt den Live-Fehler nach dem Versuch ohne Berührung des Felds', async () => {
			await render(FormField, {
				props: {
					id: 'name',
					label: 'Name',
					liveValidation: true,
					liveError: 'Name fehlt.',
					value: ''
				},
				context: attemptContext(true)
			});

			await expect.element(page.getByRole('alert')).toMatchTextContent('Name fehlt.');
		});

		it('zeigt den Live-Fehler ohne Versuch nicht', async () => {
			await render(FormField, {
				props: {
					id: 'name',
					label: 'Name',
					liveValidation: true,
					liveError: 'Name fehlt.',
					value: ''
				},
				context: attemptContext(false)
			});

			expect(document.querySelector('[role="alert"]')).toBeNull();
		});

		it('nimmt den Live-Fehler nach dem Versuch zurück, sobald er behoben ist', async () => {
			const view = await render(FormField, {
				props: {
					id: 'name',
					label: 'Name',
					liveValidation: true,
					liveError: 'Name fehlt.',
					value: ''
				},
				context: attemptContext(true)
			});
			await expect.element(page.getByRole('alert')).toBeInTheDocument();

			await view.rerender({ liveError: undefined, value: 'Erika' });

			await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		});
	});
});

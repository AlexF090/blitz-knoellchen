import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { REQUIRED_MESSAGES } from '#lib/validation/formSchema.ts';
import FieldError from './FieldError.svelte';

describe('FieldError', () => {
	it('zeigt bei fehlender Pflichtangabe nur „erforderlich“ und liest die volle Meldung vor', async () => {
		await render(FieldError, { id: 'firstName-error', message: REQUIRED_MESSAGES.firstName });

		const alert = page.getByRole('alert');
		await expect.element(alert).toHaveAttribute('id', 'firstName-error');
		const visible = alert.element().querySelector('[aria-hidden="true"]');
		const spoken = alert.element().querySelector('.sr-only');
		expect(visible?.textContent).toBe('erforderlich');
		expect(spoken?.textContent).toBe('Vorname ist erforderlich.');
	});

	it('zeigt andere Fehler vollständig', async () => {
		await render(FieldError, { message: 'Postleitzahl muss aus 5 Ziffern bestehen.' });

		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('Postleitzahl muss aus 5 Ziffern bestehen.');
		expect(page.getByRole('alert').element().querySelector('[aria-hidden="true"]')).toBeNull();
	});
});

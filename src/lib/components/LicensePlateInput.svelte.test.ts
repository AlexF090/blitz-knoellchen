import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import LicensePlateInput from './LicensePlateInput.svelte';

const renderInput = async (
	props: { country?: string; error?: string; onblur?: () => void } = {}
) => {
	const state = $state({ value: '' });
	await render(LicensePlateInput, {
		id: 'plate',
		country: props.country ?? 'D',
		error: props.error,
		onblur: props.onblur,
		get value() {
			return state.value;
		},
		set value(next: string) {
			state.value = next;
		}
	});
	return state;
};

describe('LicensePlateInput', () => {
	it('beschriftet das Feld sichtbar als Pflichtfeld', async () => {
		await renderInput();

		await expect.element(page.getByLabelText('Kennzeichen')).toBeRequired();
	});

	it('schreibt live groß und normalisiert beim Verlassen', async () => {
		const onblur = vi.fn();
		const state = await renderInput({ onblur });

		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'k ab 1234');
		expect(state.value).toBe('K AB 1234');
		await userEvent.tab();

		expect(state.value).toBe('K-AB1234');
		expect(onblur).toHaveBeenCalledTimes(1);
	});

	it('lässt ausländische Kennzeichen beim Verlassen unverändert', async () => {
		const state = await renderInput({ country: 'NL' });

		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'ab-123-c');
		await userEvent.tab();

		expect(state.value).toBe('AB-123-C');
	});

	it('zeigt die Fehlermeldung und verknüpft sie mit dem Feld', async () => {
		await renderInput({ error: 'Bitte Kennzeichen angeben.' });

		await expect.element(page.getByRole('alert')).toHaveTextContent('Bitte Kennzeichen angeben.');
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInvalid();
	});
});

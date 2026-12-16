import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import { validateVehicleFields } from '#lib/validation/formSchema.ts';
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

		await expect.element(page.getByRole('alert')).toMatchTextContent('Bitte Kennzeichen angeben.');
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInvalid();
	});
});

describe('LicensePlateInput Gültig-Zustand', () => {
	const hasCheck = () => document.querySelector('[data-field-status-check]') !== null;

	const renderLiveInput = async (country = 'D', initialValue = '') => {
		const state = $state({ value: initialValue });
		await render(LicensePlateInput, {
			id: 'plate',
			country,
			liveValidation: true,
			get value() {
				return state.value;
			},
			set value(next: string) {
				state.value = next;
			},
			get liveError() {
				return validateVehicleFields({
					...createEmptyVehicle('plate-test'),
					licensePlate: state.value,
					licensePlateCountry: country
				}).licensePlate;
			}
		});
		return state;
	};

	it('normalisiert beim Verlassen und zeigt danach den Haken am normalisierten Wert', async () => {
		const state = await renderLiveInput();

		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'k ab 1234');
		expect(hasCheck()).toBe(false);
		await userEvent.tab();

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
		expect(state.value).toBe('K-AB1234');
	});

	it('zeigt ein ungültiges deutsches Kennzeichen nach dem Verlassen rot statt grün', async () => {
		await renderLiveInput();

		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'K-1234');
		await userEvent.tab();

		await expect.element(page.getByRole('alert')).toMatchTextContent('Kennzeichen wirkt ungültig');
		expect(hasCheck()).toBe(false);
	});

	it('akzeptiert mit ausländischem Länderkennzeichen jeden nicht leeren Wert', async () => {
		await renderLiveInput('NL');

		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'xyz');
		await userEvent.tab();

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
	});

	it('färbt einen von außen (OCR) gesetzten Wert erst nach Fokus und Verlassen grün', async () => {
		const state = await renderLiveInput();

		state.value = 'K-AB1234';
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(hasCheck()).toBe(false);

		(document.getElementById('plate') as HTMLInputElement).focus();
		await userEvent.tab();

		await vi.waitFor(() => expect(hasCheck()).toBe(true));
	});

	it('zeigt einen beim Anzeigen bereits gültigen Wert sofort grün', async () => {
		await renderLiveInput('D', 'K-AB1234');

		expect(hasCheck()).toBe(true);
	});
});

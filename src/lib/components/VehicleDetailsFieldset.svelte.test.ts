import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { VEHICLE_MAKES } from '#lib/config/vehicleMakes.ts';
import { VEHICLE_TYPES } from '#lib/config/vehicleTypes.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { validateVehicleFields } from '#lib/validation/formSchema.ts';
import { submitAttemptContext } from '#lib/validation/submitAttempt.ts';
import type { PreviousReport } from '#lib/history/previousReport.ts';
import VehicleDetailsFieldset from './VehicleDetailsFieldset.svelte';

// Die Fahrzeugfelder sind `bind:value`-gebunden — nur ein reaktives Objekt spiegelt die von der
// Komponente geschriebenen Werte zurück in die Eingabefelder.
const makeVehicle = (id: string, overrides: Partial<VehicleEntry> = {}): VehicleEntry => {
	const vehicle = $state({ ...createEmptyVehicle(id), ...overrides });
	return vehicle;
};

describe('VehicleDetailsFieldset Aufklappen bei Live-Fehlern', () => {
	const toggle = () => page.getByRole('button', { name: /^Fahrzeug/ });
	const makeValidVehicle = (id: string) =>
		makeVehicle(id, {
			licensePlate: 'K-AB1234',
			vehicleType: VEHICLE_TYPES[0],
			make: 'BMW',
			color: 'Schwarz'
		});

	it('klappt nach dem Versuch auf, wenn ein Wert von außen ungültig wird, und bleibt nach dem Zuklappen zu', async () => {
		const vehicle = makeValidVehicle('v-open-1');
		await render(VehicleDetailsFieldset, {
			props: { vehicle },
			context: submitAttemptContext(true)
		});
		await userEvent.click(toggle());
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');

		vehicle.licensePlate = '';

		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'true');

		await userEvent.click(toggle());

		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByLabelText('Farbe')).not.toBeInTheDocument();
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
	});

	it('bleibt vor dem Versuch trotz ungültigem Wert zugeklappt', async () => {
		const vehicle = makeValidVehicle('v-open-2');
		await render(VehicleDetailsFieldset, {
			props: { vehicle },
			context: submitAttemptContext(false)
		});
		await userEvent.click(toggle());

		vehicle.licensePlate = '';

		await expect.element(page.getByLabelText('Farbe')).not.toBeInTheDocument();
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
	});
});

describe('VehicleDetailsFieldset', () => {
	it('schreibt das Kennzeichen beim Tippen groß und erhält die Cursorposition', async () => {
		const vehicle = makeVehicle('v-1');
		await render(VehicleDetailsFieldset, { vehicle });

		const input = document.getElementById('licensePlate-v-1') as HTMLInputElement;
		input.focus();
		input.value = 'k-ab1234';
		input.setSelectionRange(3, 3);
		input.dispatchEvent(new Event('input', { bubbles: true }));

		expect(input.value).toBe('K-AB1234');
		expect(input.selectionStart).toBe(3);
		expect(input.selectionEnd).toBe(3);
		expect(vehicle.licensePlate).toBe('K-AB1234');
	});

	it('normalisiert das Kennzeichen beim Verlassen des Feldes ins kanonische Format', async () => {
		const vehicle = makeVehicle('v-2', { licensePlate: 'K AB 1234' });
		await render(VehicleDetailsFieldset, { vehicle });

		const input = document.getElementById('licensePlate-v-2') as HTMLInputElement;
		input.focus();
		input.blur();

		await expect.poll(() => vehicle.licensePlate).toBe('K-AB1234');
	});

	it('bietet alle Fahrzeugarten aus VEHICLE_TYPES zur Auswahl an', async () => {
		const vehicle = makeVehicle('v-3');
		await render(VehicleDetailsFieldset, { vehicle });

		const select = document.getElementById('vehicleType-v-3') as HTMLSelectElement;
		const values = Array.from(select.options).map((option) => option.value);
		expect(values).toEqual(['', ...VEHICLE_TYPES]);

		await userEvent.selectOptions(select, 'Motorrad');
		expect(vehicle.vehicleType).toBe('Motorrad');
	});

	it('bietet die Marke als Combobox mit Vorschlägen aus VEHICLE_MAKES an', async () => {
		await render(VehicleDetailsFieldset, { vehicle: makeVehicle('v-4') });

		const input = page.getByRole('combobox', { name: /Marke/ });
		await userEvent.click(input);

		const options = document.querySelectorAll('#make-v-4-listbox [role="option"]');
		expect(Array.from(options).map((option) => option.textContent?.trim())).toEqual([
			...VEHICLE_MAKES
		]);
	});

	it('übernimmt Länderkennzeichen, Marke und Farbe in das Fahrzeug', async () => {
		const vehicle = makeVehicle('v-5');
		await render(VehicleDetailsFieldset, { vehicle });

		await userEvent.fill(page.getByLabelText('Land', { exact: true }), 'NL');
		await userEvent.fill(page.getByRole('combobox', { name: /Marke/ }), 'VW');
		await userEvent.fill(page.getByLabelText('Farbe'), 'Rot');

		expect(vehicle).toMatchObject({ licensePlateCountry: 'NL', make: 'VW', color: 'Rot' });
	});

	it('zeigt Feldfehler aus dem errors-Prop an', async () => {
		// Ein Absende-Fehler bleibt nur sichtbar, solange der Wert die Regel verletzt, und zeigt dann
		// den Text der Live-Validierung; deshalb stammen die Fehler aus dem Schema.
		const vehicle = makeVehicle('v-6');
		await render(VehicleDetailsFieldset, { vehicle, errors: validateVehicleFields(vehicle) });

		await expect.element(page.getByText('Bitte Kennzeichen angeben.')).toBeInTheDocument();
		await expect.element(page.getByText('Bitte Fahrzeugart auswählen.')).toBeInTheDocument();
		await expect
			.element(page.getByText('Bitte Marke wählen (oder „Unbekannt“).'))
			.toBeInTheDocument();
		await expect.element(page.getByText(/Farbe ist erforderlich/)).toBeInTheDocument();
	});

	it('zeigt „Aus Foto lesen“ nur, wenn der Aufrufer den Handler übergibt, und ruft ihn auf', async () => {
		const vehicle = makeVehicle('v-ocr');
		const onReadPlateFromPhoto = vi.fn();
		const { rerender } = await render(VehicleDetailsFieldset, { vehicle });
		await expect
			.element(page.getByRole('button', { name: 'Aus Foto lesen' }))
			.not.toBeInTheDocument();

		await rerender({ vehicle, onReadPlateFromPhoto });
		await userEvent.click(page.getByRole('button', { name: 'Aus Foto lesen' }));

		expect(onReadPlateFromPhoto).toHaveBeenCalledTimes(1);
	});

	it.each([
		['D', true],
		['DE', true],
		['', true],
		['NL', false]
	])('zeigt „Aus Foto lesen“ beim Land „%s“: %s', async (country, isShown) => {
		const vehicle = makeVehicle('v-land', { licensePlateCountry: country });
		await render(VehicleDetailsFieldset, { vehicle, onReadPlateFromPhoto: vi.fn() });

		const button = page.getByRole('button', { name: 'Aus Foto lesen' });
		if (isShown) await expect.element(button).toBeInTheDocument();
		else await expect.element(button).not.toBeInTheDocument();
	});

	describe('frühere Meldungen', () => {
		const makeReport = (day: string, time = '18:15'): PreviousReport => ({
			date: `2026-12-${day}`,
			time,
			location: 'Domkloster 4, 50667 Köln',
			source: 'incident'
		});

		it('zeigt ohne frühere Meldungen weder Hinweis noch Checkbox', async () => {
			await render(VehicleDetailsFieldset, { vehicle: makeVehicle('v-p0') });
			await expect.element(page.getByText('bereits gemeldet')).not.toBeInTheDocument();
			await expect
				.element(page.getByRole('checkbox', { name: /Frühere Anzeigen/ }))
				.not.toBeInTheDocument();
		});

		it('zeigt die Meldungen, und die Checkbox setzt das Feld', async () => {
			const vehicle = makeVehicle('v-p1');
			await render(VehicleDetailsFieldset, {
				vehicle,
				previousReports: [makeReport('03'), makeReport('10', '07:50')]
			});

			await expect
				.element(page.getByText('Dieses Fahrzeug hast du bereits gemeldet:'))
				.toBeVisible();
			await expect
				.element(page.getByText('03.12.2026, 18:15 Uhr · Domkloster 4, 50667 Köln'))
				.toBeVisible();
			await expect
				.element(page.getByText('Bei Wiederholung kann die Behörde das Bußgeld erhöhen.'))
				.toBeVisible();

			const checkbox = page.getByRole('checkbox', { name: /Frühere Anzeigen in der Meldung/ });
			await checkbox.click();
			expect(vehicle.mentionPreviousReports).toBe(true);
			await checkbox.click();
			expect(vehicle.mentionPreviousReports).toBe(false);
		});

		it('zeigt die neuesten fünf und klappt weitere ein', async () => {
			const reports = ['01', '02', '03', '04', '05', '06', '07'].map((day) => makeReport(day));
			await render(VehicleDetailsFieldset, {
				vehicle: makeVehicle('v-p2'),
				previousReports: reports
			});
			await expect.element(page.getByText('+ 2 weitere')).toBeVisible();
			expect(document.querySelectorAll('details li')).toHaveLength(2);
		});
	});

	describe('Gültig-Zustand', () => {
		const hasCheck = (fieldId: string) =>
			document.getElementById(fieldId)?.parentElement?.querySelector('[data-field-status-check]') !=
			null;

		it('zeigt bei der Fahrzeugart den Haken sofort nach der Auswahl', async () => {
			await render(VehicleDetailsFieldset, { vehicle: makeVehicle('v-valid-1') });
			expect(hasCheck('vehicleType-v-valid-1')).toBe(false);

			await page.getByLabelText('Fahrzeugart').selectOptions(VEHICLE_TYPES[0]);

			await vi.waitFor(() => expect(hasCheck('vehicleType-v-valid-1')).toBe(true));
		});

		it('zeigt beim Land nie einen Haken, auch nicht mit gültigem Wert', async () => {
			await render(VehicleDetailsFieldset, { vehicle: makeVehicle('v-valid-2') });

			await userEvent.fill(page.getByLabelText('Land', { exact: true }), 'NL');
			await userEvent.tab();

			expect(hasCheck('licensePlateCountry-v-valid-2')).toBe(false);
		});

		it('zeigt die Farbe erst nach dem Verlassen grün', async () => {
			await render(VehicleDetailsFieldset, { vehicle: makeVehicle('v-valid-4') });

			await userEvent.fill(page.getByLabelText('Farbe'), 'Rot');
			expect(hasCheck('color-v-valid-4')).toBe(false);
			await userEvent.tab();

			await vi.waitFor(() => expect(hasCheck('color-v-valid-4')).toBe(true));
		});
	});
});

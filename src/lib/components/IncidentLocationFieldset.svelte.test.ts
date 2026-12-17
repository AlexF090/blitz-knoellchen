import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { fetchAddressSuggestions } from '#lib/geocode/autocompleteClient.ts';
import { submitAttemptContext } from '#lib/validation/submitAttempt.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { VehicleEntry } from '#lib/validation/formSchema.ts';
import { validateVehicleFields } from '#lib/validation/formSchema.ts';
import IncidentLocationFieldset from './IncidentLocationFieldset.svelte';

// Das Straßenfeld ist ein AddressAutocomplete — echte Netzwerkaufrufe beim Tippen sind hier
// nicht Testgegenstand, daher wird der Client konsequent gemockt.
vi.mock('#lib/geocode/autocompleteClient.ts', () => ({
	fetchAddressSuggestions: vi.fn().mockResolvedValue({ suggestions: [], failed: false })
}));

const mockedFetchAddressSuggestions = vi.mocked(fetchAddressSuggestions);

// Die Tatort-Felder sind `bind:value`-gebunden — nur ein reaktives Objekt spiegelt die von der
// Komponente geschriebenen Werte zurück in die Eingabefelder.
const makeVehicle = (id: string, overrides: Partial<VehicleEntry> = {}): VehicleEntry => {
	const vehicle = $state({ ...createEmptyVehicle(id), ...overrides });
	return vehicle;
};

const halteverstossOption = () =>
	page.getByRole('radio', { name: 'Halteverstoß (Einzelzeitpunkt)' });
const parkverstossOption = () =>
	page.getByRole('radio', { name: 'Parkverstoß (Zeitraum, mind. 4 Min.)' });

describe('IncidentLocationFieldset', () => {
	it('zeigt bei Halteverstoß nur einen Zeitpunkt und keinen Mindestparkzeit-Hinweis', async () => {
		await render(IncidentLocationFieldset, { vehicle: makeVehicle('v-1') });

		await expect.element(halteverstossOption()).toBeChecked();
		await expect.element(page.getByLabelText('Uhrzeit')).toBeInTheDocument();
		await expect.element(page.getByLabelText('Bis')).not.toBeInTheDocument();
		await expect
			.element(page.getByText(/mindestens 4 Minuten durchgängig/i))
			.not.toBeInTheDocument();
	});

	it('zeigt bei Parkverstoß das Bis-Feld und den Mindestparkzeit-Hinweis', async () => {
		const vehicle = makeVehicle('v-2');
		await render(IncidentLocationFieldset, { vehicle });

		await userEvent.click(parkverstossOption());

		expect(vehicle.timeMode).toBe('parkverstoss');
		await expect.element(page.getByText(/mindestens 4 Minuten durchgängig/i)).toBeInTheDocument();
		await expect.element(page.getByLabelText('Von')).toBeInTheDocument();

		await userEvent.fill(page.getByLabelText('Bis'), '10:45');
		expect(vehicle.endTime).toBe('10:45');
	});

	it('leert endTime beim Wechsel zurück auf Halteverstoß', async () => {
		const vehicle = makeVehicle('v-3', { timeMode: 'parkverstoss', endTime: '10:45' });
		await render(IncidentLocationFieldset, { vehicle });

		await userEvent.click(halteverstossOption());

		expect(vehicle.timeMode).toBe('halteverstoss');
		expect(vehicle.endTime).toBe('');
		await expect.element(page.getByLabelText('Bis')).not.toBeInTheDocument();
	});

	it('übernimmt Datum, Uhrzeit und Adressfelder in das Fahrzeug', async () => {
		const vehicle = makeVehicle('v-4');
		await render(IncidentLocationFieldset, { vehicle });

		await userEvent.fill(page.getByLabelText('Datum'), '2024-01-05');
		await userEvent.fill(page.getByLabelText('Uhrzeit'), '10:00');
		await userEvent.fill(page.getByLabelText('Straße'), 'Domkloster');
		await userEvent.fill(page.getByLabelText('Hausnr.'), '4');
		await userEvent.fill(page.getByLabelText('PLZ'), '50667');
		await userEvent.fill(page.getByLabelText('Ort'), 'Köln');

		expect(vehicle).toMatchObject({
			date: '2024-01-05',
			time: '10:00',
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
	});

	it('übernimmt eine per Autocomplete ausgewählte Adresse in die Tatort-Felder', async () => {
		mockedFetchAddressSuggestions.mockResolvedValue({
			suggestions: [
				{
					label: 'Domkloster 4, 50667 Köln',
					street: 'Domkloster',
					houseNumber: '4',
					postcode: '50667',
					city: 'Köln'
				}
			],
			failed: false
		});
		const vehicle = makeVehicle('v-5');
		await render(IncidentLocationFieldset, { vehicle });

		await userEvent.fill(page.getByRole('combobox', { name: 'Straße' }), 'Domklo');
		await userEvent.click(page.getByRole('option', { name: 'Domkloster 4, 50667 Köln' }));

		expect(vehicle).toMatchObject({
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
	});

	it('rendert geocodeWarning als Status-Meldung', async () => {
		await render(IncidentLocationFieldset, {
			vehicle: makeVehicle('v-6'),
			geocodeWarning: 'Adresse konnte nicht ermittelt werden.'
		});

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('Adresse konnte nicht ermittelt werden.');
	});

	it('zeigt Feldfehler aus dem errors-Prop an', async () => {
		const vehicle = makeVehicle('v-7', { timeMode: 'parkverstoss' });
		await render(IncidentLocationFieldset, {
			vehicle,
			errors: validateVehicleFields(vehicle)
		});

		await expect.element(page.getByText('Datum ist erforderlich.')).toBeInTheDocument();
		await expect.element(page.getByText('Uhrzeit ist erforderlich.')).toBeInTheDocument();
		await expect.element(page.getByText(/Bis-Uhrzeit ist erforderlich/)).toBeInTheDocument();
		await expect.element(page.getByText('Straße ist erforderlich.')).toBeInTheDocument();
		await expect.element(page.getByText('Postleitzahl ist erforderlich.')).toBeInTheDocument();
		await expect.element(page.getByText('Ort ist erforderlich.')).toBeInTheDocument();
	});

	const parkingOnlyMessage = /nur als Parkverstoß anzeigbar/;

	it('verknüpft einen Fehler am Zeitmodus nach dem Versuch mit dem fokussierbaren Fieldset', async () => {
		await render(IncidentLocationFieldset, {
			props: { vehicle: makeVehicle('v-8', { incidentTypeIds: ['parkverbot'] }) },
			context: submitAttemptContext(true)
		});

		const fieldset = document.getElementById('timeMode-v-8');
		await expect.element(page.getByText(parkingOnlyMessage)).toBeInTheDocument();
		expect(fieldset?.getAttribute('tabindex')).toBe('-1');
		expect(fieldset?.getAttribute('aria-describedby')).toBe('timeMode-v-8-error');
		expect(document.getElementById('timeMode-v-8-error')?.getAttribute('role')).toBe('alert');
	});

	it('zeigt den Zeitmodus-Fehler vor dem Versuch nicht', async () => {
		await render(IncidentLocationFieldset, {
			props: { vehicle: makeVehicle('v-8b', { incidentTypeIds: ['parkverbot'] }) },
			context: submitAttemptContext(false)
		});

		await expect.element(page.getByText(parkingOnlyMessage)).not.toBeInTheDocument();
		expect(document.getElementById('timeMode-v-8b')?.hasAttribute('aria-describedby')).toBe(false);
	});

	it('nimmt den Zeitmodus-Fehler nach dem Versuch zurück, sobald der Parkverstoß gewählt ist', async () => {
		await render(IncidentLocationFieldset, {
			props: { vehicle: makeVehicle('v-8c', { incidentTypeIds: ['parkverbot'] }) },
			context: submitAttemptContext(true)
		});
		await expect.element(page.getByText(parkingOnlyMessage)).toBeInTheDocument();

		await parkverstossOption().click();

		await expect.element(page.getByText(parkingOnlyMessage)).not.toBeInTheDocument();
	});

	it('schreibt Eingaben in Datum, Uhrzeit und Adresse zurück ins Fahrzeug', async () => {
		const vehicle = makeVehicle('v-9');
		await render(IncidentLocationFieldset, { vehicle });

		await userEvent.fill(page.getByLabelText('Datum'), '2026-03-01');
		await userEvent.fill(page.getByLabelText('Uhrzeit'), '18:15');
		await userEvent.fill(page.getByLabelText('Straße'), 'Domkloster');
		await userEvent.fill(page.getByLabelText('Hausnr.'), '4');
		await userEvent.fill(page.getByLabelText('PLZ'), '50667');
		await userEvent.fill(page.getByLabelText('Ort'), 'Köln');

		expect(vehicle).toMatchObject({
			date: '2026-03-01',
			time: '18:15',
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
	});

	it('startet vollständig ausgefüllt zugeklappt und zeigt Tatort und Zeitpunkt schreibgeschützt', async () => {
		const vehicle = makeVehicle('v-10', {
			date: '2026-03-01',
			time: '18:15',
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
		await render(IncidentLocationFieldset, { vehicle });

		await expect
			.element(page.getByRole('button', { name: /^Tatort/ }))
			.toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByLabelText('Straße')).not.toBeInTheDocument();
		await expect.element(page.getByText('Domkloster 4, 50667 Köln')).toBeVisible();
		await expect.element(page.getByText('aus Foto')).not.toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));
		await expect.element(page.getByLabelText('Straße')).toHaveValue('Domkloster');
	});

	it('startet unvollständig aufgeklappt', async () => {
		await render(IncidentLocationFieldset, { vehicle: makeVehicle('v-11') });

		await expect
			.element(page.getByRole('button', { name: /^Tatort/ }))
			.toHaveAttribute('aria-expanded', 'true');
	});

	it('kennzeichnet Angaben aus dem Foto und verliert die Kennzeichnung nach einer Änderung', async () => {
		const vehicle = $state(
			makeVehicle('v-12', {
				date: '2026-03-01',
				time: '18:15',
				locationStreet: 'Domkloster',
				locationHouseNumber: '4',
				locationPostcode: '50667',
				locationCity: 'Köln'
			})
		);
		const photo = {
			id: 'photo-1',
			blob: new Blob(),
			fileName: 'foto.jpg',
			gps: { lat: 50.94, lon: 6.96 },
			date: '2026-03-01',
			time: '18:15',
			resolvedAddress: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
		};
		await render(IncidentLocationFieldset, { vehicle, photo });

		await expect.element(page.getByText('aus Foto')).toBeVisible();

		vehicle.time = '18:20';
		await expect.element(page.getByText('aus Foto')).not.toBeInTheDocument();
	});

	it('bleibt offen, wenn das Foto die Angaben vervollständigt, während ein Feld den Fokus hat', async () => {
		const vehicle = $state(makeVehicle('v-14', { date: '2026-03-01', time: '18:15' }));
		const photo = {
			id: 'photo-1',
			blob: new Blob(),
			fileName: 'foto.jpg',
			gps: { lat: 50.94, lon: 6.96 },
			date: '2026-03-01',
			time: '18:15',
			resolvedAddress: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
		};
		await render(IncidentLocationFieldset, { vehicle, photo });
		await userEvent.click(page.getByLabelText('Ort'));

		Object.assign(vehicle, {
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});

		await expect.element(page.getByLabelText('Ort')).toHaveValue('Köln');
		await expect
			.element(page.getByRole('button', { name: /^Tatort/ }))
			.toHaveAttribute('aria-expanded', 'true');
	});

	it('klappt zu, wenn das Foto die Angaben vervollständigt, danach aber nicht mehr von selbst', async () => {
		const vehicle = $state(makeVehicle('v-13', { date: '2026-03-01', time: '18:15' }));
		const photo = {
			id: 'photo-1',
			blob: new Blob(),
			fileName: 'foto.jpg',
			gps: { lat: 50.94, lon: 6.96 },
			date: '2026-03-01',
			time: '18:15',
			resolvedAddress: { street: 'Domkloster', houseNumber: '4', postcode: '50667', city: 'Köln' }
		};
		await render(IncidentLocationFieldset, { vehicle, photo });
		const toggle = page.getByRole('button', { name: /^Tatort/ });
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');

		// Geocoding liefert die Adresse nach: Der Block klappt zur Kompaktzeile zu.
		Object.assign(vehicle, {
			locationStreet: 'Domkloster',
			locationHouseNumber: '4',
			locationPostcode: '50667',
			locationCity: 'Köln'
		});
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');

		// Wieder geöffnet und bearbeitet, bleibt er offen, auch wenn die Angaben erneut
		// vollständig aus dem Foto stammen.
		await userEvent.click(toggle);
		await userEvent.fill(page.getByLabelText('PLZ'), '12');
		await userEvent.fill(page.getByLabelText('PLZ'), '50667');
		await expect.element(page.getByLabelText('PLZ')).toHaveValue('50667');
		await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
	});
});

describe('IncidentLocationFieldset Aufklappen bei Live-Fehlern', () => {
	const completeLocation = {
		date: '2026-03-01',
		time: '18:15',
		locationStreet: 'Domkloster',
		locationHouseNumber: '4',
		locationPostcode: '50667',
		locationCity: 'Köln'
	};
	const toggle = () => page.getByRole('button', { name: /^Tatort/ });

	it('klappt nach dem Versuch auf, wenn ein Zeitart-Fehler live entsteht, und bleibt nach dem Zuklappen zu', async () => {
		const vehicle = makeVehicle('v-15', completeLocation);
		await render(IncidentLocationFieldset, {
			props: { vehicle },
			context: submitAttemptContext(true)
		});
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');

		vehicle.incidentTypeIds = ['parkverbot'];

		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByText(/nur als Parkverstoß anzeigbar/)).toBeVisible();

		await userEvent.click(toggle());

		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByLabelText('Straße')).not.toBeInTheDocument();
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
	});

	it('bleibt vor dem Versuch trotz Zeitart-Fehler zugeklappt', async () => {
		const vehicle = makeVehicle('v-16', completeLocation);
		await render(IncidentLocationFieldset, {
			props: { vehicle },
			context: submitAttemptContext(false)
		});

		vehicle.incidentTypeIds = ['parkverbot'];

		await expect.element(page.getByRole('button', { name: /^Tatort/ })).toBeVisible();
		await expect.element(page.getByLabelText('Straße')).not.toBeInTheDocument();
		await expect.element(toggle()).toHaveAttribute('aria-expanded', 'false');
	});
});

describe('IncidentLocationFieldset Gültig-Zustand', () => {
	const hasCheck = (fieldId: string) =>
		document.getElementById(fieldId)?.parentElement?.querySelector('[data-field-status-check]') !=
		null;

	it('zeigt Datum und Uhrzeit nach der Auswahl grün und die Hausnummer nur mit Inhalt', async () => {
		await render(IncidentLocationFieldset, { vehicle: makeVehicle('v-live-1') });

		await userEvent.fill(page.getByLabelText('Datum'), '2024-01-05');
		await userEvent.fill(page.getByLabelText('Uhrzeit'), '10:00');
		await vi.waitFor(() => expect(hasCheck('date-v-live-1')).toBe(true));
		await vi.waitFor(() => expect(hasCheck('time-v-live-1')).toBe(true));

		expect(hasCheck('locationHouseNumber-v-live-1')).toBe(false);
		await userEvent.fill(page.getByLabelText('Hausnr.'), '12');
		await userEvent.tab();
		await vi.waitFor(() => expect(hasCheck('locationHouseNumber-v-live-1')).toBe(true));
	});

	it('zeigt ein Datum in der Zukunft sofort als Fehler', async () => {
		await render(IncidentLocationFieldset, { vehicle: makeVehicle('v-live-2') });

		await userEvent.fill(page.getByLabelText('Datum'), '2999-01-05');

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent('Datum darf nicht in der Zukunft liegen.');
	});

	it('schließt von außen befüllte Felder (EXIF, GPS) sofort grün ab', async () => {
		const vehicle = makeVehicle('v-live-3');
		await render(IncidentLocationFieldset, { vehicle });

		vehicle.date = '2024-01-05';
		vehicle.locationStreet = 'Domkloster';
		vehicle.locationPostcode = '50667';
		vehicle.locationCity = 'Köln';

		await vi.waitFor(() => expect(hasCheck('date-v-live-3')).toBe(true));
		await vi.waitFor(() => expect(hasCheck('locationStreet-v-live-3')).toBe(true));
		await vi.waitFor(() => expect(hasCheck('locationPostcode-v-live-3')).toBe(true));
		await vi.waitFor(() => expect(hasCheck('locationCity-v-live-3')).toBe(true));
	});

	it('lässt „Bis“ neutral werden, wenn „Von“ den Zeitraum unter vier Minuten verkürzt', async () => {
		const vehicle = makeVehicle('v-live-4', {
			timeMode: 'parkverstoss',
			time: '10:00',
			endTime: '10:10'
		});
		await render(IncidentLocationFieldset, { vehicle });
		await vi.waitFor(() => expect(hasCheck('endTime-v-live-4')).toBe(true));

		await userEvent.fill(page.getByLabelText('Von'), '10:09');

		await vi.waitFor(() => expect(hasCheck('endTime-v-live-4')).toBe(false));
		expect(document.getElementById('endTime-v-live-4-error')).toBeNull();
	});

	describe('Bußgeldstelle', () => {
		const citySelect = () => page.getByRole('combobox', { name: 'Bußgeldstelle' });

		it('nennt die Stadt der PLZ als automatische Auswahl und folgt der PLZ', async () => {
			const vehicle = makeVehicle('v-city-1', { locationPostcode: '53111' });
			await render(IncidentLocationFieldset, { vehicle });

			await expect.element(citySelect()).toHaveValue('');
			await expect
				.element(citySelect().getByRole('option', { name: 'Automatisch: Bonn' }))
				.toBeInTheDocument();

			await userEvent.fill(page.getByLabelText('PLZ'), '53721');
			await expect
				.element(citySelect().getByRole('option', { name: 'Automatisch: Siegburg' }))
				.toBeInTheDocument();
		});

		it('bietet ohne erkannte Stadt die Automatik ohne Stadtnamen an', async () => {
			await render(IncidentLocationFieldset, {
				vehicle: makeVehicle('v-city-2', { locationPostcode: '50354' })
			});

			await expect
				.element(citySelect().getByRole('option', { name: 'Automatisch (aus der PLZ)' }))
				.toBeInTheDocument();
		});

		it('speichert eine manuelle Auswahl und nimmt sie mit „Automatisch“ zurück', async () => {
			const vehicle = makeVehicle('v-city-3', { locationPostcode: '50354' });
			await render(IncidentLocationFieldset, { vehicle });

			await userEvent.selectOptions(citySelect(), 'koeln');
			expect(vehicle.cityId).toBe('koeln');

			await userEvent.selectOptions(citySelect(), '');
			expect(vehicle.cityId).toBeUndefined();
		});

		it('weist auf eine Auswahl hin, die nicht zur PLZ passt, und verknüpft den Hinweis', async () => {
			const vehicle = makeVehicle('v-city-4', { locationPostcode: '53111' });
			await render(IncidentLocationFieldset, { vehicle });
			const hint = page.getByText('Die PLZ 53111 gehört zu Bonn.');

			await expect.element(hint).not.toBeInTheDocument();
			await userEvent.selectOptions(citySelect(), 'siegburg');

			await expect.element(hint).toMatchTextContent('Bußgeldstelle Siegburg');
			await expect
				.element(citySelect())
				.toHaveAttribute('aria-describedby', 'cityId-v-city-4-hint');

			await userEvent.selectOptions(citySelect(), 'bonn');
			await expect.element(hint).not.toBeInTheDocument();
			await expect.element(citySelect()).not.toHaveAttribute('aria-describedby');
		});

		it('verwirft eine manuelle Wahl, wenn die neue PLZ in einer anderen Stadt liegt, und meldet den Wechsel', async () => {
			const vehicle = makeVehicle('v-city-6', { locationPostcode: '53111', cityId: 'koeln' });
			await render(IncidentLocationFieldset, { vehicle });

			await userEvent.fill(page.getByLabelText('PLZ'), '53721');

			expect(vehicle.cityId).toBeUndefined();
			await expect.element(citySelect()).toHaveValue('');
			const notice = page.getByRole('status').filter({
				hasText: 'Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.'
			});
			await expect.element(notice).toBeInTheDocument();
			await expect
				.element(citySelect())
				.toHaveAttribute('aria-describedby', 'cityId-v-city-6-switched');
		});

		it('zeigt den Hinweis auf den Wechsel auch im zugeklappten Tatort-Block', async () => {
			const vehicle = makeVehicle('v-city-9', { locationPostcode: '53111', cityId: 'koeln' });
			await render(IncidentLocationFieldset, { vehicle });
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');

			await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

			await expect
				.element(page.getByRole('button', { name: /^Tatort/ }))
				.toHaveAttribute('aria-expanded', 'false');
			await expect
				.element(page.getByText('Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.'))
				.toBeInTheDocument();
		});

		it('lässt die manuelle Wahl bei unvollständiger oder passender PLZ stehen', async () => {
			const vehicle = makeVehicle('v-city-7', { locationPostcode: '53111', cityId: 'bonn' });
			await render(IncidentLocationFieldset, { vehicle });

			await userEvent.fill(page.getByLabelText('PLZ'), '537');
			await userEvent.fill(page.getByLabelText('PLZ'), '53113');

			expect(vehicle.cityId).toBe('bonn');
			await expect.element(page.getByText('wegen der PLZ')).not.toBeInTheDocument();
		});

		it('erlaubt nach dem Wechsel wieder eine manuelle Wahl und nimmt den Hinweis zurück', async () => {
			const vehicle = makeVehicle('v-city-8', { locationPostcode: '53111', cityId: 'koeln' });
			await render(IncidentLocationFieldset, { vehicle });
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');
			const notice = page.getByText('Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.');
			await expect.element(notice).toBeInTheDocument();

			await userEvent.selectOptions(citySelect(), 'koeln');

			expect(vehicle.cityId).toBe('koeln');
			await expect.element(notice).not.toBeInTheDocument();
		});

		it('meldet eine unbekannte Bußgeldstelle nach dem Absende-Versuch', async () => {
			const vehicle = makeVehicle('v-city-5', { locationPostcode: '53111', cityId: 'berlin' });
			await render(IncidentLocationFieldset, {
				vehicle,
				errors: validateVehicleFields(vehicle)
			});

			await expect
				.element(page.getByText('Diese Bußgeldstelle gibt es nicht.'))
				.toBeInTheDocument();
			await expect.element(citySelect()).toHaveAttribute('aria-invalid', 'true');
			await expect
				.element(citySelect())
				.toHaveAttribute('aria-describedby', 'cityId-v-city-5-error');
		});
	});
});

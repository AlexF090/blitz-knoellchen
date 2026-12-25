import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { CITIES, INCIDENT_TYPES } from '#lib/config/cities.ts';
import {
	buildEmailTemplateInput,
	resolveVehicleIncidentTypes
} from '#lib/email/buildEmailTemplateInput.ts';
import { fetchAddressSuggestions } from '#lib/geocode/autocompleteClient.ts';
import { pixelatePhoto } from '#lib/photo/pixelatePhoto.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { PhotoEntry, ProfileFields, VehicleEntry } from '#lib/validation/formSchema.ts';
import VehicleBlock from './VehicleBlock.svelte';

// AddressAutocomplete wird intern gerendert (Straßenfeld) — echte Netzwerkaufrufe beim Tippen
// sind hier nicht Testgegenstand, daher wird der Client konsequent gemockt.
vi.mock('#lib/geocode/autocompleteClient.ts', () => ({
	fetchAddressSuggestions: vi.fn().mockResolvedValue({ suggestions: [], failed: false })
}));

const mockedFetchAddressSuggestions = vi.mocked(fetchAddressSuggestions);

// Die echte Texterkennung lädt mehrere MB WASM; hier zählt nur, dass das Ergebnis im Fahrzeug landet.
vi.mock('#lib/ocr/plateRecognizer.ts', () => ({
	createPlateRecognizer: vi.fn().mockResolvedValue({
		readText: vi.fn(),
		terminate: vi.fn().mockResolvedValue(undefined)
	})
}));
vi.mock('#lib/ocr/readPlateFromPhoto.ts', () => ({
	readPlateFromPhoto: vi.fn().mockResolvedValue('K-XY123')
}));

// Das echte Verpixeln (Canvas, EXIF) prüft pixelatePhoto.svelte.test.ts; hier zählt der Austausch.
vi.mock('#lib/photo/pixelatePhoto.ts', () => ({
	pixelatePhoto: vi.fn(async () => new Blob([PNG_BYTES], { type: 'image/png' }))
}));

// Echtes 2 × 2-PNG, damit die Lightbox Abmessungen kennt und eine Auswahl umrechnen kann. Per
// vi.hoisted, weil das Modul-Mock oben vor allen Importen ausgewertet wird.
const PNG_BYTES = vi.hoisted(() =>
	Uint8Array.from(
		atob(
			'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEUlEQVR42mNkYPhfz0AAYByRAgD16w1zHxLGAgAAAABJRU5ErkJggg=='
		),
		(character) => character.charCodeAt(0)
	)
);

const city = CITIES.koeln;

const profile: ProfileFields = {
	firstName: 'Erika',
	lastName: 'Musterfrau',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'erika@example.com',
	phone: ''
};

const makePhoto = (id: string): PhotoEntry => ({
	id,
	blob: new Blob(['fake-image'], { type: 'image/jpeg' }),
	fileName: `${id}.jpg`,
	gps: null,
	date: null,
	time: null
});

const makeCompleteVehicle = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	...createEmptyVehicle('vehicle-1'),
	photoIds: ['photo-1'],
	licensePlate: 'K-AB1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: ['halteverbot'],
	date: '2024-01-05',
	time: '10:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

/** Löst einen DOM-Klick aus — Playwright klickt `aria-disabled`-Elemente nicht. */
const domClick = (element: HTMLElement | SVGElement) => {
	element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

const baseProps = () => ({
	index: 0,
	total: 1,
	pool: [makePhoto('photo-1')] as PhotoEntry[],
	incidentTypes: INCIDENT_TYPES,
	maxPhotos: 3,
	profile,
	recipientEmailFor: (cityId: string) => `buergeramt@${cityId}.example.org`,
	onRemove: vi.fn()
});

describe('VehicleBlock', () => {
	it('respektiert das maxPhotos-Limit bei der Foto-Auswahl', async () => {
		const vehicle = $state(createEmptyVehicle('v-photos'));
		const pool = [makePhoto('p1'), makePhoto('p2'), makePhoto('p3')];
		const onPhotoToggled = vi.fn();

		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			pool,
			maxPhotos: 2,
			onPhotoToggled
		});

		const button1 = page.getByRole('button', { name: 'Foto p1.jpg auswählen' });
		const button2 = page.getByRole('button', { name: 'Foto p2.jpg auswählen' });
		const button3 = page.getByRole('button', { name: 'Foto p3.jpg auswählen' });

		await userEvent.click(button1);
		await userEvent.click(button2);
		await expect.element(button1).toHaveAttribute('aria-pressed', 'true');
		await expect.element(button2).toHaveAttribute('aria-pressed', 'true');

		// Playwright klickt aria-disabled-Elemente nicht; der DOM-Klick prüft die Schutzabfrage.
		domClick(button3.element());
		await expect.element(button3).toHaveAttribute('aria-pressed', 'false');

		expect(onPhotoToggled).toHaveBeenCalledTimes(2);
		expect(onPhotoToggled).toHaveBeenCalledWith('p1', true);
		expect(onPhotoToggled).toHaveBeenCalledWith('p2', true);
		expect(vehicle.photoIds).toEqual(['p1', 'p2']);
	});

	it('markiert nicht gewählte Fotos als deaktiviert und zeigt einen Hinweis, wenn das Fahrzeug voll ist', async () => {
		const pool = ['p1', 'p2', 'p3', 'p4'].map((id) => makePhoto(id));
		const vehicle = $state({ ...createEmptyVehicle('v-full'), photoIds: ['p1', 'p2', 'p3'] });

		await render(VehicleBlock, { ...baseProps(), vehicle, pool, maxPhotos: 3 });

		const blocked = page.getByRole('button', { name: 'Foto p4.jpg auswählen' });
		await expect.element(blocked).toHaveAttribute('aria-disabled', 'true');
		await expect
			.element(page.getByRole('button', { name: 'Foto p1.jpg auswählen' }))
			.not.toHaveAttribute('aria-disabled');
		await expect
			.element(page.getByText('Maximal 3 Fotos pro Fahrzeug – zum Tauschen zuerst eins abwählen.'))
			.toBeInTheDocument();

		domClick(blocked.element());
		await expect.element(blocked).toHaveAttribute('aria-pressed', 'false');
		expect(vehicle.photoIds).toEqual(['p1', 'p2', 'p3']);
	});

	it('verknüpft gesperrte Foto-Buttons per aria-describedby mit dem Limit-Hinweis', async () => {
		const pool = ['p1', 'p2', 'p3', 'p4'].map((id) => makePhoto(id));
		const vehicle = $state({ ...createEmptyVehicle('v-hint'), photoIds: ['p1', 'p2', 'p3'] });

		await render(VehicleBlock, { ...baseProps(), vehicle, pool, maxPhotos: 3 });

		const blocked = page.getByRole('button', { name: 'Foto p4.jpg auswählen' });
		const hintId = blocked.element().getAttribute('aria-describedby');
		expect(hintId).toBeTruthy();
		expect(document.getElementById(hintId!)?.textContent).toContain('Maximal 3 Fotos pro Fahrzeug');
		await expect
			.element(page.getByRole('button', { name: 'Foto p1.jpg auswählen' }))
			.not.toHaveAttribute('aria-describedby');
	});

	it('zeigt keinen Limit-Hinweis, solange alle Fotos des Pools ausgewählt sind', async () => {
		const pool = ['p1', 'p2', 'p3'].map((id) => makePhoto(id));
		const vehicle = $state({ ...createEmptyVehicle('v-all'), photoIds: ['p1', 'p2', 'p3'] });

		await render(VehicleBlock, { ...baseProps(), vehicle, pool, maxPhotos: 3 });

		await expect.element(page.getByText('Maximal 3 Fotos pro Fahrzeug')).not.toBeInTheDocument();
	});

	it('beschriftet das allgemeine Freitextfeld eindeutig als Angaben zum Vorfall', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await expect
			.element(page.getByLabelText('Weitere Angaben zum Vorfall (optional)'))
			.toBeInTheDocument();
	});

	it('sperrt die Beschreibung gefährdeter Personen ohne Auswahl und verlangt sie mit Auswahl', async () => {
		const vehicle = $state(makeCompleteVehicle({ endangeredPersonsNote: 'Kita nebenan' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });
		await userEvent.click(page.getByRole('button', { name: 'Gefährdete Personen' }));

		const note = page.getByLabelText('Weitere Angaben zu gefährdeten Personen');
		await expect.element(note).toBeDisabled();
		await expect.element(note).toHaveValue('Kita nebenan');
		await expect.element(page.getByText('Erst eine Personengruppe auswählen')).toBeVisible();
		const optionalLabel = page.getByText('Weitere Angaben zu gefährdeten Personen (optional)');
		await expect.element(optionalLabel).toBeVisible();

		await userEvent.click(page.getByRole('checkbox', { name: 'Kinder auf dem Schulweg' }));
		await expect.element(optionalLabel).not.toBeInTheDocument();
		await expect.element(note).toBeEnabled();
		await expect.element(note).toHaveAttribute('aria-required', 'true');

		// Abwählen sperrt wieder, der Text bleibt aber stehen.
		await userEvent.click(page.getByRole('checkbox', { name: 'Kinder auf dem Schulweg' }));
		await expect.element(note).toBeDisabled();
		expect(vehicle.endangeredPersonsNote).toBe('Kita nebenan');
	});

	it.each([
		['per PLZ', { locationPostcode: '70173', locationCity: 'Stuttgart' }],
		['per manueller Auswahl', { cityId: 'stuttgart' }]
	])('bittet bei Bußgeldstelle Stuttgart (%s) um die Straßenseite', async (_label, overrides) => {
		const vehicle = $state(makeCompleteVehicle({ notes: '', ...overrides }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await expect.element(page.getByText(/Stuttgart möchte die Straßenseite wissen/)).toBeVisible();
	});

	it.each([
		['50667', 'Köln'],
		['26121', 'Oldenburg']
	])('nennt die Straßenseite für %s %s nicht', async (locationPostcode, locationCity) => {
		const vehicle = $state(makeCompleteVehicle({ locationPostcode, locationCity }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await expect
			.element(page.getByLabelText('Weitere Angaben zum Vorfall (optional)'))
			.toBeInTheDocument();
		await expect.element(page.getByText(/Straßenseite/)).not.toBeInTheDocument();
	});

	it('nimmt den Hinweis zur Straßenseite zurück, sobald die Stadt wechselt', async () => {
		const vehicle = $state(
			makeCompleteVehicle({ locationPostcode: '70173', locationCity: 'Stuttgart' })
		);
		await render(VehicleBlock, { ...baseProps(), vehicle });
		await expect.element(page.getByText(/Straßenseite/)).toBeVisible();

		vehicle.locationPostcode = '50667';

		await expect.element(page.getByText(/Straßenseite/)).not.toBeInTheDocument();
	});

	it('klappt leere Freitexte ein und öffnet sie per Klick auf die Überschrift', async () => {
		const vehicle = $state(makeCompleteVehicle({ notes: '' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const notesField = page.getByLabelText('Weitere Angaben zum Vorfall (optional)');
		await expect.element(notesField).not.toBeVisible();

		await userEvent.click(page.getByText('Weitere Angaben zum Vorfall (optional)'));

		await expect.element(notesField).toBeVisible();
	});

	it('zeigt Freitexte mit Inhalt aufgeklappt', async () => {
		const vehicle = $state(makeCompleteVehicle({ notes: 'Anwohnerparkzone' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await expect
			.element(page.getByLabelText('Weitere Angaben zum Vorfall (optional)'))
			.toBeVisible();
	});

	it('öffnet ein Foto per Klick auf das Bild in der Lightbox, ohne die Auswahl zu ändern', async () => {
		const vehicle = $state(makeCompleteVehicle({ photoIds: [] }));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [makePhoto('p1')] });

		await userEvent.click(page.getByRole('button', { name: 'Foto p1.jpg vergrößern' }));

		await expect.element(page.getByRole('img', { name: 'Foto p1.jpg' })).toBeVisible();
		expect(vehicle.photoIds).toEqual([]);
	});

	it('öffnet im eingeklappten Vorfall ein Foto per Klick in der Lightbox', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));

		await expect.element(page.getByRole('img', { name: 'Beweisfoto 1 von 1' })).toBeVisible();
	});

	it('schließt die Lightbox über den Schließen-Button', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg vergrößern' }));
		await userEvent.click(page.getByRole('button', { name: 'Vorschau schließen' }));

		await expect
			.element(page.getByRole('img', { name: 'Foto photo-1.jpg' }))
			.not.toBeInTheDocument();
	});

	it('blättert in der Lightbox durch die Fotos des Fahrzeugs', async () => {
		const vehicle = $state(makeCompleteVehicle({ photoIds: ['p1', 'p2'] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			pool: [makePhoto('p1'), makePhoto('p2')],
			open: false
		});

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 2 vergrößern' }));
		await expect.element(page.getByRole('img', { name: 'Beweisfoto 1 von 2' })).toBeVisible();
		await userEvent.click(page.getByRole('button', { name: 'Nächstes Foto' }));

		await expect.element(page.getByRole('img', { name: 'Beweisfoto 2 von 2' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Nächstes Foto' })).toBeDisabled();
	});

	it('ersetzt ein Foto nach dem Verpixeln überall und nimmt das per Rückgängig zurück', async () => {
		const original: PhotoEntry = {
			...makePhoto('p1'),
			blob: new Blob([PNG_BYTES], { type: 'image/png' })
		};
		const state = $state({ pool: [original], vehicle: makeCompleteVehicle({ photoIds: ['p1'] }) });
		const onPhotoReplaced = vi.fn((previousPhotoId: string, replacement: PhotoEntry) => {
			state.pool = state.pool.map((photo) => (photo.id === previousPhotoId ? replacement : photo));
			state.vehicle.photoIds = state.vehicle.photoIds.map((id) =>
				id === previousPhotoId ? replacement.id : id
			);
		});
		await render(VehicleBlock, {
			...baseProps(),
			get vehicle() {
				return state.vehicle;
			},
			get pool() {
				return state.pool;
			},
			onPhotoReplaced,
			open: false
		});

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));
		const image = page.getByRole('img', { name: 'Beweisfoto 1 von 1' });
		await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(2);
		await userEvent.click(page.getByRole('button', { name: 'Verpixeln' }));

		const panArea = document.querySelector<HTMLElement>('dialog [role="presentation"]')!;
		panArea.setPointerCapture = vi.fn();
		const rect = panArea.getBoundingClientRect();
		for (const [type, x, y] of [
			['pointerdown', rect.left, rect.top],
			['pointermove', rect.right, rect.bottom],
			['pointerup', rect.right, rect.bottom]
		] as const) {
			panArea.dispatchEvent(
				new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: y })
			);
		}

		await expect.poll(() => onPhotoReplaced.mock.calls.length).toBe(1);
		const replacement = onPhotoReplaced.mock.calls[0][1];
		expect(onPhotoReplaced.mock.calls[0][0]).toBe('p1');
		expect(replacement.id).not.toBe('p1');
		expect(replacement.fileName).toBe('p1.jpg');
		expect(replacement.original).toEqual({ id: 'p1', blob: original.blob });
		expect(state.vehicle.photoIds).toEqual([replacement.id]);

		await userEvent.click(page.getByRole('button', { name: 'Rückgängig' }));

		await expect.poll(() => state.vehicle.photoIds).toEqual(['p1']);
		expect(state.pool[0].blob).toBe(original.blob);
		await expect.element(page.getByRole('button', { name: 'Rückgängig' })).toBeDisabled();
	});

	it('entfernt die Verpixelung auch nach dem Schließen über das gemerkte Original', async () => {
		const original: PhotoEntry = {
			...makePhoto('p1'),
			blob: new Blob([PNG_BYTES], { type: 'image/png' })
		};
		const pixelated: PhotoEntry = {
			...original,
			id: 'p2',
			blob: new Blob([PNG_BYTES], { type: 'image/png' }),
			original: { id: 'p1', blob: original.blob }
		};
		const state = $state({
			pool: [pixelated],
			vehicle: makeCompleteVehicle({ photoIds: ['p2'] })
		});
		const onPhotoReplaced = vi.fn((previousPhotoId: string, replacement: PhotoEntry) => {
			state.pool = state.pool.map((photo) => (photo.id === previousPhotoId ? replacement : photo));
			state.vehicle.photoIds = state.vehicle.photoIds.map((id) =>
				id === previousPhotoId ? replacement.id : id
			);
		});
		await render(VehicleBlock, {
			...baseProps(),
			get vehicle() {
				return state.vehicle;
			},
			get pool() {
				return state.pool;
			},
			onPhotoReplaced,
			open: false
		});

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));
		await expect.element(page.getByRole('button', { name: 'Rückgängig' })).not.toBeInTheDocument();
		await userEvent.click(page.getByRole('button', { name: 'Verpixelung entfernen' }));

		await expect.poll(() => state.vehicle.photoIds).toEqual(['p1']);
		expect(state.pool[0].blob).toBe(original.blob);
		expect(state.pool[0]).not.toHaveProperty('original');
		await expect
			.element(page.getByRole('button', { name: 'Verpixelung entfernen' }))
			.not.toBeInTheDocument();

		// Auch das Wiederherstellen ist ein Schritt, den „Rückgängig“ zurücknimmt.
		await userEvent.click(page.getByRole('button', { name: 'Rückgängig' }));
		await expect.poll(() => state.vehicle.photoIds).toEqual(['p2']);
		expect(state.pool[0].original?.id).toBe('p1');
	});

	it('nimmt „Rückgängig“ nur für das gezeigte Foto zurück', async () => {
		const makePngPhoto = (id: string): PhotoEntry => ({
			...makePhoto(id),
			blob: new Blob([PNG_BYTES], { type: 'image/png' })
		});
		const state = $state({
			pool: [makePngPhoto('p1'), makePngPhoto('p2')],
			vehicle: makeCompleteVehicle({ photoIds: ['p1', 'p2'] })
		});
		const onPhotoReplaced = vi.fn((previousPhotoId: string, replacement: PhotoEntry) => {
			state.pool = state.pool.map((photo) => (photo.id === previousPhotoId ? replacement : photo));
			state.vehicle.photoIds = state.vehicle.photoIds.map((id) =>
				id === previousPhotoId ? replacement.id : id
			);
		});
		await render(VehicleBlock, {
			...baseProps(),
			get vehicle() {
				return state.vehicle;
			},
			get pool() {
				return state.pool;
			},
			onPhotoReplaced,
			open: false
		});

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 2 vergrößern' }));
		const image = page.getByRole('img', { name: 'Beweisfoto 1 von 2' });
		await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(2);
		await userEvent.click(page.getByRole('button', { name: 'Verpixeln' }));
		const panArea = document.querySelector<HTMLElement>('dialog [role="presentation"]')!;
		panArea.setPointerCapture = vi.fn();
		const rect = panArea.getBoundingClientRect();
		for (const [type, x, y] of [
			['pointerdown', rect.left, rect.top],
			['pointermove', rect.right, rect.bottom],
			['pointerup', rect.right, rect.bottom]
		] as const) {
			panArea.dispatchEvent(
				new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: y })
			);
		}
		await expect.poll(() => onPhotoReplaced.mock.calls.length).toBe(1);
		const pixelatedId = state.vehicle.photoIds[0];
		await expect.element(page.getByRole('button', { name: 'Rückgängig' })).toBeEnabled();

		await userEvent.click(page.getByRole('button', { name: 'Nächstes Foto' }));
		await expect.element(page.getByRole('img', { name: 'Beweisfoto 2 von 2' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Rückgängig' })).toBeDisabled();

		await userEvent.click(page.getByRole('button', { name: 'Vorheriges Foto' }));
		await userEvent.click(page.getByRole('button', { name: 'Rückgängig' }));

		await expect.poll(() => state.vehicle.photoIds).toEqual(['p1', 'p2']);
		expect(onPhotoReplaced).toHaveBeenLastCalledWith(
			pixelatedId,
			expect.objectContaining({ id: 'p1' })
		);
		await expect.element(page.getByRole('img', { name: 'Beweisfoto 1 von 2' })).toBeVisible();
	});

	it('öffnet die Lightbox nicht erneut, wenn sie während des Verpixelns geschlossen wurde', async () => {
		const original: PhotoEntry = {
			...makePhoto('p1'),
			blob: new Blob([PNG_BYTES], { type: 'image/png' })
		};
		const state = $state({
			pool: [original],
			vehicle: makeCompleteVehicle({ photoIds: ['p1'] })
		});
		const onPhotoReplaced = vi.fn((previousPhotoId: string, replacement: PhotoEntry) => {
			state.pool = state.pool.map((photo) => (photo.id === previousPhotoId ? replacement : photo));
			state.vehicle.photoIds = state.vehicle.photoIds.map((id) =>
				id === previousPhotoId ? replacement.id : id
			);
		});
		let finishPixelate: (blob: Blob) => void = () => {};
		vi.mocked(pixelatePhoto).mockImplementationOnce(
			() => new Promise<Blob>((resolve) => (finishPixelate = resolve))
		);
		await render(VehicleBlock, {
			...baseProps(),
			get vehicle() {
				return state.vehicle;
			},
			get pool() {
				return state.pool;
			},
			onPhotoReplaced,
			open: false
		});

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));
		const image = page.getByRole('img', { name: 'Beweisfoto 1 von 1' });
		await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(2);
		await userEvent.click(page.getByRole('button', { name: 'Verpixeln' }));
		const panArea = document.querySelector<HTMLElement>('dialog [role="presentation"]')!;
		panArea.setPointerCapture = vi.fn();
		const rect = panArea.getBoundingClientRect();
		for (const [type, x, y] of [
			['pointerdown', rect.left, rect.top],
			['pointermove', rect.right, rect.bottom],
			['pointerup', rect.right, rect.bottom]
		] as const) {
			panArea.dispatchEvent(
				new PointerEvent(type, { bubbles: true, pointerId: 1, clientX: x, clientY: y })
			);
		}
		await expect.poll(() => pixelatePhoto).toHaveBeenCalled();
		await userEvent.click(page.getByRole('button', { name: 'Vorschau schließen' }));
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

		finishPixelate(new Blob([PNG_BYTES], { type: 'image/png' }));

		await expect.poll(() => onPhotoReplaced.mock.calls.length).toBe(1);
		expect(state.vehicle.photoIds[0]).not.toBe('p1');
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('bietet ohne onPhotoReplaced kein Verpixeln an', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));

		await expect.element(page.getByRole('button', { name: 'Verpixeln' })).not.toBeInTheDocument();
	});

	it('bietet kein Blättern bei einem einzelnen Foto', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));

		await expect
			.element(page.getByRole('button', { name: 'Nächstes Foto' }))
			.not.toBeInTheDocument();
	});

	it('schreibt Behinderung, Gefährdung und Freitexte zurück ins Fahrzeug', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Ausmaß der Behinderung' }));
		await userEvent.click(page.getByRole('checkbox', { name: 'Gehweg stark eingeengt' }));
		await userEvent.click(page.getByRole('button', { name: 'Gefährdete Personen' }));
		await userEvent.click(page.getByRole('checkbox', { name: 'Kinder auf dem Schulweg' }));
		await userEvent.click(page.getByText('Weitere Angaben zum Vorfall (optional)'));
		await userEvent.fill(
			page.getByLabelText('Weitere Angaben zu gefährdeten Personen'),
			'Schulbeginn'
		);
		await userEvent.fill(
			page.getByLabelText('Weitere Angaben zum Vorfall (optional)'),
			'Anwohnerparkzone'
		);

		expect(vehicle.impairmentIds).toEqual(['gehweg-eingeengt']);
		expect(vehicle.endangeredPersonIds).toHaveLength(1);
		expect(vehicle.endangeredPersonsNote).toBe('Schulbeginn');
		expect(vehicle.notes).toBe('Anwohnerparkzone');
	});

	it('wählt „Halten/Parken, das andere behindert“ ab, sobald ein Verstoß die Behinderung abdeckt', async () => {
		const vehicle = $state({
			...createEmptyVehicle('v-fallback'),
			incidentTypeIds: ['sorgfalt-behinderung']
		});
		await render(VehicleBlock, { ...baseProps(), vehicle });
		const fallback = page.getByRole('checkbox', { name: 'Halten/Parken, das andere behindert' });
		await expect.element(fallback).toBeChecked();

		await userEvent.click(page.getByRole('checkbox', { name: 'Halten/Parken auf dem Gehweg' }));

		expect(vehicle.incidentTypeIds).toEqual(['gehweg']);
		await expect.element(fallback).not.toBeChecked();
		await expect.element(fallback).toHaveAttribute('aria-disabled', 'true');
		await expect
			.element(fallback)
			.toHaveAccessibleDescription(
				'Entfällt, weil die gewählten Verstöße die Behinderung schon erfassen.'
			);
		await expect
			.element(
				page
					.getByRole('status')
					.filter({ hasText: '„Halten/Parken, das andere behindert“ abgewählt.' })
			)
			.toBeInTheDocument();

		await userEvent.click(page.getByRole('checkbox', { name: 'Halten/Parken auf dem Gehweg' }));
		await expect.element(fallback).not.toHaveAttribute('aria-disabled');
	});

	it('lässt „Halten/Parken, das andere behindert“ per Tastatur nicht anhaken, wenn ein Verstoß die Behinderung abdeckt', async () => {
		const vehicle = $state({
			...createEmptyVehicle('v-fallback-keyboard'),
			incidentTypeIds: ['gehweg']
		});
		await render(VehicleBlock, { ...baseProps(), vehicle });
		const fallback = page.getByRole('checkbox', { name: 'Halten/Parken, das andere behindert' });
		await expect.element(fallback).toHaveAttribute('aria-disabled', 'true');

		fallback.element().focus();
		await expect.element(fallback).toHaveFocus();
		await userEvent.keyboard(' ');

		await expect.element(fallback).not.toBeChecked();
		expect(vehicle.incidentTypeIds).toEqual(['gehweg']);
	});

	it('zeigt die optionalen Abschnitte und den vollständigen Tatort zugeklappt', async () => {
		await render(VehicleBlock, { ...baseProps(), vehicle: makeCompleteVehicle() });

		for (const name of ['Gefährdete Personen', 'Ausmaß der Behinderung', /^Tatort/]) {
			await expect
				.element(page.getByRole('button', { name }))
				.toHaveAttribute('aria-expanded', 'false');
		}
		await expect
			.element(page.getByRole('button', { name: /^Verstöße/ }))
			.toHaveAttribute('aria-expanded', 'true');
	});

	it('springt aus der Liste „Noch nicht einklappbar“ zum fehlenden Feld', async () => {
		await render(VehicleBlock, {
			...baseProps(),
			vehicle: makeCompleteVehicle({ color: '' })
		});

		await userEvent.click(page.getByRole('button', { name: /^Farbe ist erforderlich/ }));

		expect(document.activeElement?.id).toMatch(/^color-/);
	});

	it('übernimmt das in der Foto-Vorschau gelesene Kennzeichen ins Fahrzeug', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg vergrößern' }));
		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Foto-Vorschau' })
				.getByRole('button', { name: 'Aus Foto lesen' })
		);

		await expect.poll(() => vehicle.licensePlate).toBe('K-XY123');
	});

	it('gibt die Auswahl wieder frei, sobald ein Foto abgewählt wird', async () => {
		const pool = ['p1', 'p2', 'p3', 'p4'].map((id) => makePhoto(id));
		const vehicle = $state({ ...createEmptyVehicle('v-swap'), photoIds: ['p1', 'p2', 'p3'] });

		await render(VehicleBlock, { ...baseProps(), vehicle, pool, maxPhotos: 3 });

		await userEvent.click(page.getByRole('button', { name: 'Foto p1.jpg auswählen' }));
		const freed = page.getByRole('button', { name: 'Foto p4.jpg auswählen' });
		await expect.element(freed).not.toHaveAttribute('aria-disabled');
		await userEvent.click(freed);
		await expect.element(freed).toHaveAttribute('aria-pressed', 'true');
		expect(vehicle.photoIds).toEqual(['p2', 'p3', 'p4']);
	});

	it('entfernt ein bereits ausgewähltes Foto erneut bei Klick', async () => {
		const vehicle = $state(createEmptyVehicle('v-photos-2'));
		const pool = [makePhoto('p1')];
		const onPhotoToggled = vi.fn();

		await render(VehicleBlock, { ...baseProps(), vehicle, pool, maxPhotos: 2, onPhotoToggled });

		const button1 = page.getByRole('button', { name: 'Foto p1.jpg auswählen' });
		await userEvent.click(button1);
		await expect.element(button1).toHaveAttribute('aria-pressed', 'true');

		await userEvent.click(button1);
		await expect.element(button1).toHaveAttribute('aria-pressed', 'false');
		expect(onPhotoToggled).toHaveBeenLastCalledWith('p1', false);
		expect(vehicle.photoIds).toEqual([]);
	});

	it('schreibt das Kennzeichen beim Tippen automatisch groß und erhält die Cursorposition', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const input = document.getElementById('licensePlate-vehicle-1') as HTMLInputElement;
		input.focus();
		input.value = 'k-ab1234';
		input.setSelectionRange(3, 3);
		input.dispatchEvent(new Event('input', { bubbles: true }));

		expect(input.value).toBe('K-AB1234');
		expect(input.selectionStart).toBe(3);
		expect(input.selectionEnd).toBe(3);
		expect(vehicle.licensePlate).toBe('K-AB1234');
	});

	it('normalisiert das Kennzeichen beim Verlassen des Feldes', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: 'K AB 1234' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const input = document.getElementById('licensePlate-vehicle-1') as HTMLInputElement;
		input.focus();
		input.blur();

		expect(vehicle.licensePlate).toBe('K-AB1234');
	});

	it('leert endTime beim Wechsel von Parkverstoß zu Halteverstoß', async () => {
		const vehicle = $state(makeCompleteVehicle({ timeMode: 'parkverstoss', endTime: '10:30' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });
		await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

		const halteverstossOption = page.getByRole('radio', { name: 'Halteverstoß (Einzelzeitpunkt)' });
		await userEvent.click(halteverstossOption);

		expect(vehicle.timeMode).toBe('halteverstoss');
		expect(vehicle.endTime).toBe('');
	});

	it('zeigt bei Parkverstoß zusätzlich das Bis-Feld und den Mindestparkzeit-Hinweis', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });
		await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

		const parkverstossOption = page.getByRole('radio', {
			name: 'Parkverstoß (Zeitraum, mind. 4 Min.)'
		});
		await userEvent.click(parkverstossOption);

		expect(vehicle.timeMode).toBe('parkverstoss');
		await expect.element(page.getByText(/mindestens 4 Minuten durchgängig/i)).toBeInTheDocument();
		const endTimeField = page.getByLabelText(/^Bis\b/);
		await expect.element(endTimeField).toBeInTheDocument();

		await userEvent.fill(endTimeField, '10:45');
		expect(vehicle.endTime).toBe('10:45');
	});

	it('zeigt die per buildEmailBody generierte Vorschau bei vollständigen Angaben', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const previewButton = page.getByRole('button', { name: 'Vorschau' });
		await expect.element(previewButton).toHaveAttribute('aria-disabled', 'false');
		await expect.element(previewButton).not.toHaveAttribute('aria-describedby');
		await userEvent.click(previewButton);

		const expected = city.buildEmailBody(
			buildEmailTemplateInput({
				profile,
				city: CITIES.koeln,
				vehicle,
				incidentTypes: resolveVehicleIncidentTypes(vehicle),
				photoCount: vehicle.photoIds.length,
				vehicleIndex: 1,
				vehicleTotal: 1
			})
		);

		await expect.element(page.getByText(expected.subject)).toBeInTheDocument();
		await expect.element(page.getByRole('dialog')).toContainHTML(expected.body.split('\n')[0]);
	});

	it('zeigt in der Vorschau den Empfänger der Stadt des Tatorts', async () => {
		const vehicle = $state(
			makeCompleteVehicle({ locationPostcode: '53721', locationCity: 'Siegburg' })
		);
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Vorschau' }));

		const dialog = page.getByRole('dialog');
		await expect.element(dialog.getByText('buergeramt@siegburg.example.org')).toBeInTheDocument();
		await expect.element(dialog).toMatchTextContent('§ 105 Abs. 1 OWiG');
	});

	it('richtet die Vorschau nach einer manuell gewählten Bußgeldstelle', async () => {
		const vehicle = $state(makeCompleteVehicle({ cityId: 'bonn' }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Vorschau' }));

		const dialog = page.getByRole('dialog');
		await expect.element(dialog.getByText('buergeramt@bonn.example.org')).toBeInTheDocument();
		await expect.element(dialog).not.toMatchTextContent('§ 105 Abs. 1 OWiG');
	});

	it('sperrt die Vorschau fokussierbar und verweist auf die fehlenden Angaben, solange Pflichtfelder fehlen', async () => {
		const vehicle = $state(createEmptyVehicle('v-incomplete'));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [] });

		const previewButton = page.getByRole('button', { name: 'Vorschau' });
		await expect.element(previewButton).toHaveAttribute('aria-disabled', 'true');
		previewButton.element().focus();
		await expect.element(previewButton).toHaveFocus();
		await expect
			.element(previewButton)
			.toHaveAccessibleDescription(/Noch nicht einklappbar, bitte prüfen/);
		// force: Playwright wartet sonst, bis ein aria-disabled-Button „aktiv“ wird.
		await userEvent.click(previewButton, { force: true });
		await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
	});

	it('entfernt auch das einzige Fahrzeug per Rückfrage', async () => {
		const vehicle = $state(makeCompleteVehicle());
		const onRemove = vi.fn();
		await render(VehicleBlock, { ...baseProps(), vehicle, total: 1, onRemove });

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await expect
			.element(page.getByText('Dieser Datensatz und alle Fotos werden unwiderruflich entfernt.'))
			.toBeInTheDocument();
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		expect(onRemove).toHaveBeenCalledTimes(1);
	});

	it('entfernt das Fahrzeug per Rückfrage, wenn weitere Fahrzeuge existieren', async () => {
		const vehicle = $state(makeCompleteVehicle());
		const onRemove = vi.fn();
		await render(VehicleBlock, { ...baseProps(), vehicle, total: 2, onRemove });

		const removeButton = page.getByRole('button', { name: 'Vorfall entfernen' });
		await userEvent.click(removeButton);

		const confirmButton = page.getByRole('button', { name: 'Entfernen', exact: true });
		await userEvent.click(confirmButton);

		expect(onRemove).toHaveBeenCalledTimes(1);
	});

	it('bricht die Rückfrage per Abbrechen ohne Callback-Aufruf ab', async () => {
		const vehicle = $state(makeCompleteVehicle());
		const onRemove = vi.fn();
		await render(VehicleBlock, { ...baseProps(), vehicle, total: 1, onRemove });

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));

		expect(onRemove).not.toHaveBeenCalled();
	});

	it('klappt bei vollständigen Angaben ein und öffnet sich automatisch wieder, wenn Angaben fehlen', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const finishButton = page.getByRole('button', { name: 'Fertig' });
		await userEvent.click(finishButton);

		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();

		// Angaben werden nachträglich unvollständig (z.B. Foto extern aus dem Pool entfernt) —
		// die Karte muss automatisch wieder aufklappen statt unvollständige Angaben zu verstecken.
		vehicle.licensePlate = '';

		await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
	});

	it('zeigt fehlende Pflichtfelder als Hinweisliste, solange die Karte offen und unvollständig ist', async () => {
		const vehicle = $state(createEmptyVehicle('v-missing'));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [] });

		const status = page.getByRole('status');
		await expect
			.element(status.getByText('Noch nicht einklappbar, bitte prüfen:'))
			.toBeInTheDocument();
		await expect.element(status.getByText('Bitte Kennzeichen angeben.')).toBeInTheDocument();
	});

	it('verhindert das Einklappen per Fertig-Button, solange Angaben fehlen', async () => {
		const vehicle = $state(createEmptyVehicle('v-missing-2'));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [] });

		const finishButton = page.getByRole('button', { name: 'Fertig' });
		await expect.element(finishButton).toHaveAttribute('aria-disabled', 'true');
		finishButton.element().focus();
		await expect.element(finishButton).toHaveFocus();
		await expect
			.element(finishButton)
			.toHaveAccessibleDescription(/Noch nicht einklappbar, bitte prüfen/);
		await userEvent.click(finishButton, { force: true });
		await expect.element(finishButton).toHaveAttribute('aria-expanded', 'true');
	});

	it('zeigt „Angaben unvollständig“ im eingeklappten Zustand nach dem Versuch bei einer Lücke', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			open: false,
			errors: { licensePlate: 'Bitte Kennzeichen angeben.' }
		});

		await expect.element(page.getByText('Angaben unvollständig')).toBeInTheDocument();
	});

	it('nimmt „Angaben unvollständig“ nach der Korrektur zurück', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			open: false,
			errors: { licensePlate: 'Bitte Kennzeichen angeben.' }
		});
		await expect.element(page.getByText('Angaben unvollständig')).toBeInTheDocument();

		vehicle.licensePlate = 'K-AB1234';
		await expect.element(page.getByText('Angaben unvollständig')).not.toBeInTheDocument();
	});

	it('zeigt „Angaben unvollständig“ bei einem nach dem Versuch hinzugekommenen Vorfall nicht', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
		await render(VehicleBlock, { ...baseProps(), vehicle, checked: false, open: false });

		await expect.element(page.getByText('Angaben unvollständig')).not.toBeInTheDocument();
	});

	it('zählt einen unbekannten Behinderungs-Eintrag nicht zu „Angaben unvollständig“', async () => {
		const vehicle = $state(makeCompleteVehicle({ impairmentIds: ['gibt-es-nicht'] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			open: false,
			errors: { impairmentIds: 'Unbekannte Angabe zur Behinderung.' }
		});

		await expect.element(page.getByText('Angaben unvollständig')).not.toBeInTheDocument();
	});

	it('meldet einen vollständigen Vorfall mit leerem Fehlerobjekt nicht als unvollständig', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle, errors: {} });

		await userEvent.click(page.getByRole('button', { name: 'Fertig' }));

		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
		await expect.element(page.getByText('Angaben unvollständig')).not.toBeInTheDocument();
	});

	it('zeigt Feldfehler aus dem errors-Prop an', async () => {
		const vehicle = $state(makeCompleteVehicle({ licensePlate: 'XYZ' }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			errors: { licensePlate: 'Kennzeichen wirkt ungültig.' }
		});

		await expect
			.element(page.getByRole('alert').filter({ hasText: 'Kennzeichen wirkt ungültig' }))
			.toBeInTheDocument();
	});

	it('zeigt einen geocodeWarning-Hinweis, wenn gesetzt', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			geocodeWarning: 'Adresse konnte nicht ermittelt werden.'
		});

		await expect
			.element(page.getByText('Adresse konnte nicht ermittelt werden.'))
			.toBeInTheDocument();
	});

	it('zeigt einen Hinweis, wenn der Foto-Pool leer ist', async () => {
		const vehicle = $state(createEmptyVehicle('v-empty-pool'));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [] });

		await expect.element(page.getByText('Zuerst oben ein Foto hinzufügen.')).toBeInTheDocument();
	});

	it('schaltet Verstoßarten per Checkbox um', async () => {
		const vehicle = $state(makeCompleteVehicle({ incidentTypeIds: [] }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const checkbox = page.getByRole('checkbox', {
			// Ohne Anker träfe der Name auch „… im Halteverbot „Feuerwehranfahrtszone““.
			name: /^Halten\/Parken im Halteverbot(?! „)/
		});
		await userEvent.click(checkbox);
		expect(vehicle.incidentTypeIds).toContain('halteverbot');

		await userEvent.click(checkbox);
		expect(vehicle.incidentTypeIds).not.toContain('halteverbot');
	});

	it('zeigt den Titel "Vorfall N" bei mehreren Fahrzeugen und "Vorfall" bei einem einzelnen', async () => {
		const vehicle = $state(makeCompleteVehicle());
		const { unmount } = await render(VehicleBlock, { ...baseProps(), vehicle, total: 1 });
		await expect.element(page.getByRole('heading', { name: 'Vorfall' })).toBeInTheDocument();
		await unmount();

		await render(VehicleBlock, { ...baseProps(), vehicle, total: 2, index: 1 });
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();
	});

	it('schließt die Karte per Enter-Taste in einem Feld, sofern vollständig', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		document.getElementById(`licensePlate-${vehicle.id}`)?.focus();
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
	});

	it('fügt bei Enter in „Weitere Angaben zum Vorfall“ einen Zeilenumbruch ein, statt die Karte zu schließen', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByText('Weitere Angaben zum Vorfall (optional)'));
		const notesField = document.getElementById(`notes-${vehicle.id}`) as HTMLTextAreaElement;
		notesField.focus();
		await userEvent.keyboard('Zeile 1{Enter}Zeile 2');

		expect(vehicle.notes).toBe('Zeile 1\nZeile 2');
		await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
	});

	it('begrenzt die Freitexte und zeigt deren Fehler am Feld', async () => {
		const tooLong = 'x'.repeat(2001);
		const vehicle = $state(
			makeCompleteVehicle({
				endangeredPersonIds: ['fussgaenger'],
				endangeredPersonsNote: tooLong,
				notes: tooLong
			})
		);
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { notes: 'Höchstens 2000 Zeichen.', endangeredPersonsNote: 'Höchstens 2000 Zeichen.' }
		});

		for (const field of ['notes', 'endangeredPersonsNote']) {
			const textarea = document.getElementById(`${field}-${vehicle.id}`);
			expect(textarea?.getAttribute('maxlength')).toBe('2000');
			expect(textarea?.getAttribute('aria-invalid')).toBe('true');
			expect(textarea?.getAttribute('aria-describedby')).toContain(`${field}-${vehicle.id}-error`);
		}
		await expect.element(page.getByText('Höchstens 2000 Zeichen.').nth(1)).toBeInTheDocument();
	});

	it('nimmt den Pflicht-Fehler der Beschreibung zurück, sobald sie ausgefüllt ist', async () => {
		const vehicle = $state(makeCompleteVehicle({ endangeredPersonIds: ['fussgaenger'] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { endangeredPersonsNote: 'Bitte beschreibe kurz, wer gefährdet wurde.' }
		});
		const fieldError = () => document.getElementById(`endangeredPersonsNote-${vehicle.id}-error`);
		expect(fieldError()).toMatchTextContent('Bitte beschreibe kurz, wer gefährdet wurde.');

		await userEvent.fill(
			page.getByLabelText('Weitere Angaben zu gefährdeten Personen'),
			'Kinder auf dem Schulweg'
		);

		await expect.poll(fieldError).toBeNull();
	});

	it('lässt die Karte bei Enter-Taste in einem Feld offen, solange Angaben fehlen', async () => {
		const vehicle = $state(createEmptyVehicle('vehicle-incomplete-enter'));
		await render(VehicleBlock, { ...baseProps(), vehicle, pool: [] });

		document.getElementById(`licensePlate-${vehicle.id}`)?.focus();
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
	});

	it('schließt den Vorschau-Dialog über den Schließen-Button', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Vorschau' }));
		const previewDialog = document
			.getElementById('preview-dialog-title-vehicle-1')
			?.closest('dialog') as HTMLDialogElement;
		expect(previewDialog.open).toBe(true);

		await userEvent.click(page.getByRole('button', { name: 'Schließen' }));
		expect(previewDialog.open).toBe(false);
	});

	it('zeigt einen Fehler zur Foto-Auswahl aus dem errors-Prop an', async () => {
		const vehicle = $state(makeCompleteVehicle({ photoIds: [] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { photoIds: 'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.' }
		});

		await expect
			.element(
				page
					.getByRole('alert')
					.filter({ hasText: 'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.' })
			)
			.toBeInTheDocument();
	});

	it('zeigt einen Fehler zur Verstoßart aus dem errors-Prop an', async () => {
		const vehicle = $state(makeCompleteVehicle({ incidentTypeIds: [] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { incidentTypeIds: 'Mindestens eine Verstoßart ist erforderlich.' }
		});

		await expect
			.element(
				page.getByRole('alert').filter({ hasText: 'Mindestens eine Verstoßart ist erforderlich.' })
			)
			.toBeInTheDocument();
	});

	it('nimmt den Fehler zur Verstoßart zurück, sobald eine gewählt ist, und zeigt ihn bei erneuter Leerung wieder', async () => {
		const vehicle = $state(makeCompleteVehicle({ incidentTypeIds: [] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { incidentTypeIds: 'Mindestens eine Verstoßart ist erforderlich.' }
		});
		const fieldError = () => document.getElementById(`incidentTypeIds-${vehicle.id}-error`);
		expect(fieldError()).toMatchTextContent('Mindestens eine Verstoßart ist erforderlich.');

		vehicle.incidentTypeIds = ['halteverbot'];
		await expect.poll(fieldError).toBeNull();

		vehicle.incidentTypeIds = [];
		await expect.poll(fieldError).not.toBeNull();
	});

	it('zeigt nach dem Versuch auch ohne Fehler im Snapshot den Live-Fehler der Verstoßart', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle, checked: true, errors: {} });
		const fieldError = () => document.getElementById(`incidentTypeIds-${vehicle.id}-error`);
		expect(fieldError()).toBeNull();

		vehicle.incidentTypeIds = [];

		await expect.poll(fieldError).not.toBeNull();
	});

	it('zeigt vor dem Versuch keinen Live-Fehler der Verstoßart', async () => {
		const vehicle = $state(makeCompleteVehicle({ incidentTypeIds: [] }));
		await render(VehicleBlock, { ...baseProps(), vehicle });

		expect(document.getElementById(`incidentTypeIds-${vehicle.id}-error`)).toBeNull();
	});

	it('nimmt den Fehler zur Foto-Auswahl zurück, sobald ein Foto gewählt ist', async () => {
		const vehicle = $state(makeCompleteVehicle({ photoIds: [] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { photoIds: 'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.' }
		});
		const message = page
			.getByRole('alert')
			.filter({ hasText: 'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.' });
		await expect.element(message).toBeInTheDocument();

		vehicle.photoIds = ['photo-1'];

		await expect.element(message).not.toBeInTheDocument();
	});

	it('verknüpft Hinweis und Fehler der Verstoßart per aria-describedby mit der Gruppe', async () => {
		const vehicle = $state(makeCompleteVehicle({ incidentTypeIds: [] }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			checked: true,
			errors: { incidentTypeIds: 'Mindestens eine Verstoßart ist erforderlich.' }
		});

		await expect
			.element(page.getByRole('group', { name: /Verstöße/ }))
			.toHaveAttribute(
				'aria-describedby',
				`incidentTypeIds-${vehicle.id}-hint incidentTypeIds-${vehicle.id}-error`
			);
	});

	it('reicht die PLZ aus „Deine Angaben“ an die Adresssuche des Tatorts weiter', async () => {
		const vehicle = $state(makeCompleteVehicle({ locationStreet: '', locationPostcode: '' }));
		await render(VehicleBlock, {
			...baseProps(),
			vehicle,
			profile: { ...profile, addressPostcode: '26121' }
		});

		await userEvent.fill(page.getByRole('combobox', { name: 'Straße' }), 'Lange');

		await expect
			.poll(() => mockedFetchAddressSuggestions.mock.lastCall)
			.toEqual(['Lange', 'oldenburg']);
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
		const vehicle = $state(
			makeCompleteVehicle({
				locationStreet: '',
				locationHouseNumber: '',
				locationPostcode: '',
				locationCity: ''
			})
		);
		await render(VehicleBlock, { ...baseProps(), vehicle });

		const streetInput = page.getByRole('combobox', { name: 'Straße' });
		await userEvent.fill(streetInput, 'Domklo');

		const option = page.getByRole('option', { name: 'Domkloster 4, 50667 Köln' });
		await expect.element(option).toBeInTheDocument();
		await userEvent.click(option);

		expect(vehicle.locationStreet).toBe('Domkloster');
		expect(vehicle.locationHouseNumber).toBe('4');
		expect(vehicle.locationPostcode).toBe('50667');
		expect(vehicle.locationCity).toBe('Köln');
	});

	it('öffnet die Karte über den Bearbeiten-Button wieder', async () => {
		const vehicle = $state(makeCompleteVehicle());
		await render(VehicleBlock, { ...baseProps(), vehicle });

		await userEvent.click(page.getByRole('button', { name: 'Fertig' }));
		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Bearbeiten' }));

		await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
	});
	it('kennzeichnet die Fotoauswahl für Screenreader als Pflichtfeld', async () => {
		await render(VehicleBlock, { ...baseProps(), vehicle: makeCompleteVehicle() });

		const heading = page.getByText('Fotos mit diesem Fahrzeug', { exact: false }).first();
		await expect.element(heading).toMatchTextContent('(Pflichtfeld)');
		expect(document.querySelector('p [aria-hidden="true"]')?.textContent).toBe('*');
	});

	describe('Erwähnung früherer Meldungen', () => {
		const report = {
			date: '2026-12-03',
			time: '18:15',
			location: 'Domkloster 4, 50667 Köln',
			source: 'incident' as const
		};
		const finder = { find: vi.fn().mockResolvedValue([report]) };

		it('behält die Einwilligung beim ersten Lauf, etwa nach dem Wiederherstellen eines Entwurfs', async () => {
			const vehicle = $state(makeCompleteVehicle({ mentionPreviousReports: true }));
			await render(VehicleBlock, {
				...baseProps(),
				get vehicle() {
					return vehicle;
				},
				previousReportFinder: finder
			});

			await expect.element(page.getByRole('checkbox', { name: /Frühere Anzeigen/ })).toBeChecked();
			expect(vehicle.mentionPreviousReports).toBe(true);
		});

		it('protokolliert einen Fehler bei der Suche und bietet dann keine Einwilligung an', async () => {
			const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
			const failure = new Error('Historie nicht lesbar');
			const failingFinder = { find: vi.fn().mockRejectedValue(failure) };
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, {
				...baseProps(),
				get vehicle() {
					return vehicle;
				},
				previousReportFinder: failingFinder
			});

			await expect
				.poll(() => consoleError.mock.calls.map((call) => call[0]))
				.toContain('Frühere Meldungen konnten nicht ermittelt werden');
			expect(consoleError).toHaveBeenCalledWith(
				'Frühere Meldungen konnten nicht ermittelt werden',
				failure
			);
			expect(page.getByRole('checkbox', { name: /Frühere Anzeigen/ }).query()).toBeNull();
			consoleError.mockRestore();
		});

		it('setzt die Einwilligung zurück, sobald das Kennzeichen ein anderes Fahrzeug meint', async () => {
			const vehicle = $state(makeCompleteVehicle({ mentionPreviousReports: true }));
			await render(VehicleBlock, {
				...baseProps(),
				get vehicle() {
					return vehicle;
				},
				previousReportFinder: finder
			});
			await expect.element(page.getByRole('checkbox', { name: /Frühere Anzeigen/ })).toBeChecked();

			vehicle.licensePlate = 'M-XY9876';

			await expect.poll(() => vehicle.mentionPreviousReports).toBe(false);
		});

		it('behält die Einwilligung, wenn sich nur die Schreibweise desselben Kennzeichens ändert', async () => {
			const vehicle = $state(makeCompleteVehicle({ mentionPreviousReports: true }));
			await render(VehicleBlock, {
				...baseProps(),
				get vehicle() {
					return vehicle;
				},
				previousReportFinder: finder
			});
			await expect.element(page.getByRole('checkbox', { name: /Frühere Anzeigen/ })).toBeChecked();

			vehicle.licensePlate = 'k ab 1234';
			// tick() lässt den Effekt zum Zurücksetzen laufen, bevor geprüft wird.
			await tick();

			expect(vehicle.mentionPreviousReports).toBe(true);
		});
	});

	describe('open (bindbar)', () => {
		it('ist ohne Vorgabe aufgeklappt', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, { ...baseProps(), vehicle });

			await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
		});

		it('startet zugeklappt, wenn open=false übergeben wird', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

			await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
		});

		it('meldet Zu- und Aufklappen an den gebundenen Wert', async () => {
			const vehicle = $state(makeCompleteVehicle());
			let isOpen = $state(true);
			const readOpen = () => isOpen;
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				get open() {
					return isOpen;
				},
				set open(value: boolean) {
					isOpen = value;
				}
			});

			await userEvent.click(page.getByRole('button', { name: 'Fertig' }));
			expect(readOpen()).toBe(false);

			await userEvent.click(page.getByRole('button', { name: 'Bearbeiten' }));
			expect(readOpen()).toBe(true);
		});

		it('klappt eine zugeklappte, aber unvollständige Karte wieder auf und meldet es', async () => {
			const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
			let isOpen = $state(false);
			const readOpen = () => isOpen;
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				get open() {
					return isOpen;
				},
				set open(value: boolean) {
					isOpen = value;
				}
			});

			await expect.poll(readOpen).toBe(true);
		});

		it('sperrt Fertig nach dem automatischen Aufklappen und verweist auf die fehlenden Angaben', async () => {
			const vehicle = $state(makeCompleteVehicle({ licensePlate: '' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

			const doneButton = page.getByRole('button', { name: 'Fertig' });
			await expect.element(doneButton).toHaveAttribute('aria-expanded', 'true');
			await expect.element(doneButton).toHaveAttribute('aria-disabled', 'true');
			await expect
				.element(doneButton)
				.toHaveAccessibleDescription(/Noch nicht einklappbar, bitte prüfen/);
			await expect
				.element(page.getByRole('button', { name: 'Vorschau' }))
				.toHaveAccessibleDescription(/Noch nicht einklappbar, bitte prüfen/);
		});

		it('klappt eine zugeklappte Karte ohne Fotos wieder auf', async () => {
			const vehicle = $state(makeCompleteVehicle({ photoIds: [] }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

			await expect.element(page.getByRole('button', { name: 'Fertig' })).toBeInTheDocument();
		});
	});
	describe('Kennzeichen in der Foto-Vorschau', () => {
		it('zeigt in der Vorschau ein Kennzeichenfeld mit dem aktuellen Wert', async () => {
			const vehicle = $state(makeCompleteVehicle({ licensePlate: 'K-AB1234' }));
			await render(VehicleBlock, { ...baseProps(), vehicle });

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg vergrößern' }));

			const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
			await expect.element(dialog.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
		});

		it('schreibt eine Eingabe in der Vorschau normalisiert ins Fahrzeug', async () => {
			const vehicle = $state(makeCompleteVehicle({ licensePlate: 'K-AB1234' }));
			await render(VehicleBlock, { ...baseProps(), vehicle });
			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg vergrößern' }));

			const field = page
				.getByRole('dialog', { name: 'Foto-Vorschau' })
				.getByLabelText('Kennzeichen');
			await userEvent.fill(field, 'm ab 99');
			expect(vehicle.licensePlate).toBe('M AB 99');
			await userEvent.tab();

			expect(vehicle.licensePlate).toBe('M-AB99');
		});

		it('zeigt „Aus Foto lesen“ am Formularfeld nur mit Foto und öffnet die Vorschau mit dem ersten Foto', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, { ...baseProps(), vehicle });

			await userEvent.click(page.getByRole('button', { name: 'Aus Foto lesen' }));

			const dialog = page.getByRole('dialog', { name: 'Foto-Vorschau' });
			await expect.element(dialog.getByLabelText('Kennzeichen')).toBeVisible();
			await expect.element(dialog.getByRole('button', { name: 'Aus Foto lesen' })).toBeVisible();
		});

		it('bietet „Aus Foto lesen“ ohne zugeordnetes Foto nicht an', async () => {
			const vehicle = $state(makeCompleteVehicle({ photoIds: [] }));
			await render(VehicleBlock, { ...baseProps(), vehicle });

			await expect
				.element(page.getByRole('button', { name: 'Aus Foto lesen' }))
				.not.toBeInTheDocument();
		});
	});

	describe('Wechsel der Bußgeldstelle durch die PLZ', () => {
		const switchNotice = 'Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.';
		const citySelect = () => page.getByRole('combobox', { name: 'Bußgeldstelle' });
		// Ein vollständiger Tatort startet zugeklappt.
		const openLocation = () => userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

		it('verwirft die manuelle Wahl bei geöffneter Karte und meldet den Wechsel', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53111', cityId: 'koeln' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: true });
			await openLocation();

			await userEvent.fill(page.getByLabelText('PLZ'), '53721');

			expect(vehicle.cityId).toBeUndefined();
			await expect.element(citySelect()).toHaveValue('');
			await expect
				.element(page.getByRole('status').filter({ hasText: switchNotice }))
				.toBeInTheDocument();
		});

		it('wechselt auch bei zugeklappter Karte und zeigt den Hinweis in der Kompaktansicht', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53111', cityId: 'koeln' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: false });

			vehicle.locationPostcode = '53721';

			await vi.waitFor(() => expect(vehicle.cityId).toBeUndefined());
			await expect
				.element(page.getByRole('status').filter({ hasText: switchNotice }))
				.toBeInTheDocument();
		});

		it('behält den Hinweis, wenn die Karte danach aufgeklappt wird', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53111', cityId: 'koeln' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: false });
			vehicle.locationPostcode = '53721';
			await vi.waitFor(() => expect(vehicle.cityId).toBeUndefined());

			await userEvent.click(page.getByRole('button', { name: /Bearbeiten/ }));

			await expect.element(page.getByText(switchNotice)).toBeInTheDocument();
		});

		it('lässt die Wahl bei passender oder unvollständiger PLZ stehen', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53111', cityId: 'bonn' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: true });
			await openLocation();

			await userEvent.fill(page.getByLabelText('PLZ'), '537');
			await userEvent.fill(page.getByLabelText('PLZ'), '53113');

			expect(vehicle.cityId).toBe('bonn');
			await expect.element(page.getByText('wegen der PLZ')).not.toBeInTheDocument();
		});

		it('nimmt den Hinweis zurück, sobald der Melder selbst eine Bußgeldstelle wählt', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53111', cityId: 'koeln' }));
			await render(VehicleBlock, { ...baseProps(), vehicle, open: true });
			await openLocation();
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');
			await expect.element(page.getByText(switchNotice)).toBeInTheDocument();

			await userEvent.selectOptions(citySelect(), 'koeln');

			expect(vehicle.cityId).toBe('koeln');
			await expect.element(page.getByText(switchNotice)).not.toBeInTheDocument();
		});

		it('übernimmt Hinweis und PLZ-Stand vom Aufrufer, damit ein Neuaufbau der Karte nichts verliert', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53721' }));
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				open: true,
				citySwitch: { postcode: '53721', notice: switchNotice }
			});

			await expect
				.element(page.getByRole('status').filter({ hasText: switchNotice }))
				.toBeVisible();
			expect(vehicle.cityId).toBeUndefined();
		});

		it('erkennt einen PLZ-Wechsel, der zwischen zwei Aufbauten der Karte geschah', async () => {
			const vehicle = $state(makeCompleteVehicle({ locationPostcode: '53721', cityId: 'koeln' }));
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				open: true,
				citySwitch: { postcode: '53111', notice: null }
			});

			await vi.waitFor(() => expect(vehicle.cityId).toBeUndefined());
			await expect
				.element(page.getByRole('status').filter({ hasText: switchNotice }))
				.toBeVisible();
		});
	});

	describe('Bußgeldstelle ohne Empfänger', () => {
		const missingNotice =
			'Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt. Diese Anzeige kann nicht gesendet werden.';

		it('nennt den fehlenden Empfänger am Auswahlfeld und verknüpft den Hinweis', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				open: true,
				recipientEmailFor: () => null
			});
			await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

			await expect
				.element(page.getByRole('combobox', { name: 'Bußgeldstelle' }))
				.toHaveAccessibleDescription(missingNotice);
		});

		it('nennt den fehlenden Empfänger auch bei zugeklappter Karte', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, {
				...baseProps(),
				vehicle,
				open: false,
				recipientEmailFor: () => null
			});

			await expect
				.element(page.getByRole('status').filter({ hasText: missingNotice }))
				.toBeVisible();
		});

		it('schweigt, wenn die Bußgeldstelle einen Empfänger hat', async () => {
			const vehicle = $state(makeCompleteVehicle());
			await render(VehicleBlock, { ...baseProps(), vehicle, open: true });
			await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));

			await expect.element(page.getByText('kein Empfänger hinterlegt')).not.toBeInTheDocument();
		});
	});
});

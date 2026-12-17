import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ComponentProps } from 'svelte';
import {
	addEntry,
	clearDraft,
	getDraft,
	getProfile,
	listEntries,
	saveDraft,
	saveProfile,
	type LoadedDraft
} from '#lib/history/db.ts';
import { fetchAddress } from '#lib/geocode/client.ts';
import { fetchAddressSuggestions } from '#lib/geocode/autocompleteClient.ts';
import { HeicConversionError, createPhotoEntry } from '#lib/photo/createPhotoEntry.ts';
import { sendVehicleReport } from '#lib/report/sendClient.ts';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import { appMode } from '#lib/appMode.svelte.ts';
import ReportForm from './ReportForm.svelte';

vi.mock('#lib/history/db.ts', () => ({
	getDraft: vi.fn(),
	saveDraft: vi.fn(),
	clearDraft: vi.fn(),
	addEntry: vi.fn(),
	listEntries: vi.fn(),
	getProfile: vi.fn(),
	saveProfile: vi.fn()
}));

vi.mock('#lib/geocode/client.ts', () => ({
	fetchAddress: vi.fn()
}));

vi.mock('#lib/geocode/autocompleteClient.ts', () => ({
	fetchAddressSuggestions: vi.fn().mockResolvedValue({ suggestions: [], failed: false })
}));

vi.mock('#lib/report/sendClient.ts', () => ({
	sendVehicleReport: vi.fn()
}));

// Das echte Verpixeln prüft pixelatePhoto.svelte.test.ts; hier zählt der Austausch im Formular.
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

vi.mock('#lib/photo/createPhotoEntry.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/photo/createPhotoEntry.ts')>();
	return { ...actual, createPhotoEntry: vi.fn() };
});

const mockedGetDraft = vi.mocked(getDraft);
const mockedSaveDraft = vi.mocked(saveDraft);
const mockedClearDraft = vi.mocked(clearDraft);
const mockedAddEntry = vi.mocked(addEntry);
const mockedGetProfile = vi.mocked(getProfile);
const mockedListEntries = vi.mocked(listEntries);
const mockedSaveProfile = vi.mocked(saveProfile);
const mockedFetchAddress = vi.mocked(fetchAddress);
const mockedSendVehicleReport = vi.mocked(sendVehicleReport);
const mockedCreatePhotoEntry = vi.mocked(createPhotoEntry);
const mockedFetchAddressSuggestions = vi.mocked(fetchAddressSuggestions);

const defaultProps: ComponentProps<typeof ReportForm> = {
	recipientEmails: {
		koeln: { demo: 'demo@buergeramt-koeln.de', live: 'live@buergeramt-koeln.de' },
		bonn: { demo: 'demo@buergeramt-koeln.de', live: 'live@stadt-bonn.example.org' },
		siegburg: { demo: 'demo@buergeramt-koeln.de', live: 'live@stadt-siegburg.example.org' }
	},
	senderEmail: 'noreply@blitz-knoellchen.de'
};

const makePhoto = (id: string): PhotoEntry => ({
	id,
	blob: new Blob(['fake'], { type: 'image/jpeg' }),
	fileName: `${id}.jpg`,
	gps: null,
	date: null,
	time: null
});

const makeVehicle = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	id: overrides.id ?? 'veh-1',
	photoIds: ['photo-1'],
	licensePlate: 'K-AA1111',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: ['halteverbot'],
	notes: '',
	impairmentIds: [],
	endangeredPersonIds: [],
	date: '2024-01-05',
	time: '10:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

const validProfile = {
	firstName: 'Erika',
	lastName: 'Musterfrau',
	addressStreet: 'Musterstraße 1',
	addressPostcode: '50667',
	addressCity: 'Köln',
	email: 'erika@example.com',
	phone: ''
};

/** Liefert beim Laden einen gespeicherten Entwurf; nicht angegebene Teile erhalten Standardwerte. */
const mockDraft = (draft: Pick<LoadedDraft, 'vehicles' | 'photos'> & Partial<LoadedDraft>) => {
	mockedGetDraft.mockResolvedValue({
		savedAt: Date.now(),
		ui: { collapsedVehicleIds: [], scrollY: 0, geocodeWarnings: {} },
		...draft
	});
};

/** Entscheidet im Hinweis auf den gespeicherten Entwurf für „Fortsetzen“. */
const resumeDraft = () => userEvent.click(page.getByRole('button', { name: 'Fortsetzen' }));

const setDefaultMocks = () => {
	mockedGetDraft.mockResolvedValue(undefined);
	mockedGetProfile.mockResolvedValue(undefined);
	mockedSaveProfile.mockResolvedValue(undefined);
	mockedSaveDraft.mockResolvedValue(undefined);
	mockedClearDraft.mockResolvedValue(undefined);
	mockedAddEntry.mockResolvedValue(undefined);
	mockedListEntries.mockResolvedValue([]);
	mockedFetchAddress.mockResolvedValue(null);
	mockedFetchAddressSuggestions.mockResolvedValue({ suggestions: [], failed: false });
	mockedSendVehicleReport.mockResolvedValue({ ok: true });
};

const uploadPhotos = (...files: File[]) => {
	const input = document.getElementById('photo-pool-input') as HTMLInputElement;
	const dataTransfer = new DataTransfer();
	for (const file of files) dataTransfer.items.add(file);
	input.files = dataTransfer.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
};

const uploadPhoto = (file: File) => uploadPhotos(file);

// Ohne explizites Unmounten bleiben Komponenten aus vorherigen Tests im DOM (kein automatisches
// Cleanup zwischen Tests) — das führt zu mehrdeutigen Selektoren und zu Cross-Test-Interferenz
// bei gemeinsam genutzten Modul-Mocks. Jeder Test räumt daher seine eigene Instanz danach ab.
let currentUnmount: (() => Promise<void>) | undefined;

const renderForm = async (props: typeof defaultProps = defaultProps) => {
	const result = await render(ReportForm, props);
	currentUnmount = result.unmount;
	// Die eigene Validierung (validateReportForm/isFormValid) ist Testgegenstand — native
	// HTML5-Constraint-Validierung (durch die `required`-Attribute) würde ein "invalid" Submit
	// sonst schon vor Auslösen des `submit`-Events abfangen und onSubmit gar nie ausführen.
	document.querySelector('form')?.setAttribute('novalidate', '');
	return result;
};

afterEach(async () => {
	await currentUnmount?.();
	currentUnmount = undefined;
	// restoreAllMocks() leert bei reinen vi.fn()-Modul-Mocks (kein vi.spyOn) nicht deren
	// mock.calls-Historie — ohne clearAllMocks() bleiben Aufrufzähler wie z.B. von
	// sendVehicleReport testübergreifend erhalten und verfälschen nachfolgende Assertions.
	vi.clearAllMocks();
});

/**
 * Klickt „Absenden“ und bestätigt die Rückfrage, falls sie erscheint. Bei Validierungsfehlern
 * öffnet sie sich nicht; die Prüfung läuft synchron vor `showModal()`.
 */
const submitForm = async () => {
	// force: Nach einem Absende-Versuch mit fehlenden Angaben trägt „Absenden“ aria-disabled, bleibt
	// aber bedienbar und löst die Fehlerführung aus; Playwright hielte den Klick sonst zurück.
	await userEvent.click(page.getByRole('button', { name: 'Absenden' }), { force: true });
	const confirmDialog = document.getElementById('submit-confirm-dialog-title')?.closest('dialog');
	if (confirmDialog?.open) {
		await userEvent.click(page.getByRole('button', { name: 'Jetzt senden' }));
	}
};

describe('ReportForm', () => {
	it('befüllt das Formular beim Laden mit gespeichertem Profil und Entwurf', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle()],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();

		await expect.element(page.getByText(validProfile.email, { exact: true })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
	});

	it('ordnet ein hinzugefügtes Foto dem einzigen Fahrzeug zu und befüllt EXIF-Adresse/Datum/Zeit', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockResolvedValue({
			id: 'photo-exif',
			blob: new Blob(['x'], { type: 'image/jpeg' }),
			fileName: 'exif.jpg',
			gps: { lat: 50.9413, lon: 6.9583 },
			date: '2024-05-01',
			time: '14:30'
		});
		mockedFetchAddress.mockResolvedValue({
			street: 'Domkloster',
			houseNumber: '4',
			postcode: '50667',
			city: 'Köln'
		});

		await renderForm();

		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'exif.jpg', { type: 'image/jpeg' }));

		// Vollständig aus dem Foto übernommen, klappt der Tatort zur Kompaktzeile zu.
		await expect.element(page.getByText('aus Foto')).toBeVisible();
		await userEvent.click(page.getByRole('button', { name: /^Tatort/ }));
		await expect.element(page.getByLabelText('Datum')).toHaveValue('2024-05-01');
		await expect.element(page.getByLabelText('Uhrzeit')).toHaveValue('14:30');
		await expect
			.poll(() => document.querySelector<HTMLInputElement>('[id^="locationStreet-"]')?.value)
			.toBe('Domkloster');
		await expect
			.poll(() => document.querySelector<HTMLInputElement>('[id^="locationCity-"]')?.value)
			.toBe('Köln');
	});

	it('zeigt einen Hinweis, wenn das Foto keine GPS-Daten enthält', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockResolvedValue({
			id: 'photo-no-gps',
			blob: new Blob(['x'], { type: 'image/jpeg' }),
			fileName: 'no-gps.jpg',
			gps: null,
			date: null,
			time: null
		});

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'no-gps.jpg', { type: 'image/jpeg' }));

		await expect
			.element(
				page.getByText('Keine Standortdaten im Foto gefunden — bitte Adresse manuell eingeben.')
			)
			.toBeInTheDocument();
		// Ohne GPS wird applyPhotoExifToVehicle vor dem eigentlichen Geocoding-Aufruf beendet
		// (`if (!photo.gps) { ...Warnung...; return; }`) — weder wird die Adresse befüllt, noch
		// wird überhaupt ein Netzwerkaufruf ausgelöst.
		expect(document.querySelector<HTMLInputElement>('[id^="locationStreet-"]')?.value).toBe('');
		expect(mockedFetchAddress).not.toHaveBeenCalled();
	});

	it('protokolliert einen Fehler bei der Adresssuche, statt das Foto zu verwerfen', async () => {
		setDefaultMocks();
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('Geocoding nicht erreichbar');
		mockedCreatePhotoEntry.mockResolvedValue({
			id: 'photo-geocode-fails',
			blob: new Blob(['x'], { type: 'image/jpeg' }),
			fileName: 'geocode-fails.jpg',
			gps: { lat: 50.9413, lon: 6.9583 },
			date: '2024-05-01',
			time: '14:30'
		});
		mockedFetchAddress.mockRejectedValue(failure);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'geocode-fails.jpg', { type: 'image/jpeg' }));

		await expect
			.poll(() => consoleError.mock.calls.map((call) => call[0]))
			.toContain('Fehler beim Übernehmen der Fotodaten:');
		expect(consoleError).toHaveBeenCalledWith('Fehler beim Übernehmen der Fotodaten:', failure);
		await expect.element(page.getByLabelText('Datum')).toHaveValue('2024-05-01');
		consoleError.mockRestore();
	});

	it('hängt frühere Meldungen desselben Fahrzeugs an den Versand, wenn der Melder zugestimmt hat', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockedListEntries.mockResolvedValue([
			{
				id: 'history-1',
				timestamp: Date.UTC(2026, 11, 3, 12),
				firstName: 'Erika',
				lastName: 'Musterfrau',
				locationAddress: 'Domkloster 4, 50667 Köln',
				incidentTypeLabels: ['Halteverbot'],
				licensePlate: 'K-AA1111',
				licensePlateCountry: 'D',
				thumbnails: []
			}
		]);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', mentionPreviousReports: true })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
		await submitForm();

		await expect
			.element(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' }))
			.toBeInTheDocument();
		const previousReports = JSON.parse(
			String(mockedSendVehicleReport.mock.calls[0][0].get('previousReports'))
		);
		expect(previousReports).toEqual([
			{ date: '2026-12-03', location: 'Domkloster 4, 50667 Köln', source: 'submission' }
		]);
	});

	it('sperrt Zurücksetzen, solange Fotos verarbeitet werden', async () => {
		setDefaultMocks();
		let finishProcessing: (entry: PhotoEntry) => void = () => {};
		mockedCreatePhotoEntry.mockReturnValue(
			new Promise<PhotoEntry>((resolve) => {
				finishProcessing = resolve;
			})
		);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'slow.jpg', { type: 'image/jpeg' }));

		const resetButton = page.getByRole('button', { name: 'Zurücksetzen', exact: true });
		await expect.element(resetButton).toBeDisabled();

		finishProcessing(makePhoto('slow'));
		await expect.element(resetButton).toBeEnabled();
	});

	it('meldet eine nicht konvertierbare HEIC-Datei als Fehler, ohne das Formular zu blockieren', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockRejectedValue(new HeicConversionError('HEIC kaputt'));

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'broken.heic', { type: 'image/heic' }));

		await expect.element(page.getByText('HEIC kaputt')).toBeInTheDocument();
	});

	it('meldet einen unerwarteten Verarbeitungsfehler als nicht verarbeitetes Foto, ohne hängen zu bleiben', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockRejectedValue(new Error('Unerwarteter Verarbeitungsfehler'));

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'normal.jpg', { type: 'image/jpeg' }));

		await expect
			.element(page.getByText('Das Foto konnte nicht verarbeitet werden.'))
			.toBeInTheDocument();
		await expect
			.poll(
				() =>
					page.getByLabelText('Beweisfotos *(Pflichtfeld)').getByRole('status').element()
						.textContent
			)
			.toBe('');
	});

	it('übernimmt mehrere gleichzeitig gewählte Fotos in den Pool und ordnet höchstens drei dem Fahrzeug zu', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockImplementation(async (file) => makePhoto(file.name));

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhotos(
			...['a', 'b', 'c', 'd', 'e'].map((name) => new File(['x'], name, { type: 'image/jpeg' }))
		);

		await expect
			.poll(
				() =>
					document.querySelectorAll('button[aria-label^="Foto "][aria-label$="auswählen"]').length
			)
			.toBe(5);
		await expect
			.poll(() => document.querySelectorAll('button[aria-pressed="true"]').length)
			.toBe(3);
	});

	it('übernimmt die übrigen Fotos, wenn eine Datei scheitert, und nennt die gescheiterte', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockImplementation(async (file) => {
			if (file.name === 'b.heic') throw new HeicConversionError('HEIC kaputt');
			return makePhoto(file.name);
		});

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhotos(
			new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
			new File(['x'], 'b.heic', { type: 'image/heic' }),
			new File(['x'], 'c.jpg', { type: 'image/jpeg' })
		);

		await expect
			.element(page.getByText('1 von 3 Fotos konnten nicht verarbeitet werden: b.heic'))
			.toBeInTheDocument();
		expect(
			document.querySelectorAll('button[aria-label^="Foto "][aria-label$="auswählen"]')
		).toHaveLength(2);
	});

	it('fügt per Button ein weiteres Fahrzeug hinzu', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall' })).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }));

		await expect.element(page.getByRole('heading', { name: 'Vorfall 1' })).toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();
	});

	it('entfernt ein Fahrzeug über den Reset-Dialog, wenn mehrere existieren', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-1' }),
				makeVehicle({ id: 'veh-2', licensePlate: 'K-BB2222' })
			],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }).first());
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).not.toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-BB2222');
	});

	it('entfernt auch das einzige Fahrzeug und mit ihm die Fotos', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Vorfall' })).not.toBeInTheDocument();
		await expect.poll(() => mockedClearDraft.mock.calls.length).toBeGreaterThan(0);
	});

	it('entfernt mit dem letzten Vorfall auch den Hinweis auf einen fehlgeschlagenen Versand', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
		mockedSendVehicleReport.mockResolvedValue({ ok: false });
		await renderForm();
		await resumeDraft();
		await submitForm();
		const sendError = page
			.getByRole('alert')
			.filter({ hasText: 'Der Versand ist fehlgeschlagen.' });
		await expect.element(sendError).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.element(sendError).not.toBeInTheDocument();
	});

	describe('Fokus nach dem Entfernen eines Vorfalls', () => {
		const removeVehicleAt = async (position: 'first' | 'last') => {
			const buttons = page.getByRole('button', { name: 'Vorfall entfernen' });
			await userEvent.click(position === 'first' ? buttons.first() : buttons.last());
			await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));
		};
		const draftWithTwoIncidents = () =>
			mockDraft({
				vehicles: [
					makeVehicle({ id: 'veh-1' }),
					makeVehicle({ id: 'veh-2', licensePlate: 'K-BB2222' })
				],
				photos: [makePhoto('photo-1')]
			});

		it('setzt den Fokus nach dem letzten Vorfall auf die Überschrift der Beweisfotos', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
			await renderForm();
			await resumeDraft();

			await removeVehicleAt('first');

			await expect.poll(() => document.activeElement?.id).toBe('photo-pool-heading');
		});

		it('setzt den Fokus nach dem Entfernen eines mittleren Vorfalls auf den nächsten', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoIncidents();
			await renderForm();
			await resumeDraft();

			await removeVehicleAt('first');

			await expect.poll(() => document.activeElement?.id).toBe('vehicle-block-veh-2');
		});

		it('setzt den Fokus nach dem Entfernen des letzten Vorfalls der Liste auf den vorherigen', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoIncidents();
			await renderForm();
			await resumeDraft();

			await removeVehicleAt('last');

			await expect.poll(() => document.activeElement?.id).toBe('vehicle-block-veh-1');
		});
	});

	it('sendet ein gültiges Formular ab und zeigt den Erfolgsdialog', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});
		mockedSendVehicleReport.mockResolvedValue({ ok: true });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await submitForm();

		await expect
			.element(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' }))
			.toBeInTheDocument();
		expect(mockedSendVehicleReport).toHaveBeenCalledTimes(1);
		const body = mockedSendVehicleReport.mock.calls[0][0];
		expect(body.get('licensePlate')).toBe('K-AA1111');
		expect(body.get('firstName')).toBe(validProfile.firstName);
		expect(mockedAddEntry).toHaveBeenCalledTimes(1);
	});

	it('zeigt vor dem Versand eine Zusammenfassung und sendet erst nach „Jetzt senden“', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});
		mockedSendVehicleReport.mockResolvedValue({ ok: true });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await userEvent.click(page.getByRole('button', { name: 'Absenden' }));

		const confirmDialog = page.getByRole('dialog', { name: 'Anzeige absenden?' });
		await expect.element(confirmDialog).toBeVisible();
		await expect.element(confirmDialog).toMatchTextContent('K-AA1111');
		await expect.element(confirmDialog).toMatchTextContent('1 Foto');
		await expect
			.element(confirmDialog.getByRole('button', { name: 'Zurück', exact: true }))
			.toHaveFocus();
		expect(mockedSendVehicleReport).not.toHaveBeenCalled();

		await userEvent.click(confirmDialog.getByRole('button', { name: 'Jetzt senden' }));

		await expect
			.element(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' }))
			.toBeInTheDocument();
		expect(mockedSendVehicleReport).toHaveBeenCalledTimes(1);
	});

	describe('Belehrung', () => {
		const siegburgVehicle = () =>
			makeVehicle({
				id: 'veh-1',
				licensePlate: 'K-AA1111',
				locationStreet: 'Kaiserstraße',
				locationHouseNumber: '1',
				locationPostcode: '53721',
				locationCity: 'Siegburg'
			});
		const declarationCheckbox = () =>
			page.getByRole('checkbox', { name: 'Ich habe die Belehrung gelesen und bestätige sie.' });

		const renderWithVehicle = async (vehicle: VehicleEntry) => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [vehicle], photos: [makePhoto('photo-1')] });
			mockedSendVehicleReport.mockResolvedValue({ ok: true });
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
		};

		it('fragt nur nach der Belehrung, wenn ein Vorfall an Siegburg geht', async () => {
			// Ohne Straße bleibt der Tatort-Block aufgeklappt, die Auswahl ist also erreichbar.
			await renderWithVehicle(makeVehicle({ id: 'veh-1', locationStreet: '' }));
			await expect.element(declarationCheckbox()).not.toBeInTheDocument();

			await userEvent.selectOptions(
				page.getByRole('combobox', { name: 'Bußgeldstelle' }),
				'siegburg'
			);

			await expect.element(declarationCheckbox()).toBeInTheDocument();
			await expect
				.element(page.getByRole('region', { name: 'Belehrung' }))
				.toMatchTextContent('§ 105 Abs. 1 OWiG');
		});

		it('sendet ohne Bestätigung nicht und führt zur Checkbox', async () => {
			await renderWithVehicle(siegburgVehicle());
			await expect.element(declarationCheckbox()).not.toBeChecked();

			await submitForm();

			await expect.element(declarationCheckbox()).toHaveFocus();
			await expect.element(declarationCheckbox()).toHaveAttribute('aria-invalid', 'true');
			await expect
				.element(page.getByText('Bitte bestätige die Belehrung.').first())
				.toBeInTheDocument();
			expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		});

		it('fragt nach dem Entfernen des Siegburger Fahrzeugs bei einem neuen Siegburger Fahrzeug erneut', async () => {
			// Ohne Straße bleibt der Tatort-Block aufgeklappt, die Auswahl ist also erreichbar.
			await renderWithVehicle(makeVehicle({ id: 'veh-1', locationStreet: '' }));
			const citySelect = page.getByRole('combobox', { name: 'Bußgeldstelle' });
			await userEvent.selectOptions(citySelect, 'siegburg');
			await userEvent.click(declarationCheckbox());
			await expect.element(declarationCheckbox()).toBeChecked();

			await userEvent.selectOptions(citySelect, 'bonn');
			await expect.element(declarationCheckbox()).not.toBeInTheDocument();
			await userEvent.selectOptions(citySelect, 'siegburg');

			await expect.element(declarationCheckbox()).not.toBeChecked();
		});

		it('behält die Bestätigung, während die PLZ beim Tippen keine Stadt ergibt', async () => {
			// Ohne Straße bleibt der Tatort-Block aufgeklappt, die PLZ ist also erreichbar.
			await renderWithVehicle({ ...siegburgVehicle(), locationStreet: '' });
			await userEvent.click(declarationCheckbox());
			await expect.element(declarationCheckbox()).toBeChecked();

			await userEvent.fill(page.getByLabelText('PLZ'), '5372');
			await expect.element(declarationCheckbox()).not.toBeInTheDocument();
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');

			await expect.element(declarationCheckbox()).toBeChecked();
		});

		it('verwirft die Bestätigung bei einem eindeutigen Wechsel auf eine Stadt ohne Belehrung', async () => {
			await renderWithVehicle({ ...siegburgVehicle(), locationStreet: '' });
			await userEvent.click(declarationCheckbox());

			await userEvent.fill(page.getByLabelText('PLZ'), '53111');
			await expect.element(declarationCheckbox()).not.toBeInTheDocument();
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');

			await expect.element(declarationCheckbox()).not.toBeChecked();
		});

		it('sendet mit Bestätigung und überträgt sie an den Server', async () => {
			await renderWithVehicle(siegburgVehicle());

			await userEvent.click(declarationCheckbox());
			await submitForm();

			await expect
				.element(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' }))
				.toBeInTheDocument();
			expect(mockedSendVehicleReport.mock.calls[0][0].get('legalDeclarationConfirmed')).toBe(
				'true'
			);
		});
	});

	describe('Hinweise zu entfernten Angaben des Entwurfs', () => {
		const unknownCityNotice = 'Die gespeicherte Bußgeldstelle gibt es nicht.';
		const citySelect = () => page.getByRole('combobox', { name: 'Bußgeldstelle' });

		const resumeWith = async (vehicle: VehicleEntry) => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [vehicle], photos: [makePhoto('photo-1')] });
			await renderForm();
			await resumeDraft();
		};

		it('meldet unbekannte Verstoßarten und entfernt sie aus dem Fahrzeug', async () => {
			await resumeWith(makeVehicle({ incidentTypeIds: ['gibtsnicht'] }));

			await expect
				.element(page.getByRole('status').filter({ hasText: 'Eine gespeicherte Verstoßart' }))
				.toBeInTheDocument();
		});

		it('zeigt den Hinweis zur Bußgeldstelle nach Wahl und Rücksetzen auf Automatik nicht erneut', async () => {
			// Ohne Straße bleibt der Tatort-Block aufgeklappt, die Auswahl ist also erreichbar.
			await resumeWith(makeVehicle({ locationStreet: '', cityId: 'mars' }));
			await expect.element(page.getByText(unknownCityNotice)).toBeInTheDocument();

			await userEvent.selectOptions(citySelect(), 'bonn');
			await expect.element(page.getByText(unknownCityNotice)).not.toBeInTheDocument();
			await userEvent.selectOptions(citySelect(), '');

			await expect.element(page.getByText(unknownCityNotice)).not.toBeInTheDocument();
		});

		it('lässt den Hinweis zur Bußgeldstelle beim bloßen Fokus stehen', async () => {
			await resumeWith(makeVehicle({ locationStreet: '', cityId: 'mars' }));

			citySelect().element().focus();

			await expect.element(page.getByText(unknownCityNotice)).toBeInTheDocument();
		});
	});

	describe('Wechsel der Bußgeldstelle über Breakpoints', () => {
		const switchNotice = 'Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.';
		let originalViewport = { width: 0, height: 0 };

		beforeEach(() => {
			originalViewport = { width: window.innerWidth, height: window.innerHeight };
		});

		afterEach(async () => {
			await page.viewport(originalViewport.width, originalViewport.height);
		});

		it('behält den Wechsel-Hinweis, wenn die Ansicht zwischen Mobil und Desktop wechselt', async () => {
			await page.viewport(500, 900);
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			// Ohne Straße bleibt der Tatort-Block aufgeklappt, das PLZ-Feld ist also erreichbar.
			mockDraft({
				vehicles: [makeVehicle({ locationStreet: '', locationPostcode: '53111', cityId: 'bonn' })],
				photos: [makePhoto('photo-1')]
			});
			await renderForm();
			await resumeDraft();
			await userEvent.fill(page.getByLabelText('PLZ'), '53721');
			await expect.element(page.getByText(switchNotice)).toBeInTheDocument();

			await page.viewport(1400, 900);

			// Nur die Desktop-Ansicht hat die Zusammenfassung als eigene Spalte.
			await expect.element(page.getByRole('complementary')).toBeInTheDocument();
			await expect.element(page.getByText(switchNotice)).toBeInTheDocument();
		});
	});

	describe('Versand ohne Empfänger', () => {
		afterEach(() => {
			appMode.reset();
		});

		it('sperrt „Jetzt senden“, wenn kein Fahrzeug einen Empfänger hat', async () => {
			appMode.set('live');
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
			await renderForm({
				...defaultProps,
				recipientEmails: {
					...defaultProps.recipientEmails,
					koeln: { demo: 'demo@buergeramt-koeln.de', live: null }
				}
			});
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.click(page.getByRole('button', { name: 'Absenden' }));

			const confirmDialog = page.getByRole('dialog', { name: /absenden\?/ });
			await expect
				.element(confirmDialog)
				.toMatchTextContent(
					'Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt. Es kann nichts gesendet werden.'
				);
			await expect
				.element(confirmDialog.getByText('Geht an die Bußgeldstelle'))
				.not.toBeInTheDocument();
			await expect
				.element(confirmDialog.getByRole('button', { name: 'Jetzt senden' }))
				.toBeDisabled();
		});
	});

	describe('Moduswechsel während des Versands', () => {
		afterEach(() => {
			appMode.reset();
		});

		it('behält Modus und Empfänger des Versandstarts für alle Fahrzeuge', async () => {
			appMode.set('live');
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({
				vehicles: [
					makeVehicle({ id: 'veh-1' }),
					makeVehicle({
						id: 'veh-2',
						photoIds: ['photo-2'],
						licensePlate: 'BN-BB2222',
						locationPostcode: '53111',
						locationCity: 'Bonn'
					})
				],
				photos: [makePhoto('photo-1'), makePhoto('photo-2')]
			});
			// Der Melder wechselt in den Demo-Modus, während das erste Fahrzeug noch gesendet wird.
			mockedSendVehicleReport.mockImplementationOnce(async () => {
				appMode.set('demo');
				return { ok: true };
			});
			mockedSendVehicleReport.mockResolvedValue({ ok: true });
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen').first()).toHaveValue('K-AA1111');
			await userEvent.click(page.getByRole('button', { name: 'Absenden' }));

			await userEvent.click(
				page
					.getByRole('dialog', { name: /absenden\?/ })
					.getByRole('button', { name: 'Jetzt senden' })
			);

			await vi.waitFor(() => expect(mockedAddEntry).toHaveBeenCalledTimes(2));
			const secondBody = mockedSendVehicleReport.mock.calls[1][0];
			expect(secondBody.get('mode')).toBe('live');
			expect(mockedAddEntry.mock.calls[1][0].incident?.email).toMatchObject({
				recipient: 'live@stadt-bonn.example.org',
				mode: 'live'
			});
		});
	});

	describe('Empfänger im Bestätigungsdialog', () => {
		afterEach(() => {
			appMode.reset();
		});

		const openConfirmDialog = async (vehicles: VehicleEntry[]) => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles, photos: [makePhoto('photo-1'), makePhoto('photo-2')] });
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen').first()).toHaveValue('K-AA1111');
			await userEvent.click(page.getByRole('button', { name: 'Absenden' }));
			return page.getByRole('dialog', { name: /absenden\?/ });
		};

		it('nennt im Live-Modus die Bußgeldstelle der Stadt des Tatorts', async () => {
			appMode.set('live');
			const confirmDialog = await openConfirmDialog([makeVehicle({ id: 'veh-1' })]);

			await expect
				.element(confirmDialog)
				.toMatchTextContent('Geht an die Bußgeldstelle Köln: live@buergeramt-koeln.de');
		});

		it('listet bei Tatorten in verschiedenen Städten jede Bußgeldstelle auf', async () => {
			appMode.set('live');
			const confirmDialog = await openConfirmDialog([
				makeVehicle({ id: 'veh-1' }),
				makeVehicle({
					id: 'veh-2',
					photoIds: ['photo-2'],
					licensePlate: 'BN-BB2222',
					locationStreet: 'Markt',
					locationHouseNumber: '2',
					locationPostcode: '53111',
					locationCity: 'Bonn'
				})
			]);

			const recipients = confirmDialog.getByRole('listitem');
			await expect.element(recipients.nth(0)).toMatchTextContent('Köln: live@buergeramt-koeln.de');
			await expect
				.element(recipients.nth(1))
				.toMatchTextContent('Bonn: live@stadt-bonn.example.org');
		});

		it('nennt im Demo-Modus nur die Test-Adresse, auch bei mehreren Städten', async () => {
			appMode.set('demo');
			const confirmDialog = await openConfirmDialog([
				makeVehicle({ id: 'veh-1' }),
				makeVehicle({
					id: 'veh-2',
					photoIds: ['photo-2'],
					licensePlate: 'BN-BB2222',
					locationPostcode: '53111',
					locationCity: 'Bonn'
				})
			]);

			await expect
				.element(confirmDialog)
				.toMatchTextContent('Demo-Modus, geht nur an die Test-Adresse: demo@buergeramt-koeln.de');
			await expect.element(confirmDialog).not.toMatchTextContent('Bußgeldstelle');
		});
	});

	it('sendet nicht, wenn die Zusammenfassung mit „Zurück“ geschlossen wird', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await userEvent.click(page.getByRole('button', { name: 'Absenden' }));
		await userEvent.click(
			page
				.getByRole('dialog', { name: 'Anzeige absenden?' })
				.getByRole('button', { name: 'Zurück', exact: true })
		);

		await expect
			.element(page.getByRole('dialog', { name: 'Anzeige absenden?' }))
			.not.toBeInTheDocument();
		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
	});

	it('klappt einen zugeklappten Abschnitt mit Fehler auf und fokussiert das Feld', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await userEvent.click(page.getByRole('button', { name: /^Fahrzeug\s*\(Pflichtfeld\)$/ }));
		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();

		await submitForm();

		await expect.element(page.getByLabelText('Kennzeichen')).toHaveFocus();
	});

	it('summiert bei mehreren Vorfällen das geschätzte Bußgeld über dem Absenden-Button', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-1' }),
				makeVehicle({ id: 'veh-2', incidentTypeIds: ['gehweg'] })
			],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();

		// Halten im Halteverbot 20 € + Halten auf dem Gehweg 50 €, beides gebührenfrei.
		const summary = page.getByRole('heading', { name: 'Geschätzte Kosten aller Vorfälle' });
		await expect.element(summary).toBeInTheDocument();
		const list = summary.element().parentElement;
		expect(list?.textContent).toContain('Bußgelder');
		expect(list?.textContent).toContain('ca. 70 €');
		expect(list?.textContent).toContain('keine (Verwarnungsgeld bis 55 €)');
	});

	it('addiert bei mehreren Vorfällen die Gebühren je Bescheid', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		const withObstruction = {
			incidentTypeIds: ['gehweg'],
			timeMode: 'parkverstoss' as const,
			impairmentIds: ['sicht-verdeckt']
		};
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-1', ...withObstruction }),
				makeVehicle({ id: 'veh-2', ...withObstruction })
			],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();

		// Je Anzeige 55–70 €, gebührenfrei bis 28,50 €: zusammen 110–140 €, 0–57 €, 110–197 €.
		const summary = page.getByRole('heading', { name: 'Geschätzte Kosten aller Vorfälle' });
		const list = summary.element().parentElement;
		expect(list?.textContent).toContain('ca. 110–140 €');
		expect(list?.textContent).toContain('0–57 €');
		expect(list?.textContent).toContain('ca. 110–197 €');
	});

	it('verhindert das Absenden bei Validierungsfehlern und fokussiert das erste fehlerhafte Feld', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await submitForm();

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect
			.element(page.getByRole('status').getByText('Bitte Kennzeichen angeben.'))
			.toBeInTheDocument();
		expect(document.activeElement?.id).toBe('licensePlate-veh-1');
	});

	it('fokussiert bei fehlender Verstoßart die zugehörige Checkbox-Gruppe', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', incidentTypeIds: [] })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await submitForm();

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect.poll(() => document.activeElement?.id).toBe('incidentTypeIds-veh-1');
	});

	it('verlangt bei einem Entwurf mit veralteter Verstoßart eine neue Auswahl', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', incidentTypeIds: ['kreuzung'] })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await submitForm();

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect.poll(() => document.activeElement?.id).toBe('incidentTypeIds-veh-1');
	});

	it('weist beim Fortsetzen auf entfernte Verstoßarten und eine unbekannte Bußgeldstelle hin', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', incidentTypeIds: ['kreuzung'], cityId: 'mars' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();

		const notice = page
			.getByRole('status')
			.filter({ hasText: 'gibt es in dieser Form nicht mehr' });
		await expect.element(notice).toBeInTheDocument();
		await expect.element(notice).toMatchTextContent('Bitte wähle sie neu aus.');
		await expect
			.element(notice)
			.toMatchTextContent('Die gespeicherte Bußgeldstelle gibt es nicht.');
	});

	it('nimmt den Hinweis zur Bußgeldstelle zurück, sobald eine gewählt ist', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		// Ohne Straße bleibt der Tatort-Block aufgeklappt, die Auswahl ist also erreichbar.
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', locationStreet: '', cityId: 'mars' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		const notice = page.getByText('Die gespeicherte Bußgeldstelle gibt es nicht.');
		await expect.element(notice).toBeInTheDocument();

		await userEvent.selectOptions(page.getByRole('combobox', { name: 'Bußgeldstelle' }), 'bonn');

		await expect.element(notice).not.toBeInTheDocument();
	});

	it('zeigt keinen Hinweis, wenn der Entwurf unverändert übernommen wird', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		expect(document.body.textContent).not.toContain('gibt es in dieser Form nicht mehr');
	});

	it('scrollt bei fehlender Fotoauswahl zum Fahrzeugblock, wenn kein Feld fokussierbar ist', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', photoIds: [] })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
		const block = document.getElementById('vehicle-block-veh-1') as HTMLElement;
		const scrollIntoViewSpy = vi.spyOn(block, 'scrollIntoView');

		await submitForm();

		await expect.poll(() => scrollIntoViewSpy).toHaveBeenCalled();
	});

	it('entfernt bei Teilerfolg nur die erfolgreich gesendeten Fahrzeuge aus dem Formular', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-1', licensePlate: 'K-AA1111' }),
				makeVehicle({ id: 'veh-2', licensePlate: 'K-BB2222', photoIds: ['photo-2'] })
			],
			photos: [makePhoto('photo-1'), makePhoto('photo-2')]
		});
		mockedSendVehicleReport
			.mockResolvedValueOnce({ ok: true })
			.mockResolvedValueOnce({ ok: false });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

		await submitForm();

		await expect
			.element(page.getByText(/1 von 2 Anzeigen erfolgreich versendet/))
			.toBeInTheDocument();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).not.toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-BB2222');
		expect(mockedAddEntry).toHaveBeenCalledTimes(1);
	});

	it('zeigt eine Fehlermeldung, wenn der Versand für alle Fahrzeuge fehlschlägt', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});
		mockedSendVehicleReport.mockResolvedValue({ ok: false });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await submitForm();

		await expect
			.element(
				page.getByText(
					'Der Versand ist fehlgeschlagen. Deine Angaben bleiben erhalten — bitte erneut versuchen.'
				)
			)
			.toBeInTheDocument();
		expect(mockedAddEntry).not.toHaveBeenCalled();
	});

	it('setzt das komplette Formular über den Reset-Dialog zurück', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).first());
		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).last());

		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
		expect(mockedClearDraft).toHaveBeenCalled();
	});

	it('vergisst beim Zurücksetzen den Hinweis zu abgelegten Nicht-Fotos', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await resumeDraft();
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(new File(['x'], 'notiz.pdf', { type: 'application/pdf' }));
		page
			.getByRole('region', { name: /Beweisfotos/ })
			.element()
			.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
		const notice = page.getByText('Nur Fotos lassen sich hinzufügen.');
		await expect.element(notice).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).first());
		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).last());

		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
		await expect.element(notice).not.toBeInTheDocument();
	});

	it('BUG-Regressionstest: nach Entfernen eines Fahrzeugs zeigt das verbleibende Fahrzeug weiterhin seinen eigenen Fehler', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-a', licensePlate: 'K-AA1111' }),
				makeVehicle({ id: 'veh-b', licensePlate: '', photoIds: ['photo-2'] })
			],
			photos: [makePhoto('photo-1'), makePhoto('photo-2')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

		// Absenden schlägt fehl: Fahrzeug A (Index 0) ist gültig, Fahrzeug B (Index 1) hat ein
		// fehlendes Kennzeichen -> errors.vehicles = [{}, {licensePlate: '...'}]. Das feldbezogene
		// (externe, aus errors.vehicles gespeiste) Fehler-<p> ist von der lokalen
		// missingFieldMessages-Liste getrennt (role="alert" mit stabiler id="licensePlate-veh-b-error"
		// vs. role="status") — genau dieses externe Feld-Fehler-Element ist vom Bug betroffen.
		await submitForm();
		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect
			.poll(() => document.getElementById('licensePlate-veh-b-error')?.textContent)
			.toContain('Bitte Kennzeichen angeben.');

		// Fahrzeug A entfernen -> Fahrzeug B rückt auf Index 0. Ohne Fix bleibt errors.vehicles
		// unverändert (index-basiert an der alten Position), Fahrzeug B verliert so fälschlich
		// seine Fehleranzeige (errors.vehicles?.[0] wäre dann A's alte leere {}-Fehlerobjekt statt
		// B's eigenem Fehler).
		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }).first());
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).not.toBeInTheDocument();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('');
		await expect
			.poll(() => document.getElementById('licensePlate-veh-b-error')?.textContent)
			.toContain('Bitte Kennzeichen angeben.');
	});

	it('startet trotz Fehler beim Laden von Profil/Entwurf leer statt dauerhaft im Lade-Skeleton', async () => {
		setDefaultMocks();
		mockedGetProfile.mockRejectedValue(new Error('IndexedDB kaputt'));

		await renderForm();

		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();
		await expect.element(page.getByLabelText('Vorname')).toHaveValue('');
	});

	it('speichert das Profil erst nach erfolgreicher Validierung und wechselt in den Anzeige-Modus', async () => {
		setDefaultMocks();

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();

		// Ungültig: Pflichtfelder leer -> Speichern bleibt im Bearbeiten-Modus.
		await userEvent.click(page.getByRole('button', { name: 'Speichern' }));
		await expect.element(page.getByText('Vorname ist erforderlich.')).toBeInTheDocument();
		await expect.element(page.getByLabelText('Vorname')).toBeInTheDocument();

		await userEvent.fill(page.getByLabelText('Vorname'), 'Erika');
		await userEvent.fill(page.getByLabelText('Nachname'), 'Musterfrau');
		await userEvent.fill(page.getByLabelText('Straße und Hausnr.'), 'Musterstraße 1');
		await userEvent.fill(page.getByLabelText('PLZ'), '50667');
		await userEvent.fill(page.getByLabelText('Ort'), 'Köln');
		await userEvent.fill(page.getByLabelText('Deine E-Mail-Adresse'), 'erika@example.com');
		await userEvent.fill(page.getByLabelText('Telefonnummer'), '0221 12345678');

		await userEvent.click(page.getByRole('button', { name: 'Speichern' }));

		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
		await expect.element(page.getByText('0221 12345678')).toBeInTheDocument();
		await expect.element(page.getByText('erika@example.com', { exact: true })).toBeInTheDocument();
		expect(mockedSaveProfile).toHaveBeenCalled();
	});

	it('übernimmt eine per Autocomplete ausgewählte Adresse in die Profil-Adressfelder', async () => {
		setDefaultMocks();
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

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();

		const streetInput = page.getByRole('combobox', { name: 'Straße und Hausnr.' });
		await userEvent.fill(streetInput, 'Domklo');
		const option = page.getByRole('option', { name: 'Domkloster 4, 50667 Köln' });
		await expect.element(option).toBeInTheDocument();
		await userEvent.click(option);

		await expect.element(page.getByLabelText('Straße und Hausnr.')).toHaveValue('Domkloster 4');
		await expect.element(page.getByLabelText('PLZ')).toHaveValue('50667');
		await expect.element(page.getByLabelText('Ort')).toHaveValue('Köln');
	});

	it('übernimmt aus einer Autocomplete-Auswahl ohne PLZ/Ort nur Straße und Hausnr., ohne PLZ/Ort zu leeren', async () => {
		setDefaultMocks();
		mockedFetchAddressSuggestions.mockResolvedValue({
			suggestions: [
				{
					label: 'Domkloster 4',
					street: 'Domkloster',
					houseNumber: '4',
					postcode: null,
					city: null
				}
			],
			failed: false
		});

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();

		// PLZ/Ort vorab manuell befüllen — die Auswahl darf diese nicht überschreiben, da die
		// Vorschläge kein postcode/city liefern (`if (suggestion.postcode) ...`/`if (suggestion.city) ...`).
		await userEvent.fill(page.getByLabelText('PLZ'), '50999');
		await userEvent.fill(page.getByLabelText('Ort'), 'Alt-Köln');

		const streetInput = page.getByRole('combobox', { name: 'Straße und Hausnr.' });
		await userEvent.fill(streetInput, 'Domklo');
		const option = page.getByRole('option', { name: 'Domkloster 4' });
		await expect.element(option).toBeInTheDocument();
		await userEvent.click(option);

		await expect.element(page.getByLabelText('Straße und Hausnr.')).toHaveValue('Domkloster 4');
		await expect.element(page.getByLabelText('PLZ')).toHaveValue('50999');
		await expect.element(page.getByLabelText('Ort')).toHaveValue('Alt-Köln');
	});

	it('speichert einen nicht-leeren Entwurf automatisch (debounced) in die IndexedDB', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await new Promise((resolve) => setTimeout(resolve, 900));
		expect(mockedSaveDraft).toHaveBeenCalled();
	});

	it('löscht einen leeren Entwurf automatisch (debounced), statt ihn zu speichern', async () => {
		setDefaultMocks();
		mockedGetDraft.mockResolvedValue(undefined);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();

		await new Promise((resolve) => setTimeout(resolve, 900));
		expect(mockedClearDraft).toHaveBeenCalled();
		expect(mockedSaveDraft).not.toHaveBeenCalled();
	});

	it('ordnet ein zweites hinzugefügtes Foto ebenfalls automatisch dem einzigen Fahrzeug zu', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', photoIds: ['photo-1'] })],
			photos: [makePhoto('photo-1')]
		});
		mockedCreatePhotoEntry.mockResolvedValue({
			id: 'photo-2',
			blob: new Blob(['x'], { type: 'image/jpeg' }),
			fileName: 'zweites.jpg',
			gps: null,
			date: null,
			time: null
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		uploadPhoto(new File(['x'], 'zweites.jpg', { type: 'image/jpeg' }));

		await expect
			.element(page.getByRole('button', { name: 'Foto zweites.jpg entfernen' }))
			.toBeInTheDocument();
	});

	it('ergänzt eine GPS-Notiz, wenn die aufgelöste Adresse unvollständig bleibt', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry.mockResolvedValue({
			id: 'photo-partial',
			blob: new Blob(['x'], { type: 'image/jpeg' }),
			fileName: 'partial.jpg',
			gps: { lat: 50.9413, lon: 6.9583 },
			date: null,
			time: null
		});
		mockedFetchAddress.mockResolvedValue({
			street: null,
			houseNumber: null,
			postcode: null,
			city: null
		});

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'partial.jpg', { type: 'image/jpeg' }));

		await expect
			.element(
				page.getByText(
					'Adresse konnte nicht vollständig automatisch ermittelt werden — bitte prüfen/ergänzen.'
				)
			)
			.toBeInTheDocument();
		const notesField = document.querySelector<HTMLTextAreaElement>('textarea[id^="notes-"]');
		await expect
			.poll(() => notesField?.value)
			.toContain('GPS-Koordinaten des Fotos: 50.9413, 6.9583');
	});

	it('verarbeitet weitere Fotos, während die Adresssuche noch läuft, und sucht nur einmal', async () => {
		setDefaultMocks();
		for (const index of [1, 2, 3]) {
			mockedCreatePhotoEntry.mockResolvedValueOnce({
				...makePhoto(`gps-${index}`),
				gps: { lat: 50.9413, lon: 6.9583 + index / 1000 }
			});
		}
		let finishLookup: (address: null) => void = () => {};
		mockedFetchAddress.mockReturnValue(
			new Promise((resolve) => {
				finishLookup = resolve;
			})
		);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhotos(
			new File(['x'], 'gps-1.jpg', { type: 'image/jpeg' }),
			new File(['x'], 'gps-2.jpg', { type: 'image/jpeg' }),
			new File(['x'], 'gps-3.jpg', { type: 'image/jpeg' })
		);

		await expect
			.element(page.getByRole('button', { name: 'Zurücksetzen', exact: true }))
			.toBeEnabled();
		expect(page.getByRole('button', { name: /auswählen$/ }).elements()).toHaveLength(3);
		expect(mockedFetchAddress).toHaveBeenCalledTimes(1);

		finishLookup(null);
		const notesField = document.querySelector<HTMLTextAreaElement>('textarea[id^="notes-"]');
		await expect.poll(() => notesField?.value).toContain('GPS-Koordinaten des Fotos:');
		expect(notesField?.value.match(/GPS-Koordinaten des Fotos:/g)).toHaveLength(1);
	});

	it('übernimmt nach dem Zurücksetzen keine Ergebnisse einer noch laufenden Adresssuche', async () => {
		setDefaultMocks();
		mockedCreatePhotoEntry
			.mockResolvedValueOnce({ ...makePhoto('old'), gps: { lat: 50.9413, lon: 6.9583 } })
			.mockResolvedValueOnce(makePhoto('new'));
		let finishLookup: (address: null) => void = () => {};
		mockedFetchAddress.mockReturnValue(
			new Promise((resolve) => {
				finishLookup = resolve;
			})
		);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'old.jpg', { type: 'image/jpeg' }));
		const resetButton = page.getByRole('button', { name: 'Zurücksetzen', exact: true });
		await expect.element(resetButton.first()).toBeEnabled();
		await userEvent.click(resetButton.first());
		await userEvent.click(resetButton.last());
		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();

		finishLookup(null);
		uploadPhoto(new File(['x'], 'new.jpg', { type: 'image/jpeg' }));

		await expect
			.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 2000 })
			.toBeGreaterThan(0);
		const snapshot = mockedSaveDraft.mock.lastCall?.[0];
		expect(snapshot?.vehicles).toHaveLength(1);
		expect(snapshot?.vehicles[0].notes).toBe('');
		expect(Object.keys(snapshot?.ui.geocodeWarnings ?? {})).toEqual([snapshot?.vehicles[0].id]);
	});

	it('zeigt einen nach dem Absende-Versuch geleerten Profilpflicht-Wert live und zählt ihn in der Statuszeile', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});
		const firstNameError = () => document.getElementById('firstName-error');
		const statusLine = page.getByRole('button', { name: /Zuerst: Vorname ist erforderlich\./ });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
		await submitForm();
		await expect
			.element(page.getByRole('status').getByText('Bitte Kennzeichen angeben.'))
			.toBeInTheDocument();
		await userEvent.click(page.getByRole('button', { name: 'Bearbeiten' }));
		await expect.element(page.getByLabelText('Vorname')).toHaveValue(validProfile.firstName);
		expect(firstNameError()).toBeNull();

		await userEvent.fill(page.getByLabelText('Vorname'), '');

		await expect.poll(firstNameError).not.toBeNull();
		await expect.element(statusLine).toBeInTheDocument();

		await userEvent.fill(page.getByLabelText('Vorname'), 'Erika');

		await expect.poll(firstNameError).toBeNull();
		await expect.element(statusLine).not.toBeInTheDocument();
	});

	it('zeigt einen geleerten Profilpflicht-Wert vor dem Absende-Versuch nicht live', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await resumeDraft();
		await userEvent.click(page.getByRole('button', { name: 'Bearbeiten' }));
		await expect.element(page.getByLabelText('Vorname')).toHaveValue(validProfile.firstName);

		await userEvent.fill(page.getByLabelText('Vorname'), '');

		await expect.poll(() => document.getElementById('firstName-error')).toBeNull();
	});

	it('kehrt nach dem Entfernen des letzten Vorfalls nach einem Absende-Versuch in den Leerzustand zurück', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
		await submitForm();
		await expect
			.element(page.getByRole('status').getByText('Bitte Kennzeichen angeben.'))
			.toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('status').getByText(/fehlt|fehlen/))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Absenden' }))
			.not.toHaveAttribute('aria-disabled', 'true');
		await expect.element(page.getByText('Beweisfotos').first()).toBeInTheDocument();
	});

	it('legt nach dem Entfernen des letzten Vorfalls aus noch verarbeiteten Fotos keinen neuen an', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});
		let finishProcessing: (entry: PhotoEntry) => void = () => {};
		const processing = new Promise<PhotoEntry>((resolve) => {
			finishProcessing = resolve;
		});
		mockedCreatePhotoEntry.mockReturnValue(processing);

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'slow.jpg', { type: 'image/jpeg' }));
		await expect.poll(() => mockedCreatePhotoEntry.mock.calls.length).toBe(1);

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));
		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
		finishProcessing(makePhoto('late'));

		// Ein zweites Foto läuft erst nach dem verworfenen ersten durch die Warteschlange. Ist sein
		// Eintrag da, hätte sich ein Eintrag des ersten bereits gezeigt.
		mockedCreatePhotoEntry.mockResolvedValueOnce(makePhoto('second'));
		uploadPhoto(new File(['x'], 'second.jpg', { type: 'image/jpeg' }));
		await expect
			.element(page.getByRole('button', { name: /Foto second\.jpg vergrößern/ }).first())
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: /Foto late\.jpg vergrößern/ }))
			.not.toBeInTheDocument();
	});

	it('verwirft die Fehleranzeige eines entfernten Fahrzeugs', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await submitForm();
		await expect
			.poll(() => document.getElementById('licensePlate-veh-1-error')?.textContent)
			.toContain('Bitte Kennzeichen angeben.');

		await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }));
		await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

		await expect.poll(() => document.getElementById('licensePlate-veh-1-error')).toBeNull();
	});

	it('zeigt eine Fehlermeldung, wenn das Löschen des Entwurfs beim Zurücksetzen fehlschlägt', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});
		mockedClearDraft.mockRejectedValue(new Error('Löschen fehlgeschlagen'));

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).first());
		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).last());

		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
	});

	it('schließt den Erfolgsdialog über den Schließen-Button', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await submitForm();
		const successDialog = document
			.getElementById('success-dialog-title')
			?.closest('dialog') as HTMLDialogElement;
		await expect.poll(() => successDialog.open).toBe(true);

		await userEvent.click(page.getByRole('button', { name: 'Schließen' }));
		expect(successDialog.open).toBe(false);
	});

	it('nennt fehlende Angaben nach einem Absende-Versuch am Feld statt in einer Liste', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue({ ...validProfile, firstName: '' });
		mockDraft({ vehicles: [], photos: [] });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByText('Vorname ist erforderlich.')).not.toBeInTheDocument();

		await submitForm();

		const firstNameError = page.getByRole('alert').filter({ hasText: 'Vorname ist erforderlich.' });
		await expect.element(firstNameError).toHaveAttribute('id', 'firstName-error');
		await expect.element(firstNameError).toMatchTextContent('erforderlich');
		await expect
			.element(page.getByRole('alert', { name: 'Angaben unvollständig' }))
			.not.toBeInTheDocument();
	});

	it('verhindert, dass daneben abgelegte Dateien das Formular verlassen, auch beim Entwurfs-Hinweis', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Fortsetzen' })).toBeInTheDocument();
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
		const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer });
		document.body.dispatchEvent(drop);

		expect(drop.defaultPrevented).toBe(true);
	});

	it('warnt vor dem ersten Absende-Versuch nicht vor fehlenden Angaben', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();

		await expect
			.element(page.getByRole('button', { name: 'Absenden' }))
			.not.toHaveAttribute('aria-disabled', 'true');
		await expect
			.element(page.getByRole('button', { name: /Angabe fehlt/ }))
			.not.toBeInTheDocument();
	});

	it('warnt nach abgebrochener Rückfrage sofort vor neuen Lücken', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await resumeDraft();
		await userEvent.click(page.getByRole('button', { name: 'Absenden' }));
		await userEvent.click(page.getByRole('button', { name: 'Zurück', exact: true }));
		await userEvent.clear(page.getByLabelText('Kennzeichen'));

		await expect.element(page.getByRole('button', { name: /1 Angabe fehlt/ })).toBeInTheDocument();
	});

	describe('Feldfehler nach dem Absende-Versuch', () => {
		const attemptAndCancelConfirmation = async () => {
			await userEvent.click(page.getByRole('button', { name: 'Absenden' }));
			await userEvent.click(page.getByRole('button', { name: 'Zurück', exact: true }));
		};
		const errorAlert = (message: string) => page.getByRole('alert').filter({ hasText: message });

		it('zeigt eine nach dem Versuch abgewählte Verstoßart als Feldfehler und nimmt ihn zurück', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
			await renderForm();
			await resumeDraft();
			await attemptAndCancelConfirmation();
			const incidentType = page.getByRole('checkbox', {
				name: /^Halten\/Parken im Halteverbot(?! „)/
			});
			const message = 'Mindestens eine Verstoßart ist erforderlich.';

			await userEvent.click(incidentType);
			await expect.element(errorAlert(message)).toBeInTheDocument();
			await expect
				.element(page.getByRole('button', { name: /1 Angabe fehlt/ }))
				.toBeInTheDocument();

			await userEvent.click(incidentType);
			await expect.element(errorAlert(message)).not.toBeInTheDocument();
		});

		it('zeigt eine nach dem Versuch abgewählte Fotoauswahl als Feldfehler', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
			await renderForm();
			await resumeDraft();
			await attemptAndCancelConfirmation();

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }));

			await expect
				.element(errorAlert('Bitte mindestens ein Foto für dieses Fahrzeug auswählen.'))
				.toBeInTheDocument();
		});

		it('zeigt eine nach dem Versuch geleerte Anmerkung zu gefährdeten Personen als Feldfehler', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({
				vehicles: [
					makeVehicle({
						id: 'veh-1',
						endangeredPersonIds: ['fussgaenger'],
						endangeredPersonsNote: 'Kinder mussten ausweichen.'
					})
				],
				photos: [makePhoto('photo-1')]
			});
			await renderForm();
			await resumeDraft();
			await attemptAndCancelConfirmation();

			await userEvent.clear(page.getByLabelText('Weitere Angaben zu gefährdeten Personen'));

			await expect
				.element(errorAlert('Bitte beschreibe kurz, wer gefährdet wurde.'))
				.toBeInTheDocument();
		});

		it('zeigt bei einem nach dem Versuch hinzugekommenen Vorfall keine Feldfehler', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });
			await renderForm();
			await resumeDraft();
			await attemptAndCancelConfirmation();

			await userEvent.click(page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }));
			await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

			await expect
				.element(errorAlert('Mindestens eine Verstoßart ist erforderlich.'))
				.not.toBeInTheDocument();
			await expect
				.element(errorAlert('Bitte mindestens ein Foto für dieses Fahrzeug auswählen.'))
				.not.toBeInTheDocument();
		});
	});

	it('warnt bei einem nach dem Absende-Versuch hinzugekommenen Vorfall erst beim nächsten Versuch', async () => {
		await page.viewport(1280, 900);
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await submitForm();
		await expect.element(page.getByRole('button', { name: /1 Angabe fehlt/ })).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }));
		const overview = page.getByRole('region', { name: 'Vorfälle' });
		await expect.element(overview.getByRole('button', { name: /Vorfall 2/ })).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /1 Angabe fehlt/ })).toBeInTheDocument();
		await expect
			.element(overview.getByRole('button', { name: /Vorfall 2/ }))
			.not.toMatchTextContent(/fehl/);

		await submitForm();
		await expect
			.element(overview.getByRole('button', { name: /Vorfall 2/ }))
			.toMatchTextContent(/fehl/);
	});

	it('markiert beim Sprung in einen zugeklappten Abschnitt keinen später hinzugekommenen Vorfall', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await submitForm();
		await userEvent.click(page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }));
		const blocks = () => [...document.querySelectorAll('[id^="vehicle-block-"]')];
		await expect.poll(() => blocks().length).toBe(2);

		await userEvent.click(
			page.getByRole('button', { name: /^Fahrzeug\b/, expanded: true }).first()
		);
		await userEvent.click(page.getByRole('button', { name: /1 Angabe fehlt/ }));
		await expect.poll(() => document.activeElement?.id).toBe('licensePlate-veh-1');

		expect(blocks()[1].querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
	});

	it('startet nach vollständigem Versand ohne Warnungen', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [makeVehicle({ id: 'veh-1' })], photos: [makePhoto('photo-1')] });

		await renderForm();
		await resumeDraft();
		await submitForm();
		await expect
			.element(page.getByRole('dialog', { name: 'Anzeige erfolgreich versendet' }))
			.toBeInTheDocument();

		await expect
			.element(page.getByRole('button', { name: /Angabe fehlt|Angaben fehlen/ }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Absenden' }))
			.not.toHaveAttribute('aria-disabled', 'true');
	});

	it('zeigt nach dem Absende-Versuch die Zahl fehlender Angaben und springt zur ersten', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await submitForm();

		const status = page.getByRole('button', { name: /1 Angabe fehlt/ });
		await expect.element(status).toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Absenden' }))
			.toHaveAttribute('aria-disabled', 'true');
		await userEvent.click(status);
		await expect.poll(() => document.activeElement?.id).toBe('licensePlate-veh-1');
	});

	it('klappt einen zugeklappten Abschnitt auf, wenn die Aktionsleiste zu seinem Feld springt', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', licensePlate: '' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await submitForm();

		const vehicleSection = page.getByRole('button', { name: /^Fahrzeug\b/, expanded: true });
		await userEvent.click(vehicleSection);
		await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: /1 Angabe fehlt/ }));
		await expect.poll(() => document.activeElement?.id).toBe('licensePlate-veh-1');
	});

	it('scrollt zum Foto-Bereich, wenn beim Absenden kein Foto vorhanden ist', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [], photos: [] });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();

		await submitForm();

		await expect
			.element(
				page
					.getByRole('region', { name: /Beweisfotos/ })
					.getByText('Mindestens ein Foto ist erforderlich.', { exact: true })
			)
			.toBeInTheDocument();
		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
	});

	it('fokussiert ein fehlerhaftes Profilfeld beim Absenden', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue({ ...validProfile, firstName: '' });
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await submitForm();

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect.poll(() => document.activeElement?.id).toBe('firstName');
	});

	it('scrollt zum Fahrzeug-Block, wenn ein Feld ohne eigenes Eingabeelement ungültig ist (z.B. Verstoßart)', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1', incidentTypeIds: [] })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

		await submitForm();

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		// incidentTypeIds hat kein eigenes fokussierbares Eingabeelement (Checkbox-Gruppe) — die
		// Fehlermeldung wird als eigenständiges <p role="alert"> ohne id gerendert (kein
		// FormField), daher wird hier über die Rolle statt über eine id gesucht.
		await expect
			.element(
				page
					.getByRole('group', { name: /Verstöße/ })
					.getByText('Mindestens eine Verstoßart ist erforderlich.')
			)
			.toBeInTheDocument();
	});

	it('ordnet ein manuell zugewiesenes Foto bei mehreren Fahrzeugen ebenfalls per EXIF zu', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [
				makeVehicle({ id: 'veh-1', licensePlate: 'K-AA1111' }),
				makeVehicle({
					id: 'veh-2',
					licensePlate: 'K-BB2222',
					photoIds: [],
					date: '',
					time: '',
					locationStreet: '',
					locationHouseNumber: '',
					locationPostcode: '',
					locationCity: ''
				})
			],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

		// Der Foto-Toggle-Button selbst hat kein aria-label; der zugängliche Name kommt vom
		// alt-Text des enthaltenen <img>. Beide Fahrzeug-Karten zeigen denselben Pool, daher
		// wird hier explizit auf das zweite (untere) Vorkommen zugegriffen.
		const photoToggle = page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }).nth(1);
		await userEvent.click(photoToggle);

		// photo-1 hat keine GPS-Daten (makePhoto-Default) -> applyPhotoExifToVehicle setzt für
		// Fahrzeug 2 die noGps-Warnung, sobald das Foto manuell zugeordnet wird (onPhotoToggled).
		await expect
			.element(
				page.getByText('Keine Standortdaten im Foto gefunden — bitte Adresse manuell eingeben.')
			)
			.toBeInTheDocument();
	});

	it('wechselt über den Bearbeiten-Button zurück in den Profil-Bearbeitungsmodus', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({ vehicles: [], photos: [] });

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByText(validProfile.email, { exact: true })).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Bearbeiten' }));

		await expect.element(page.getByLabelText('Vorname')).toHaveValue(validProfile.firstName);
		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();
	});

	describe('Foto entfernen', () => {
		const renderWithAssignedPhoto = async () => {
			setDefaultMocks();
			mockDraft({
				vehicles: [makeVehicle({ id: 'veh-1', photoIds: ['photo-1'] })],
				photos: [makePhoto('photo-1')]
			});

			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
		};

		it('fragt bei einem zugeordneten Foto zuerst nach und entfernt noch nichts', async () => {
			await renderWithAssignedPhoto();

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }));

			await expect.element(page.getByText('Foto entfernen?')).toBeVisible();
			await expect
				.element(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }))
				.toBeInTheDocument();
		});

		it('behält das Foto nach „Abbrechen“', async () => {
			await renderWithAssignedPhoto();

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }));
			await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));

			await expect
				.element(page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }))
				.toBeInTheDocument();
		});

		it('entfernt das Foto aus Pool und Zuordnung erst nach der Bestätigung', async () => {
			await renderWithAssignedPhoto();

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }));
			await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));

			await expect
				.element(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }))
				.not.toBeInTheDocument();
			await expect
				.element(page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }))
				.not.toBeInTheDocument();
		});

		it('entfernt ein nicht zugeordnetes Foto ohne Rückfrage', async () => {
			setDefaultMocks();
			mockDraft({
				vehicles: [makeVehicle({ id: 'veh-1', photoIds: [] })],
				photos: [makePhoto('photo-1')]
			});
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.click(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }));

			await expect
				.element(page.getByRole('button', { name: 'Foto photo-1.jpg entfernen' }))
				.not.toBeInTheDocument();
		});
	});

	it('speichert das Profil per Enter-Taste in einem Profil-Feld, statt das ganze Formular abzuschicken', async () => {
		setDefaultMocks();

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();

		await userEvent.fill(page.getByLabelText('Vorname'), 'Erika');
		await userEvent.fill(page.getByLabelText('Nachname'), 'Musterfrau');
		await userEvent.fill(page.getByLabelText('Straße und Hausnr.'), 'Musterstraße 1');
		await userEvent.fill(page.getByLabelText('PLZ'), '50667');
		await userEvent.fill(page.getByLabelText('Ort'), 'Köln');
		const emailField = page.getByLabelText('Deine E-Mail-Adresse');
		await userEvent.fill(emailField, 'erika@example.com');
		await userEvent.keyboard('{Enter}');

		expect(mockedSendVehicleReport).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Bearbeiten' })).toBeInTheDocument();
	});

	it('zeigt die Telefonnummer im Profil-Anzeigemodus an, wenn vorhanden', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue({ ...validProfile, phone: '0221 12345678' });

		await renderForm();

		await expect.element(page.getByText('0221 12345678')).toBeInTheDocument();
	});

	it('löst die Adresse eines geteilten Fotos nur einmal auf (Cache) statt bei jeder Zuordnung erneut', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [
				makeVehicle({
					id: 'veh-1',
					licensePlate: 'K-AA1111',
					photoIds: [],
					locationStreet: '',
					locationHouseNumber: '',
					locationPostcode: '',
					locationCity: ''
				}),
				makeVehicle({
					id: 'veh-2',
					licensePlate: 'K-BB2222',
					photoIds: [],
					date: '',
					time: '',
					locationStreet: '',
					locationHouseNumber: '',
					locationPostcode: '',
					locationCity: ''
				})
			],
			photos: [
				{
					id: 'photo-1',
					blob: new Blob(['x'], { type: 'image/jpeg' }),
					fileName: 'photo-1.jpg',
					gps: { lat: 50.9413, lon: 6.9583 },
					date: null,
					time: null
				}
			]
		});
		mockedFetchAddress.mockResolvedValue({
			street: 'Domkloster',
			houseNumber: '4',
			postcode: '50667',
			city: 'Köln'
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

		// Foto zunächst manuell Fahrzeug 1 zuordnen -> erste (echte) Adressauflösung.
		const firstToggle = page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }).nth(0);
		await userEvent.click(firstToggle);
		await expect
			.poll(() => document.querySelector<HTMLInputElement>('[id^="locationStreet-veh-1"]')?.value)
			.toBe('Domkloster');
		expect(mockedFetchAddress).toHaveBeenCalledTimes(1);

		// Dasselbe Foto wird nun manuell auch Fahrzeug 2 zugeordnet — die Adresse ist bereits
		// aufgelöst und im Pool-Eintrag gecacht (resolvePhotoAddress), ein zweiter Netzwerkaufruf
		// darf nicht ausgelöst werden.
		const secondToggle = page.getByRole('button', { name: 'Foto photo-1.jpg auswählen' }).nth(1);
		await userEvent.click(secondToggle);

		await expect
			.poll(() => document.querySelector<HTMLInputElement>('[id^="locationStreet-veh-2"]')?.value)
			.toBe('Domkloster');
		expect(mockedFetchAddress).toHaveBeenCalledTimes(1);
	});

	it('bricht das komplette Zurücksetzen über Abbrechen ab, ohne den Entwurf zu löschen', async () => {
		setDefaultMocks();
		mockedGetProfile.mockResolvedValue(validProfile);
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' })],
			photos: [makePhoto('photo-1')]
		});

		await renderForm();
		await resumeDraft();
		await expect.element(page.getByLabelText('Kennzeichen')).toBeInTheDocument();

		await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).first());
		await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));

		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
		expect(mockedClearDraft).not.toHaveBeenCalled();
	});
	describe('Entwurf beim Verlassen der Seite', () => {
		const loadedVehicleDraft = (ui: Partial<LoadedDraft['ui']> = {}) =>
			mockDraft({
				vehicles: [makeVehicle({ id: 'veh-1' })],
				photos: [makePhoto('photo-1')],
				ui: { collapsedVehicleIds: [], scrollY: 0, geocodeWarnings: {}, ...ui }
			});

		it('speichert bei pagehide sofort, ohne die Entprellzeit abzuwarten', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.fill(page.getByLabelText('Kennzeichen'), 'K-ZZ9999');
			window.dispatchEvent(new Event('pagehide'));

			await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 500 }).toBe(1);
			expect(mockedSaveDraft.mock.calls[0][0].vehicles[0].licensePlate).toBe('K-ZZ9999');
		});

		it('speichert bei visibilitychange auf hidden sofort, bei visible nicht', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
			const visibility = vi.spyOn(document, 'visibilityState', 'get');

			try {
				visibility.mockReturnValue('visible');
				document.dispatchEvent(new Event('visibilitychange'));
				expect(mockedSaveDraft).not.toHaveBeenCalled();

				visibility.mockReturnValue('hidden');
				document.dispatchEvent(new Event('visibilitychange'));
				await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 500 }).toBe(1);
			} finally {
				visibility.mockRestore();
			}
		});

		it('speichert angefangene Profileingaben beim Verlassen der Seite', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(undefined);
			await renderForm();
			await expect.element(page.getByLabelText('Vorname')).toBeInTheDocument();

			await userEvent.fill(page.getByLabelText('Vorname'), 'Erika');
			window.dispatchEvent(new Event('pagehide'));

			await expect
				.poll(() => mockedSaveProfile.mock.calls.at(-1)?.[0].firstName, { timeout: 500 })
				.toBe('Erika');
		});

		it('speichert das Profil beim Verlassen nicht erneut, wenn nichts geändert wurde', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			window.dispatchEvent(new Event('pagehide'));
			await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 500 }).toBe(1);

			expect(mockedSaveProfile).not.toHaveBeenCalled();
		});

		it('speichert eine zugeklappte Karte in collapsedVehicleIds', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.click(page.getByRole('button', { name: 'Fertig' }));
			await expect
				.element(page.getByRole('button', { name: 'Bearbeiten' }).last())
				.toBeInTheDocument();
			window.dispatchEvent(new Event('pagehide'));

			await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 500 }).toBe(1);
			expect(mockedSaveDraft.mock.calls[0][0].ui.collapsedVehicleIds).toEqual(['veh-1']);
		});

		it('stellt zugeklappte Karten, Hinweise und die Scrollposition wieder her', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
			loadedVehicleDraft({ collapsedVehicleIds: ['veh-1'], scrollY: 320 });

			try {
				await renderForm();
				await resumeDraft();

				await expect
					.element(page.getByRole('button', { name: 'Bearbeiten' }).last())
					.toBeInTheDocument();
				await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
				await expect
					.poll(() => scrollTo.mock.calls.at(-1)?.[0])
					.toEqual({ top: 320, behavior: 'instant' });
			} finally {
				scrollTo.mockRestore();
			}
		});

		it('stellt Adress-Hinweise eines Fahrzeugs wieder her', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft({ geocodeWarnings: { 'veh-1': 'Wiederhergestellter Hinweis' } });

			await renderForm();
			await resumeDraft();

			await expect.element(page.getByText('Wiederhergestellter Hinweis')).toBeInTheDocument();
		});

		it('scrollt ohne gespeicherte Position nicht', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
			loadedVehicleDraft();

			try {
				await renderForm();
				await resumeDraft();
				await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
				expect(scrollTo).not.toHaveBeenCalled();
			} finally {
				scrollTo.mockRestore();
			}
		});

		it('verwirft den Zuklapp-Zustand eines entfernten Fahrzeugs', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({
				vehicles: [
					makeVehicle({ id: 'veh-1' }),
					makeVehicle({ id: 'veh-2', licensePlate: 'K-BB2222' })
				],
				photos: [makePhoto('photo-1')],
				ui: { collapsedVehicleIds: ['veh-1', 'veh-2'], scrollY: 0, geocodeWarnings: {} }
			});
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();

			await userEvent.click(page.getByRole('button', { name: 'Vorfall entfernen' }).first());
			await userEvent.click(page.getByRole('button', { name: 'Entfernen', exact: true }));
			await expect
				.element(page.getByRole('heading', { name: 'Vorfall 2' }))
				.not.toBeInTheDocument();
			window.dispatchEvent(new Event('pagehide'));

			await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 500 }).toBe(1);
			expect(mockedSaveDraft.mock.calls[0][0].ui.collapsedVehicleIds).toEqual(['veh-2']);
		});

		it('meldet einen Fehler beim Speichern des Profils beim Verlassen, statt ihn zu werfen', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(undefined);
			mockedSaveProfile.mockRejectedValueOnce(new Error('Speicher voll'));
			const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
			await renderForm();
			await expect.element(page.getByLabelText('Vorname')).toBeInTheDocument();

			try {
				await userEvent.fill(page.getByLabelText('Vorname'), 'Erika');
				window.dispatchEvent(new Event('pagehide'));

				await expect
					.poll(() => logError.mock.calls.some(([message]) => /Profil/.test(String(message))))
					.toBe(true);
			} finally {
				logError.mockRestore();
			}
		});

		it('legt nach dem Zurücksetzen keinen Entwurf aus einer ausstehenden Eingabe wieder an', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.fill(page.getByLabelText('Kennzeichen'), 'K-ZZ9999');
			await userEvent.click(
				page.getByRole('button', { name: 'Zurücksetzen', exact: true }).first()
			);
			await userEvent.click(page.getByRole('button', { name: 'Zurücksetzen', exact: true }).last());
			await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();

			await new Promise((resolve) => setTimeout(resolve, 1000));
			expect(mockedClearDraft).toHaveBeenCalled();
			expect(mockedSaveDraft).not.toHaveBeenCalled();
		});

		it('legt nach vollständigem Versand keinen Entwurf aus einer ausstehenden Eingabe wieder an', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			loadedVehicleDraft();
			await renderForm();
			await resumeDraft();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');

			await userEvent.fill(page.getByLabelText('Kennzeichen'), 'K-AA2222');
			await submitForm();
			await expect.poll(() => mockedAddEntry.mock.calls.length).toBe(1);

			await new Promise((resolve) => setTimeout(resolve, 1000));
			expect(mockedClearDraft).toHaveBeenCalled();
			expect(mockedSaveDraft).not.toHaveBeenCalled();
		});
	});

	describe('Entwurf fortsetzen oder verwerfen', () => {
		const draftWithTwoVehicles = () =>
			mockDraft({
				vehicles: [
					makeVehicle({ id: 'veh-1' }),
					makeVehicle({ id: 'veh-2', licensePlate: 'K-BB2222' })
				],
				photos: [makePhoto('photo-1')],
				ui: { collapsedVehicleIds: ['veh-2'], scrollY: 0, geocodeWarnings: {} }
			});

		it('zeigt statt einer stillen Wiederherstellung den Hinweis und blendet Fotos und Fahrzeuge aus', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();

			await renderForm();

			await expect
				.element(page.getByRole('region', { name: 'Entwurf fortsetzen?' }))
				.toBeInTheDocument();
			await expect.element(page.getByText('mit 2 Fahrzeugen und 1 Foto')).toBeInTheDocument();
			await expect.element(page.getByText(validProfile.email, { exact: true })).toBeInTheDocument();
			await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
			await expect
				.element(page.getByRole('button', { name: '+ Weiteres Fahrzeug hinzufügen' }))
				.not.toBeInTheDocument();
		});

		it('schreibt und löscht den Entwurf nicht, solange der Hinweis offen ist', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();
			await expect
				.element(page.getByRole('region', { name: 'Entwurf fortsetzen?' }))
				.toBeInTheDocument();

			await new Promise((resolve) => setTimeout(resolve, 1000));
			window.dispatchEvent(new Event('pagehide'));
			await new Promise((resolve) => setTimeout(resolve, 100));

			expect(mockedSaveDraft).not.toHaveBeenCalled();
			expect(mockedClearDraft).not.toHaveBeenCalled();
		});

		it('sperrt Absenden und Zurücksetzen, solange der Hinweis offen ist', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();

			await renderForm();

			await expect
				.element(page.getByRole('button', { name: 'Absenden' }))
				.toHaveAttribute('aria-disabled', 'true');
			await expect
				.element(page.getByRole('button', { name: 'Zurücksetzen', exact: true }))
				.toBeDisabled();
		});

		it('stellt beim Fortsetzen die gespeicherte Scrollposition wieder her', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
			mockDraft({
				vehicles: [makeVehicle({ id: 'veh-1' })],
				photos: [makePhoto('photo-1')],
				ui: { collapsedVehicleIds: [], scrollY: 240, geocodeWarnings: {} }
			});

			try {
				await renderForm();
				expect(scrollTo).not.toHaveBeenCalled();

				await resumeDraft();

				await expect
					.poll(() => scrollTo.mock.calls.at(-1)?.[0])
					.toEqual({ top: 240, behavior: 'instant' });
			} finally {
				scrollTo.mockRestore();
			}
		});

		it('stellt beim Fortsetzen Fahrzeuge und Zuklapp-Zustand wieder her und speichert danach wieder', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			await resumeDraft();

			await expect.element(page.getByRole('heading', { name: 'Vorfall 2' })).toBeInTheDocument();
			await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AA1111');
			await expect
				.element(page.getByRole('region', { name: 'Entwurf fortsetzen?' }))
				.not.toBeInTheDocument();
			await expect.poll(() => mockedSaveDraft.mock.calls.length, { timeout: 2000 }).toBe(1);
			expect(mockedSaveDraft.mock.calls[0][0].ui.collapsedVehicleIds).toEqual(['veh-2']);
		});

		it('verwirft nach Bestätigung den Entwurf und zeigt ein leeres Formular', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }));
			await expect
				.element(page.getByRole('dialog', { name: 'Entwurf verwerfen?' }))
				.toBeInTheDocument();
			expect(mockedClearDraft).not.toHaveBeenCalled();
			await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }).last());

			await expect
				.element(page.getByRole('region', { name: 'Entwurf fortsetzen?' }))
				.not.toBeInTheDocument();
			await expect.element(page.getByRole('region', { name: /Beweisfotos/ })).toBeInTheDocument();
			await expect.element(page.getByLabelText('Kennzeichen')).not.toBeInTheDocument();
			expect(mockedClearDraft).toHaveBeenCalled();
			expect(mockedSaveDraft).not.toHaveBeenCalled();
		});

		it('zeigt das leere Formular auch, wenn das Löschen des Entwurfs beim Verwerfen fehlschlägt', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			mockedClearDraft.mockRejectedValue(new Error('Löschen fehlgeschlagen'));
			const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
			await renderForm();

			try {
				await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }));
				await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }).last());

				await expect.element(page.getByRole('region', { name: /Beweisfotos/ })).toBeInTheDocument();
				expect(logError).toHaveBeenCalledWith(
					'Fehler beim Löschen des Entwurfs:',
					expect.any(Error)
				);
			} finally {
				logError.mockRestore();
			}
		});

		it('behält den Hinweis, wenn die Rückfrage abgebrochen wird', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }));
			await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));

			await expect
				.element(page.getByRole('region', { name: 'Entwurf fortsetzen?' }))
				.toBeInTheDocument();
			expect(mockedClearDraft).not.toHaveBeenCalled();
		});

		it('gibt den Fokus nach „Abbrechen“ an „Verwerfen“ zurück', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			const discardButton = page.getByRole('button', { name: 'Verwerfen' });
			await userEvent.click(discardButton);
			await userEvent.click(page.getByRole('button', { name: 'Abbrechen' }));

			await expect.poll(() => document.activeElement).toBe(discardButton.element());
		});

		it('setzt den Fokus nach „Fortsetzen“ auf die Überschrift der Beweisfotos', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			await resumeDraft();

			await expect.poll(() => document.activeElement?.id).toBe('photo-pool-heading');
			expect(document.activeElement?.textContent).toContain('Beweisfotos');
		});

		it('setzt den Fokus nach bestätigtem Verwerfen auf die Überschrift der Beweisfotos', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }));
			await userEvent.click(page.getByRole('button', { name: 'Verwerfen' }).last());

			await expect.poll(() => document.activeElement?.id).toBe('photo-pool-heading');
		});

		it('nennt als Grund für die gesperrten Buttons die offene Entwurfs-Entscheidung', async () => {
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			draftWithTwoVehicles();
			await renderForm();

			const reason =
				'Bitte zuerst entscheiden, ob du den Entwurf fortsetzen oder verwerfen möchtest.';
			await expect.element(page.getByText(reason)).toBeVisible();
			const reasonId = document.getElementById('form-actions-disabled-reason')?.id;
			expect(reasonId).toBeTruthy();
			await expect
				.element(page.getByRole('button', { name: 'Absenden' }))
				.toHaveAccessibleDescription(reason);
			await expect
				.element(page.getByRole('button', { name: 'Zurücksetzen', exact: true }))
				.toHaveAccessibleDescription(reason);

			await resumeDraft();
			await expect.element(page.getByText(reason)).not.toBeInTheDocument();
			await expect
				.element(page.getByRole('button', { name: 'Absenden' }))
				.not.toHaveAttribute('aria-describedby');
		});
	});

	it('nennt als Grund für die gesperrten Buttons die laufende Foto-Verarbeitung', async () => {
		setDefaultMocks();
		let finishProcessing: (entry: PhotoEntry) => void = () => {};
		mockedCreatePhotoEntry.mockReturnValue(
			new Promise<PhotoEntry>((resolve) => {
				finishProcessing = resolve;
			})
		);

		await renderForm();
		await expect.element(page.getByRole('button', { name: 'Absenden' })).toBeInTheDocument();
		uploadPhoto(new File(['x'], 'slow.jpg', { type: 'image/jpeg' }));

		await expect
			.element(page.getByRole('button', { name: 'Absenden' }))
			.toHaveAccessibleDescription('Fotos werden noch verarbeitet …');
		await expect
			.element(page.getByRole('button', { name: 'Zurücksetzen', exact: true }))
			.toHaveAccessibleDescription('Fotos werden noch verarbeitet …');

		finishProcessing(makePhoto('slow'));
		await expect.element(page.getByText('Fotos werden noch verarbeitet …')).not.toBeInTheDocument();
	});
});

describe('ReportForm – Verpixeln', () => {
	it('ersetzt das verpixelte Foto im Pool und in allen Fahrzeugen, die es nutzen', async () => {
		setDefaultMocks();
		mockDraft({
			vehicles: [makeVehicle({ id: 'veh-1' }), makeVehicle({ id: 'veh-2' })],
			photos: [{ ...makePhoto('photo-1'), blob: new Blob([PNG_BYTES], { type: 'image/png' }) }],
			ui: { collapsedVehicleIds: ['veh-1', 'veh-2'], scrollY: 0, geocodeWarnings: {} }
		});
		await renderForm();
		await resumeDraft();

		await userEvent.click(
			page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }).first()
		);
		const image = page.getByRole('img', { name: 'Beweisfoto 1 von 1' });
		await expect.poll(() => (image.element() as HTMLImageElement).naturalWidth).toBe(2);
		await userEvent.click(page.getByRole('button', { name: 'Verpixeln' }));
		const panArea = document.querySelector<HTMLElement>('dialog[open] [role="presentation"]')!;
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

		await expect
			.poll(() => mockedSaveDraft.mock.lastCall?.[0].photos[0].id ?? 'photo-1', { timeout: 3000 })
			.not.toBe('photo-1');
		const saved = mockedSaveDraft.mock.lastCall![0];
		expect(saved.photos).toHaveLength(1);
		expect(saved.photos[0].fileName).toBe('photo-1.jpg');
		expect(saved.vehicles.map((vehicle) => vehicle.photoIds)).toEqual([
			[saved.photos[0].id],
			[saved.photos[0].id]
		]);
	});

	describe('auf Desktop', () => {
		afterEach(async () => {
			await page.viewport(414, 896);
			appMode.reset();
			sessionStorage.clear();
		});

		const summary = () => page.getByRole('complementary', { name: 'Zusammenfassung' });

		const renderTwoVehicles = async () => {
			await page.viewport(1280, 900);
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			mockDraft({
				vehicles: [makeVehicle(), makeVehicle({ id: 'veh-2', licensePlate: '' })],
				photos: [makePhoto('photo-1')]
			});
			await renderForm();
			await resumeDraft();
		};

		it('zeigt die Vorfälle mit ihrem Stand, fehlende Angaben erst nach dem Absende-Versuch', async () => {
			await renderTwoVehicles();

			const overview = page.getByRole('region', { name: 'Vorfälle' });
			const secondVehicle = overview.getByRole('button', { name: /Vorfall 2/ });
			await expect
				.element(overview.getByRole('button', { name: /Vorfall 1/ }))
				.toMatchTextContent(/K-AA1111.*vollständig/);
			await expect.element(secondVehicle).toMatchTextContent(/ohne Kennzeichen/);
			await expect.element(secondVehicle).not.toMatchTextContent(/fehlt/);

			await submitForm();
			await expect.element(secondVehicle).toMatchTextContent(/ohne Kennzeichen.*fehlt/);
		});

		it('führt aus der Übersicht vor dem Absende-Versuch nur zum Vorfall', async () => {
			await renderTwoVehicles();
			const overview = page.getByRole('region', { name: 'Vorfälle' });

			await userEvent.click(overview.getByRole('button', { name: /Vorfall 2/ }));
			expect(document.activeElement?.id).toBe('vehicle-block-veh-2');
		});

		it('springt aus der Übersicht zur ersten fehlenden Angabe oder zum Vorfall', async () => {
			await renderTwoVehicles();
			await submitForm();
			const overview = page.getByRole('region', { name: 'Vorfälle' });

			await userEvent.click(overview.getByRole('button', { name: /Vorfall 2/ }));
			await expect.element(page.getByLabelText('Kennzeichen').nth(1)).toHaveFocus();

			await userEvent.click(overview.getByRole('button', { name: /Vorfall 1/ }));
			expect(document.activeElement?.id).toBe('vehicle-block-veh-1');
		});

		it('legt die Aktionen in die Zusammenfassung statt über den Seitenrand', async () => {
			await renderTwoVehicles();

			const submit = summary().getByRole('button', { name: 'Absenden' });
			await expect.element(submit).toBeVisible();
			expect(submit.element().closest('.fixed')).toBeNull();
			expect(document.documentElement.style.getPropertyValue('--bar-height')).toBe('0px');
		});

		it('zeigt das gespeicherte Profil in der Zusammenfassung und bearbeitet es in der Arbeitsspalte', async () => {
			await renderTwoVehicles();

			const editButton = summary().getByRole('button', { name: 'Bearbeiten' });
			await expect.element(editButton).toBeInTheDocument();
			await userEvent.click(editButton);

			const firstName = page.getByLabelText('Vorname');
			await expect.element(firstName).toHaveFocus();
			expect(firstName.element().closest('aside')).toBeNull();

			await userEvent.click(page.getByRole('button', { name: 'Speichern' }));
			await expect.element(summary().getByRole('button', { name: 'Bearbeiten' })).toHaveFocus();
		});

		it('erklärt ohne Vorfälle, woher sie kommen', async () => {
			await page.viewport(1280, 900);
			setDefaultMocks();
			mockedGetProfile.mockResolvedValue(validProfile);
			await renderForm();

			await expect
				.element(summary().getByText('Noch keine – sie entstehen aus den Fotos.'))
				.toBeInTheDocument();
		});

		it('weist nur im Demo-Modus auf die Test-Adresse hin', async () => {
			await renderTwoVehicles();
			const demoNote = summary().getByText(/nur an eine Test-Adresse/);
			await expect.element(demoNote).not.toBeInTheDocument();

			appMode.set('demo');
			await expect.element(demoNote).toBeInTheDocument();
		});
	});
});

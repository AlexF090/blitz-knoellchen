import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { CITIES } from '#lib/config/cities.ts';
import {
	buildEmailTemplateInput,
	resolveVehicleIncidentTypes
} from '#lib/email/buildEmailTemplateInput.ts';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import type { PhotoEntry, ProfileFields, VehicleEntry } from '#lib/validation/formSchema.ts';
import VehiclePreviewDialog from './VehiclePreviewDialog.svelte';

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
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: ['halteverbot'],
	date: '2024-01-05',
	time: '10:00',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

const baseProps = () => ({
	dialog: undefined,
	index: 0,
	total: 1,
	pool: [makePhoto('photo-1')] as PhotoEntry[],
	city,
	profile,
	recipientEmail: 'buergeramt@koeln.de',
	missingFieldMessages: [] as string[]
});

const expectedEmail = (vehicle: VehicleEntry, index = 0, total = 1) =>
	city.buildEmailBody(
		buildEmailTemplateInput({
			profile,
			city: CITIES.koeln,
			vehicle,
			incidentTypes: resolveVehicleIncidentTypes(vehicle),
			photoCount: vehicle.photoIds.length,
			vehicleIndex: index + 1,
			vehicleTotal: total
		})
	);

// Der Dialog rendert seinen Inhalt zwar immer, ein geschlossenes <dialog> ist für die
// Sichtbarkeitsprüfungen der Locator-API aber nicht vorhanden — daher vor jeder Assertion öffnen.
const renderOpened = async (props: Record<string, unknown>) => {
	const screen = await render(VehiclePreviewDialog, props);
	const dialog = screen.container.querySelector('dialog') as HTMLDialogElement;
	dialog.showModal();
	return dialog;
};

describe('VehiclePreviewDialog', () => {
	it('zeigt die Mängelliste statt der Vorschau, solange Pflichtfelder fehlen', async () => {
		await renderOpened({
			...baseProps(),
			vehicle: createEmptyVehicle('vehicle-1'),
			missingFieldMessages: ['Kennzeichen fehlt', 'Fahrzeugart fehlt']
		});

		await expect
			.element(page.getByText('Noch nicht einklappbar, bitte prüfen:'))
			.toBeInTheDocument();
		await expect.element(page.getByText('Kennzeichen fehlt')).toBeInTheDocument();
		await expect.element(page.getByText('Fahrzeugart fehlt')).toBeInTheDocument();
		await expect.element(page.getByText('Betreff')).not.toBeInTheDocument();
	});

	it('rendert Empfänger, Betreff und Nachricht der E-Mail bei vollständigen Angaben', async () => {
		const vehicle = makeCompleteVehicle();
		const dialog = await renderOpened({ ...baseProps(), vehicle });

		const email = expectedEmail(vehicle);
		await expect.element(page.getByText('buergeramt@koeln.de')).toBeInTheDocument();
		await expect.element(page.getByText(email.subject)).toBeInTheDocument();
		expect(dialog.querySelector('pre')?.textContent).toBe(email.body);
	});

	it('nummeriert den Betreff nach der Mail-Nummer, nicht nach der Position im Formular', async () => {
		const vehicle = makeCompleteVehicle();
		await renderOpened({
			...baseProps(),
			vehicle,
			index: 3,
			total: 4,
			mailNumbering: { index: 2, total: 2 }
		});

		await expect
			.element(page.getByText(expectedEmail(vehicle, 1, 2).subject))
			.toMatchTextContent('(Fahrzeug 2/2)');
	});

	it('nennt statt der Adresse, dass kein Empfänger hinterlegt ist', async () => {
		await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle(), recipientEmail: null });

		await expect
			.element(page.getByText('Für die Bußgeldstelle Köln ist kein Empfänger hinterlegt.'))
			.toBeInTheDocument();
	});

	it('nennt Behinderung und gefährdete Personen in der Vorschau', async () => {
		const vehicle = makeCompleteVehicle({
			incidentTypeIds: ['gehweg'],
			impairmentIds: ['gehweg-blockiert'],
			endangeredPersonIds: ['kinder-schulweg'],
			endangeredPersonsNote: 'Grundschule gegenüber'
		});
		const dialog = await renderOpened({ ...baseProps(), vehicle });

		const body = dialog.querySelector('pre')?.textContent ?? '';
		expect(body).toContain('Der Gehweg war vollständig blockiert.');
		expect(body).toContain('Kinder auf dem Schulweg');
		expect(body).toContain('Grundschule gegenüber');
	});

	it('nennt die eigene E-Mail-Adresse in Klammern in der Kopie-Zeile', async () => {
		await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle() });

		await expect
			.element(page.getByText(/Eine Kopie geht zusätzlich an deine eigene Adresse/))
			.toMatchTextContent('(erika@example.com)');
	});

	it('lässt die Klammer in der Kopie-Zeile weg, wenn das Profil keine E-Mail-Adresse hat', async () => {
		await renderOpened({
			...baseProps(),
			profile: { ...profile, email: '' },
			vehicle: makeCompleteVehicle()
		});

		await expect
			.element(page.getByText(/Eine Kopie geht zusätzlich an deine eigene Adresse/))
			.not.toMatchTextContent('(');
	});

	it('zeigt bei einem einzelnen Fahrzeug den Titel "Vorschau"', async () => {
		await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle() });

		await expect.element(page.getByRole('dialog', { name: 'Vorschau' })).toBeInTheDocument();
	});

	it('nennt bei mehreren Fahrzeugen die Position im Titel', async () => {
		await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle(), index: 1, total: 3 });

		await expect
			.element(page.getByRole('dialog', { name: 'Vorschau: Fahrzeug 2 von 3' }))
			.toBeInTheDocument();
	});

	it('zeigt die Anhang-Vorschau nur für die dem Fahrzeug zugeordneten Fotos', async () => {
		await renderOpened({
			...baseProps(),
			pool: [makePhoto('photo-1'), makePhoto('photo-2')],
			vehicle: makeCompleteVehicle({ photoIds: ['photo-1'] })
		});

		await expect.element(page.getByRole('list', { name: 'Anhänge' })).toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Beweisfoto 2 von 2 vergrößern' }))
			.not.toBeInTheDocument();
	});

	it('öffnet ein Foto der Vorschau per Klick in der Bildansicht', async () => {
		await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle() });

		await userEvent.click(page.getByRole('button', { name: 'Beweisfoto 1 von 1 vergrößern' }));

		await expect.element(page.getByRole('img', { name: 'Beweisfoto 1 von 1' })).toBeVisible();
	});

	it('zeigt keine Anhang-Vorschau, wenn dem Fahrzeug kein Foto zugeordnet ist', async () => {
		await renderOpened({
			...baseProps(),
			vehicle: makeCompleteVehicle({ photoIds: [] })
		});

		await expect.element(page.getByRole('list', { name: 'Anhänge' })).not.toBeInTheDocument();
	});

	it('schließt den Dialog über den Schließen-Button', async () => {
		const dialog = await renderOpened({ ...baseProps(), vehicle: makeCompleteVehicle() });

		await userEvent.click(page.getByRole('button', { name: 'Schließen' }));

		await expect.poll(() => dialog.open).toBe(false);
	});

	it('nennt frühere Meldungen in der Vorschau nur mit Opt-in des Melders', async () => {
		const previousReports = [
			{
				date: '2026-12-03',
				time: '18:15',
				location: 'Domkloster 4, 50667 Köln',
				source: 'incident' as const
			}
		];
		const optedIn = makeCompleteVehicle({ mentionPreviousReports: true });
		const dialog = await renderOpened({ ...baseProps(), vehicle: optedIn, previousReports });

		expect(dialog.querySelector('pre')?.textContent).toContain('am 03.12.2026 um 18:15 Uhr');
	});

	it('lässt frühere Meldungen ohne Opt-in aus der Vorschau weg', async () => {
		const previousReports = [
			{
				date: '2026-12-03',
				time: '18:15',
				location: 'Domkloster 4, 50667 Köln',
				source: 'incident' as const
			}
		];
		const dialog = await renderOpened({
			...baseProps(),
			vehicle: makeCompleteVehicle({ mentionPreviousReports: false }),
			previousReports
		});

		expect(dialog.querySelector('pre')?.textContent).not.toContain('bereits am');
	});
});

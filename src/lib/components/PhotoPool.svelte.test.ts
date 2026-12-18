import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { PhotoEntry } from '#lib/validation/formSchema.ts';
import PhotoPool from './PhotoPool.svelte';

const makePhoto = (overrides: Partial<PhotoEntry> = {}): PhotoEntry => ({
	id: crypto.randomUUID(),
	blob: new Blob(['x'], { type: 'image/png' }),
	fileName: 'foto.jpg',
	gps: null,
	date: null,
	time: null,
	...overrides
});

const makeFile = (name = 'foto.jpg') => new File(['x'], name, { type: 'image/jpeg' });

const dispatchFileChange = (input: HTMLInputElement, files: File[]) => {
	const dataTransfer = new DataTransfer();
	for (const file of files) dataTransfer.items.add(file);
	input.files = dataTransfer.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
};

const dropFiles = (target: Element, files: File[]) => {
	const dataTransfer = new DataTransfer();
	for (const file of files) dataTransfer.items.add(file);
	target.dispatchEvent(
		new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer })
	);
	target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
};

describe('PhotoPool', () => {
	it('übernimmt abgelegte Fotos und lässt andere Dateien weg', async () => {
		const onAddFiles = vi.fn();
		await render(PhotoPool, { photos: [], maxPhotosPerVehicle: 3, onAddFiles, onRemove: vi.fn() });
		const photo = makeFile('a.jpg');

		dropFiles(page.getByRole('region', { name: /Beweisfotos/ }).element(), [
			photo,
			new File(['x'], 'notiz.pdf', { type: 'application/pdf' })
		]);

		await expect.poll(() => onAddFiles.mock.calls).toEqual([[[photo]]]);
	});

	it('weist darauf hin, wenn abgelegte Dateien keine Fotos sind, bis wieder Fotos hinzukommen', async () => {
		const onAddFiles = vi.fn();
		await render(PhotoPool, { photos: [], maxPhotosPerVehicle: 3, onAddFiles, onRemove: vi.fn() });
		const region = page.getByRole('region', { name: /Beweisfotos/ });
		const notice = page.getByRole('alert').filter({ hasText: 'Nur Fotos lassen sich hinzufügen.' });

		dropFiles(region.element(), [new File(['x'], 'notiz.pdf', { type: 'application/pdf' })]);
		await expect.element(notice).toBeInTheDocument();
		expect(onAddFiles).not.toHaveBeenCalled();

		dropFiles(region.element(), [makeFile('a.jpg')]);
		await expect.element(notice).not.toBeInTheDocument();
	});

	it('fügt den Hinweis bei erneuter Ablage neu ein, damit er erneut angesagt wird', async () => {
		await render(PhotoPool, {
			photos: [makePhoto()],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});
		const region = page.getByRole('region', { name: /Beweisfotos/ });
		const notice = page.getByRole('alert').filter({ hasText: 'Nur Fotos lassen sich hinzufügen.' });
		const pdf = () => new File(['x'], 'notiz.pdf', { type: 'application/pdf' });

		dropFiles(region.element(), [pdf()]);
		await expect.element(notice).toBeInTheDocument();
		const first = notice.element();
		dropFiles(region.element(), [pdf()]);
		await expect.poll(() => notice.element() !== first).toBe(true);
	});

	it('hebt den Abschnitt beim Darüberziehen hervor, bis die Dateien ihn verlassen', async () => {
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});
		const region = page.getByRole('region', { name: /Beweisfotos/ }).element();
		const group = region.querySelector('.group-inset');
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(makeFile());

		const drag = (type: string, target: Element) =>
			target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));

		drag('dragenter', region);
		await expect.poll(() => group?.classList.contains('ring-primary-600')).toBe(true);

		// Wechsel auf ein Kindelement: dragenter dort, dragleave am bisherigen Element.
		drag('dragenter', group!);
		drag('dragleave', region);
		expect(group?.classList.contains('ring-primary-600')).toBe(true);

		drag('dragleave', group!);
		await expect.poll(() => group?.classList.contains('ring-primary-600')).toBe(false);
	});

	it('löst eine hängengebliebene Hervorhebung, sobald der Zeiger woanders zieht', async () => {
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});
		const region = page.getByRole('region', { name: /Beweisfotos/ }).element();
		const group = region.querySelector('.group-inset');
		const dataTransfer = new DataTransfer();
		dataTransfer.items.add(makeFile());

		region.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer }));
		region.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer }));
		await expect.poll(() => group?.classList.contains('ring-primary-600')).toBe(true);

		document.body.dispatchEvent(
			new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer })
		);
		await expect.poll(() => group?.classList.contains('ring-primary-600')).toBe(false);
	});

	it('lässt gezogenen Text unbeachtet', async () => {
		const onAddFiles = vi.fn();
		await render(PhotoPool, { photos: [], maxPhotosPerVehicle: 3, onAddFiles, onRemove: vi.fn() });
		const region = page.getByRole('region', { name: /Beweisfotos/ }).element();
		const dataTransfer = new DataTransfer();
		dataTransfer.setData('text/plain', 'Hallo');

		const dragOver = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer });
		region.dispatchEvent(dragOver);
		region.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));

		expect(dragOver.defaultPrevented).toBe(false);
		expect(onAddFiles).not.toHaveBeenCalled();
	});

	it('ignoriert abgelegte Fotos, solange noch Fotos verarbeitet werden', async () => {
		const onAddFiles = vi.fn();
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 2 },
			onAddFiles,
			onRemove: vi.fn()
		});

		dropFiles(page.getByRole('region', { name: /Beweisfotos/ }).element(), [makeFile()]);

		// Der Drop-Handler bricht synchron ab; ein späterer Aufruf ist ausgeschlossen.
		expect(onAddFiles).not.toHaveBeenCalled();
	});

	it('ruft onAddFiles einmal mit allen ausgewählten Dateien auf', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		const input = container.querySelector<HTMLInputElement>('#photo-pool-input');
		expect(input).not.toBeNull();
		dispatchFileChange(input!, [makeFile('a.jpg'), makeFile('b.jpg')]);

		await expect.poll(() => onAddFiles).toBeCalledTimes(1);
		expect(onAddFiles.mock.calls[0][0]).toHaveLength(2);
	});

	it('ruft onAddFiles nicht auf, wenn die Dateiauswahl leer ist (z.B. Dialog abgebrochen)', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		const input = container.querySelector<HTMLInputElement>('#photo-pool-input');
		dispatchFileChange(input!, []);

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(onAddFiles).not.toHaveBeenCalled();
	});

	it('meldet viele Dateien ohne Limit gesammelt in einem einzigen Aufruf', async () => {
		const onAddFiles = vi.fn();
		const { container } = await render(PhotoPool, {
			photos: [makePhoto(), makePhoto(), makePhoto()],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove: vi.fn()
		});

		const input = container.querySelector<HTMLInputElement>('#photo-pool-input');
		const files = Array.from({ length: 12 }, (_, index) => makeFile(`f${index}.jpg`));
		dispatchFileChange(input!, files);

		await expect.poll(() => onAddFiles).toBeCalledTimes(1);
		expect(onAddFiles.mock.calls[0][0].map((file: File) => file.name)).toEqual(
			files.map((file) => file.name)
		);
	});

	it('nennt kein Pool-Limit, sondern das Limit pro Fahrzeug', async () => {
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect.element(page.getByText('maximal 3 Fotos möglich')).toBeInTheDocument();
		await expect.element(page.getByText('Gesamtlimit')).not.toBeInTheDocument();
	});

	it('zeigt error- und processingError-Props als Alerts an', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			error: 'Mindestens ein Foto ist erforderlich.',
			processingError: 'Foto konnte nicht verarbeitet werden.',
			onAddFiles,
			onRemove
		});

		await expect
			.element(page.getByText('Mindestens ein Foto ist erforderlich.', { exact: true }))
			.toBeInTheDocument();
		await expect
			.element(page.getByText('Foto konnte nicht verarbeitet werden.'))
			.toBeInTheDocument();
	});

	it('zeigt den Fortschritt je Foto sichtbar, aber vor Bildschirmlesern verborgen', async () => {
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 2, total: 5 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		const progressText = page.getByText('Foto 2 von 5 wird verarbeitet …');
		await expect.element(progressText).toBeVisible();
		expect(progressText.element().getAttribute('aria-hidden')).toBe('true');
		expect(container.querySelector<HTMLInputElement>('#photo-pool-input')?.disabled).toBe(true);
	});

	it('hält die Foto-Schaltfläche während der Verarbeitung eingehängt, aber gesperrt', async () => {
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 2 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		const label = container.querySelector<HTMLLabelElement>('label[for="photo-pool-input"]');
		expect(label).not.toBeNull();
		expect(label?.contains(container.querySelector('#photo-pool-input'))).toBe(true);
		expect(container.querySelector<HTMLInputElement>('#photo-pool-input')?.disabled).toBe(true);
		// Die Test-Umgebung lädt kein Tailwind; geprüft wird daher, dass die Sperr-Optik am Label hängt.
		expect(label?.className).toContain('has-[:disabled]:opacity-50');
	});

	it('zeigt einen sichtbaren Fokusring am Label, wenn das Eingabefeld Tastaturfokus hat', async () => {
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		const input = container.querySelector<HTMLInputElement>('#photo-pool-input');
		const label = container.querySelector<HTMLLabelElement>('label[for="photo-pool-input"]');
		// Das Eingabefeld liegt im Label, damit `has-[:focus-visible]` dessen Fokusring zeichnen kann.
		expect(label?.contains(input)).toBe(true);
		expect(label?.className).toContain('has-[:focus-visible]:outline-2');
	});

	it('hat eine dauerhafte, anfangs leere Live-Region', async () => {
		await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect.element(page.getByRole('status')).toBeInTheDocument();
		await expect.poll(() => page.getByRole('status').element().textContent).toBe('');
	});

	it('kündigt Start und Ende der Verarbeitung an, nicht jedes einzelne Foto', async () => {
		const { rerender } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 12 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('12 Fotos werden verarbeitet …');

		await rerender({ progress: { current: 7, total: 12 } });
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('12 Fotos werden verarbeitet …');

		await rerender({ progress: null });
		await expect.element(page.getByRole('status')).toHaveTextContent('12 Fotos verarbeitet');
	});

	it('verwendet für ein einzelnes Foto den Singular in der Ansage', async () => {
		const { rerender } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 1 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect.element(page.getByRole('status')).toHaveTextContent('1 Foto wird verarbeitet …');
		await rerender({ progress: null });
		await expect.element(page.getByRole('status')).toHaveTextContent('1 Foto verarbeitet');
	});

	it('nennt in der Ansage die Fotos, die keinem Fahrzeug zugeordnet sind', async () => {
		const assigned = makePhoto({ fileName: 'zugeordnet.jpg' });
		const unassigned = makePhoto({ fileName: 'offen.jpg' });
		const { rerender } = await render(PhotoPool, {
			photos: [assigned, unassigned],
			usageCounts: { [assigned.id]: 1 },
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 2 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await rerender({ progress: null });
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(
				'2 Fotos verarbeitet. 1 Foto ist keinem Fahrzeug zugeordnet und wird nicht mitgesendet. Wähle es bei einem Fahrzeug aus oder lege mit „+ Weiteres Fahrzeug hinzufügen“ ein neues an.'
			);
	});

	it('meldet bei Fehlern keinen Erfolg, sondern überlässt die Ansage der Fehlermeldung', async () => {
		const { rerender } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			progress: { current: 1, total: 3 },
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await rerender({
			progress: null,
			processingError: '1 von 3 Fotos konnten nicht verarbeitet werden: a.jpg'
		});

		await expect.poll(() => page.getByRole('status').element().textContent).toBe('');
		await expect.element(page.getByRole('alert')).toBeInTheDocument();
	});

	it('lässt die Auswahl ohne laufende Verarbeitung zu', async () => {
		const { container } = await render(PhotoPool, {
			photos: [],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		expect(container.querySelector<HTMLInputElement>('#photo-pool-input')?.disabled).toBe(false);
	});

	it('kennzeichnet nicht zugeordnete Fotos und weist darauf hin, dass sie nicht mitgesendet werden', async () => {
		const assigned = makePhoto({ fileName: 'zugeordnet.jpg' });
		const unassigned = makePhoto({ fileName: 'offen.jpg' });
		await render(PhotoPool, {
			photos: [assigned, unassigned],
			usageCounts: { [assigned.id]: 1 },
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		const badge = page.getByText('nicht zugeordnet', { exact: true });
		await expect.element(badge).toBeInTheDocument();
		expect(badge.element().getAttribute('aria-hidden')).toBe('true');
		// Der Zustand steckt im Namen des Foto-Buttons statt im verborgenen Badge.
		await expect
			.element(page.getByRole('button', { name: 'Foto offen.jpg vergrößern, nicht zugeordnet' }))
			.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Foto zugeordnet.jpg vergrößern', exact: true }))
			.toBeInTheDocument();
		await expect
			.element(
				page.getByText(
					'1 Foto ist keinem Fahrzeug zugeordnet und wird nicht mitgesendet. Wähle es bei einem Fahrzeug aus oder lege mit „+ Weiteres Fahrzeug hinzufügen“ ein neues an.'
				)
			)
			.toBeInTheDocument();
	});

	it('nennt im Hinweis die Zahl mehrerer nicht zugeordneter Fotos', async () => {
		await render(PhotoPool, {
			photos: [makePhoto(), makePhoto(), makePhoto()],
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect
			.element(
				page.getByText('3 Fotos sind keinem Fahrzeug zugeordnet und werden nicht mitgesendet.', {
					exact: false
				})
			)
			.toBeInTheDocument();
	});

	it('zeigt kein Badge „nicht zugeordnet“, wenn alle Fotos zugeordnet sind', async () => {
		const photo = makePhoto();
		await render(PhotoPool, {
			photos: [photo],
			usageCounts: { [photo.id]: 1 },
			maxPhotosPerVehicle: 3,
			onAddFiles: vi.fn(),
			onRemove: vi.fn()
		});

		await expect.element(page.getByText('nicht zugeordnet')).not.toBeInTheDocument();
		await expect.element(page.getByText('nicht mitgesendet')).not.toBeInTheDocument();
	});

	it('ruft onRemove mit der korrekten photoId auf', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const photo = makePhoto({ fileName: 'zuentfernen.jpg' });
		await render(PhotoPool, {
			photos: [photo],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		const removeButton = page.getByRole('button', { name: 'Foto zuentfernen.jpg entfernen' });
		await removeButton.click();

		expect(onRemove).toHaveBeenCalledWith(photo.id);
	});

	it('öffnet die Bildansicht beim Klick auf ein Foto', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const photo = makePhoto({ fileName: 'gross.jpg' });
		await render(PhotoPool, {
			photos: [photo],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		const photoButton = page.getByRole('button', { name: 'Foto gross.jpg vergrößern' });
		await photoButton.click();

		await expect.element(page.getByRole('dialog', { name: 'Bildansicht' })).toBeInTheDocument();
	});

	it('schließt die Bildansicht wieder, wenn sie über den Hintergrund geschlossen wird', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const photo = makePhoto({ fileName: 'gross.jpg' });
		const { container } = await render(PhotoPool, {
			photos: [photo],
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		const photoButton = page.getByRole('button', { name: 'Foto gross.jpg vergrößern' });
		await photoButton.click();
		const dialog = container.querySelector<HTMLDialogElement>('dialog');
		await expect.poll(() => dialog?.open).toBe(true);

		dialog?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

		await expect.poll(() => dialog?.open).toBe(false);
	});

	it('zeigt das usageCounts-Badge mit dem korrekten Wert an, wenn ein Foto mehrfach genutzt wird', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const photo = makePhoto();
		await render(PhotoPool, {
			photos: [photo],
			usageCounts: { [photo.id]: 2 },
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		await expect.element(page.getByLabelText('Verwendet bei 2 Fahrzeugen')).toBeInTheDocument();
	});

	it('zeigt kein Badge, wenn usageCounts für das Foto <= 1 ist', async () => {
		const onAddFiles = vi.fn();
		const onRemove = vi.fn();
		const photo = makePhoto();
		await render(PhotoPool, {
			photos: [photo],
			usageCounts: { [photo.id]: 1 },
			maxPhotosPerVehicle: 3,
			onAddFiles,
			onRemove
		});

		await expect.element(page.getByLabelText(/Verwendet bei/)).not.toBeInTheDocument();
	});
});

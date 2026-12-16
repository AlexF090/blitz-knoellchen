import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { parsePlateFromOcr } from '#lib/ocr/parsePlateFromOcr.ts';
import type { PlateRecognizer } from '#lib/ocr/plateRecognizer.ts';
import { readPlateFromPhoto } from '#lib/ocr/readPlateFromPhoto.ts';
import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';
import { SUBMIT_ATTEMPT_KEY } from '#lib/validation/submitAttempt.ts';
import PlateLightboxFooter from './PlateLightboxFooter.svelte';

// Die Bildverarbeitung testet readPlateFromPhoto.svelte.test.ts. Hier liest der Ersatz nur einmal
// Text und parst ihn, damit die Leiste mit einfachen Recognizer-Attrappen arbeitet.
vi.mock('#lib/ocr/readPlateFromPhoto.ts', () => ({
	readPlateFromPhoto: vi.fn(async (recognizer: PlateRecognizer, photo: Blob) =>
		parsePlateFromOcr(await recognizer.readText(photo, 'line'))
	)
}));

const makePhoto = (): Promise<Blob> => {
	const canvas = document.createElement('canvas');
	canvas.width = 200;
	canvas.height = 100;
	canvas.getContext('2d')!.fillRect(0, 0, 200, 100);
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
};

const makeRecognizer = (text: string) => {
	const readText = vi.fn<PlateRecognizer['readText']>().mockResolvedValue(text);
	const terminate = vi.fn<PlateRecognizer['terminate']>().mockResolvedValue(undefined);
	return { recognizer: { readText, terminate } satisfies PlateRecognizer, readText, terminate };
};

interface FooterOptions {
	licensePlate?: string;
	licensePlateCountry?: string;
	error?: string;
	liveError?: string;
	getVisibleRegion?: () => VisibleRegion | null;
}

/** Das Kennzeichen ist wie in VehicleBlock gebunden; `state` spiegelt, was die Leiste schreibt. */
const renderFooter = async (
	createRecognizer: () => Promise<PlateRecognizer>,
	options: FooterOptions = {}
) => {
	const state = $state({ licensePlate: options.licensePlate ?? '' });
	const view = await render(PlateLightboxFooter, {
		photo: await makePhoto(),
		fieldId: 'plate-test',
		licensePlateCountry: options.licensePlateCountry ?? 'D',
		error: options.error,
		liveError: options.liveError,
		getVisibleRegion: options.getVisibleRegion,
		createRecognizer,
		get licensePlate() {
			return state.licensePlate;
		},
		set licensePlate(value: string) {
			state.licensePlate = value;
		}
	});
	return { state, ...view };
};

const readButton = () => page.getByRole('button', { name: /Aus Foto lesen|Liest/ });

describe('PlateLightboxFooter', () => {
	it('zeigt das Kennzeichenfeld mit sichtbarer Beschriftung und dem aktuellen Wert', async () => {
		const { recognizer } = makeRecognizer('');
		await renderFooter(async () => recognizer, { licensePlate: 'K-AB1234' });

		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
	});

	it('liest mit einem Klick genau einmal den sichtbaren Ausschnitt', async () => {
		const { recognizer, readText } = makeRecognizer('D K-AB 1234');
		const region: VisibleRegion = {
			rectangle: { x: 20, y: 10, width: 80, height: 30 },
			coverage: 0.12
		};
		vi.mocked(readPlateFromPhoto).mockClear();
		const { state } = await renderFooter(async () => recognizer, {
			getVisibleRegion: () => region
		});

		await userEvent.click(readButton());

		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
		expect(state.licensePlate).toBe('K-AB1234');
		expect(readText).toHaveBeenCalledTimes(1);
		expect(readPlateFromPhoto).toHaveBeenCalledExactlyOnceWith(
			recognizer,
			expect.any(Blob),
			region
		);
	});

	it('liest das ganze Foto, wenn keine Ansicht geliefert wird', async () => {
		const { recognizer } = makeRecognizer('K-AB 1234');
		vi.mocked(readPlateFromPhoto).mockClear();
		await renderFooter(async () => recognizer, { getVisibleRegion: () => null });

		await userEvent.click(readButton());

		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
		expect(vi.mocked(readPlateFromPhoto).mock.calls[0][2]).toBeNull();
	});

	it('markiert nach dem Treffer den Text im Feld und meldet das Ergebnis', async () => {
		const { recognizer } = makeRecognizer('K-AB 1234');
		await renderFooter(async () => recognizer);

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Kennzeichen erkannt, bitte prüfen');
		const input = page.getByLabelText('Kennzeichen').element() as HTMLInputElement;
		expect(document.activeElement).toBe(input);
		expect([input.selectionStart, input.selectionEnd]).toEqual([0, 'K-AB1234'.length]);
	});

	it('zeigt während des Ladens „Liest …“ und sperrt den Button', async () => {
		const { recognizer } = makeRecognizer('K-AB 1234');
		let finishLoading: (value: PlateRecognizer) => void = () => {};
		const { unmount } = await renderFooter(
			() =>
				new Promise<PlateRecognizer>((resolve) => {
					finishLoading = resolve;
				})
		);

		await userEvent.click(readButton());

		const busy = page.getByRole('button', { name: 'Liest …' });
		await expect.element(busy).toHaveAttribute('aria-disabled', 'true');
		await expect.element(busy).toHaveAttribute('aria-busy', 'true');
		await expect.element(page.getByRole('status')).toMatchTextContent('Texterkennung wird geladen');

		finishLoading(recognizer);
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
		await expect.element(page.getByRole('button', { name: 'Aus Foto lesen' })).toBeEnabled();
		await unmount();
	});

	it('behält den Fokus auf dem Button, ignoriert Klicks beim Laden und behält ihn nach einem Fehler', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		let failLoading: (error: Error) => void = () => {};
		const createRecognizer = vi.fn(
			() =>
				new Promise<PlateRecognizer>((_, reject) => {
					failLoading = reject;
				})
		);
		await renderFooter(createRecognizer);
		const button = readButton().element() as HTMLButtonElement;
		button.focus();

		await userEvent.click(readButton());
		await expect.element(page.getByRole('status')).toMatchTextContent('Texterkennung wird geladen');
		button.click();
		expect(document.activeElement).toBe(button);
		expect(createRecognizer).toHaveBeenCalledTimes(1);

		failLoading(new Error('offline'));
		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung hat nicht funktioniert');
		expect(document.activeElement).toBe(button);
		consoleError.mockRestore();
	});

	it('meldet offline vorab, dass die Texterkennung eine Internetverbindung braucht', async () => {
		const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		const createRecognizer = vi.fn<() => Promise<PlateRecognizer>>();
		await renderFooter(createRecognizer);

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung braucht eine Internetverbindung.');
		expect(createRecognizer).not.toHaveBeenCalled();
		onLine.mockRestore();
	});

	it('protokolliert den Fehler, wenn das Laden scheitert', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('kaputt');
		await renderFooter(() => Promise.reject(failure));

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung hat nicht funktioniert');
		expect(consoleError).toHaveBeenCalledWith(
			'Kennzeichen konnte nicht aus dem Foto gelesen werden',
			failure
		);
		consoleError.mockRestore();
	});

	it('lässt das Feld unverändert und rät zum Heranzoomen, wenn nichts erkannt wurde', async () => {
		const { recognizer } = makeRecognizer('Hallo');
		const { state } = await renderFooter(async () => recognizer, { licensePlate: 'M-XY77' });

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Kein Kennzeichen erkannt – näher heranzoomen und erneut versuchen');
		expect(state.licensePlate).toBe('M-XY77');
	});

	it('lädt die Texterkennung nur einmal für mehrere Versuche', async () => {
		const { recognizer, readText } = makeRecognizer('K-AB 1234');
		const createRecognizer = vi.fn(async () => recognizer);
		await renderFooter(createRecognizer);

		await userEvent.click(readButton());
		await expect.element(page.getByRole('button', { name: 'Aus Foto lesen' })).toBeEnabled();
		await userEvent.click(readButton());

		await expect.poll(() => readText.mock.calls.length).toBe(2);
		expect(createRecognizer).toHaveBeenCalledTimes(1);
	});

	it('meldet einen Ladefehler, lässt das Feld nutzbar und versucht es erneut', async () => {
		const { recognizer } = makeRecognizer('K-AB 1234');
		const createRecognizer = vi
			.fn<() => Promise<PlateRecognizer>>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce(recognizer);
		const { state } = await renderFooter(createRecognizer);

		await userEvent.click(readButton());
		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung hat nicht funktioniert');
		await userEvent.fill(page.getByLabelText('Kennzeichen'), 'b xy 12');
		expect(state.licensePlate).toBe('B XY 12');

		await userEvent.click(readButton());
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');
	});

	it('meldet einen Lesefehler und beendet den Worker', async () => {
		const { recognizer, readText, terminate } = makeRecognizer('');
		readText.mockRejectedValueOnce(new Error('kaputt'));
		await renderFooter(async () => recognizer);

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung hat nicht funktioniert');
		expect(terminate).toHaveBeenCalledTimes(1);
	});

	it('beendet den Worker beim Entfernen der Leiste', async () => {
		const { recognizer, terminate } = makeRecognizer('K-AB 1234');
		const { unmount } = await renderFooter(async () => recognizer);
		await userEvent.click(readButton());
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');

		await unmount();

		expect(terminate).toHaveBeenCalledTimes(1);
	});

	it('beendet einen Worker, der erst nach dem Entfernen der Leiste fertig wird', async () => {
		const { recognizer, terminate } = makeRecognizer('K-AB 1234');
		let finishLoading: (value: PlateRecognizer) => void = () => {};
		const { unmount } = await renderFooter(
			() =>
				new Promise<PlateRecognizer>((resolve) => {
					finishLoading = resolve;
				})
		);
		await userEvent.click(readButton());
		await expect.element(page.getByRole('status')).toMatchTextContent('Texterkennung wird geladen');

		await unmount();
		finishLoading(recognizer);

		await expect.poll(() => terminate.mock.calls.length).toBe(1);
	});

	it('verwirft ein Ergebnis, das nach dem Entfernen der Leiste eintrifft', async () => {
		const { recognizer, readText } = makeRecognizer('K-AB 1234');
		let finishReading: (text: string) => void = () => {};
		readText.mockImplementationOnce(
			() =>
				new Promise<string>((resolve) => {
					finishReading = resolve;
				})
		);
		const { state, unmount } = await renderFooter(async () => recognizer);
		await userEvent.click(readButton());
		await expect.element(page.getByRole('status')).toMatchTextContent('wird gelesen');

		await unmount();
		finishReading('K-AB 1234');
		await Promise.resolve();

		expect(state.licensePlate).toBe('');
	});

	it('übersteht, dass das Beenden des Workers beim Entfernen der Leiste fehlschlägt', async () => {
		const { recognizer, terminate } = makeRecognizer('K-AB 1234');
		terminate.mockRejectedValue(new Error('schon weg'));
		const { unmount } = await renderFooter(async () => recognizer);
		await userEvent.click(readButton());
		await expect.element(page.getByLabelText('Kennzeichen')).toHaveValue('K-AB1234');

		await unmount();

		await expect.poll(() => terminate.mock.calls.length).toBe(1);
	});

	it('übersteht, dass das Beenden nach einem Lesefehler fehlschlägt', async () => {
		const { recognizer, readText, terminate } = makeRecognizer('');
		readText.mockRejectedValueOnce(new Error('kaputt'));
		terminate.mockRejectedValue(new Error('schon weg'));
		await renderFooter(async () => recognizer);

		await userEvent.click(readButton());

		await expect
			.element(page.getByRole('status'))
			.toMatchTextContent('Die Texterkennung hat nicht funktioniert');
		expect(terminate).toHaveBeenCalledTimes(1);
	});

	it('ignoriert einen Lesefehler, der nach dem Entfernen der Leiste eintrifft', async () => {
		const { recognizer, readText, terminate } = makeRecognizer('');
		let failReading: (error: Error) => void = () => {};
		readText.mockImplementationOnce(
			() =>
				new Promise<string>((_, reject) => {
					failReading = reject;
				})
		);
		const { unmount } = await renderFooter(async () => recognizer);
		await userEvent.click(readButton());
		await expect.element(page.getByRole('status')).toMatchTextContent('wird gelesen');

		await unmount();
		terminate.mockClear();
		failReading(new Error('kaputt'));
		await Promise.resolve();

		expect(terminate).not.toHaveBeenCalled();
	});

	it('beendet einen verspäteten Worker auch dann ohne Fehler, wenn das Beenden scheitert', async () => {
		const { recognizer, terminate } = makeRecognizer('K-AB 1234');
		terminate.mockRejectedValue(new Error('schon weg'));
		let finishLoading: (value: PlateRecognizer) => void = () => {};
		const { unmount } = await renderFooter(
			() =>
				new Promise<PlateRecognizer>((resolve) => {
					finishLoading = resolve;
				})
		);
		await userEvent.click(readButton());
		await expect.element(page.getByRole('status')).toMatchTextContent('Texterkennung wird geladen');

		await unmount();
		finishLoading(recognizer);

		await expect.poll(() => terminate.mock.calls.length).toBe(1);
	});

	it('zeigt den Formularfehler am Feld', async () => {
		const { recognizer } = makeRecognizer('');
		await renderFooter(async () => recognizer, {
			error: 'Bitte Kennzeichen angeben.',
			liveError: 'Bitte Kennzeichen angeben.'
		});

		await expect.element(page.getByRole('alert')).toMatchTextContent('Bitte Kennzeichen angeben.');
	});

	describe('Live-Fehler des Kennzeichens', () => {
		const renderWithLiveError = async (attempted: boolean) =>
			render(PlateLightboxFooter, {
				props: {
					photo: await makePhoto(),
					fieldId: 'plate-live',
					licensePlate: '',
					licensePlateCountry: 'D',
					liveError: 'Bitte Kennzeichen angeben.'
				},
				context: new Map([[SUBMIT_ATTEMPT_KEY, { attempted }]])
			});

		it('zeigt ihn nach einem Absende-Versuch ohne Blur', async () => {
			await renderWithLiveError(true);

			await expect
				.element(page.getByRole('alert'))
				.toMatchTextContent('Bitte Kennzeichen angeben.');
		});

		it('zeigt ihn vor dem Absende-Versuch nicht', async () => {
			await renderWithLiveError(false);

			expect(document.querySelector('[role="alert"]')).toBeNull();
		});
	});

	it.each([
		['D', true],
		['DE', true],
		['', true],
		['NL', false]
	])('zeigt „Aus Foto lesen“ beim Land „%s“: %s', async (licensePlateCountry, isShown) => {
		const { recognizer } = makeRecognizer('');
		await renderFooter(async () => recognizer, { licensePlateCountry });

		if (isShown) {
			await expect.element(readButton()).toBeInTheDocument();
		} else {
			await expect.element(readButton()).not.toBeInTheDocument();
		}
	});
});

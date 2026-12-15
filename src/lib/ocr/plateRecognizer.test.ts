import { PSM } from 'tesseract.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlateRecognizerWith, type OcrWorker, type TesseractModule } from './plateRecognizer';

const makeWorker = (overrides: Partial<OcrWorker> = {}) => {
	const worker = {
		setParameters: vi.fn<OcrWorker['setParameters']>().mockResolvedValue(undefined),
		recognize: vi.fn<OcrWorker['recognize']>().mockResolvedValue({
			data: { text: 'K-AB 1234\n', blocks: null }
		}),
		terminate: vi.fn<OcrWorker['terminate']>().mockResolvedValue(undefined),
		...overrides
	};
	return worker;
};

const makeModule = (workerPromise: Promise<OcrWorker>) => {
	const createWorker = vi.fn<TesseractModule['createWorker']>().mockReturnValue(workerPromise);
	const loadTesseract = vi.fn(async (): Promise<TesseractModule> => ({
		createWorker,
		OEM: { LSTM_ONLY: 1 },
		PSM
	}));
	return { createWorker, loadTesseract };
};

const dependencies = (loadTesseract: () => Promise<TesseractModule>) => ({
	loadTesseract,
	origin: 'https://app.example',
	startupTimeoutMilliseconds: 90_000
});

describe('createPlateRecognizerWith', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('startet den Worker mit den selbst ausgelieferten Dateien und begrenzt die Zeichen', async () => {
		const worker = makeWorker();
		const { createWorker, loadTesseract } = makeModule(Promise.resolve(worker));

		await createPlateRecognizerWith(dependencies(loadTesseract));

		expect(loadTesseract).toHaveBeenCalledTimes(1);
		expect(createWorker).toHaveBeenCalledExactlyOnceWith('eng', 1, {
			workerPath: 'https://app.example/ocr/worker.min.js',
			corePath: 'https://app.example/ocr',
			langPath: 'https://app.example/ocr',
			gzip: true,
			cacheMethod: 'none',
			errorHandler: expect.any(Function)
		});
		expect(worker.setParameters).toHaveBeenCalledWith({
			tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -'
		});
	});

	it('liest eine Zeile mit PSM SINGLE_LINE und liefert den Text', async () => {
		const worker = makeWorker();
		const recognizer = await createPlateRecognizerWith(
			dependencies(makeModule(Promise.resolve(worker)).loadTesseract)
		);
		const image = new Blob(['x']);

		expect(await recognizer.readText(image, 'line')).toBe('K-AB 1234\n');

		expect(worker.setParameters).toHaveBeenLastCalledWith({
			tessedit_pageseg_mode: PSM.SINGLE_LINE
		});
		expect(worker.recognize).toHaveBeenCalledWith(image, {}, { blocks: true });
	});

	it('liest verstreuten Text mit PSM SPARSE_TEXT und setzt Lücken aus den Zeichenrahmen', async () => {
		const symbol = (text: string, x0: number, x1: number, y1: number) => ({
			text,
			bbox: { x0, x1, y0: 0, y1 }
		});
		const worker = makeWorker({
			recognize: vi.fn<OcrWorker['recognize']>().mockResolvedValue({
				data: {
					text: 'SK',
					blocks: [
						{
							paragraphs: [
								{
									lines: [
										{
											words: [
												{
													symbols: [symbol('S', 0, 23, 25), symbol('K', 28, 70, 100)]
												}
											]
										}
									]
								}
							]
						}
					]
				}
			})
		});
		const recognizer = await createPlateRecognizerWith(
			dependencies(makeModule(Promise.resolve(worker)).loadTesseract)
		);

		expect(await recognizer.readText(new Blob(['x']), 'scattered')).toBe('S K');
		expect(worker.setParameters).toHaveBeenLastCalledWith({
			tessedit_pageseg_mode: PSM.SPARSE_TEXT
		});
	});

	it('trennt Wörter der Erkennung im zusammengesetzten Text', async () => {
		const symbol = (text: string, x0: number, x1: number) => ({
			text,
			bbox: { x0, x1, y0: 0, y1: 100 }
		});
		const worker = makeWorker({
			recognize: vi.fn<OcrWorker['recognize']>().mockResolvedValue({
				data: {
					text: 'BN K',
					blocks: [
						{
							paragraphs: [
								{
									lines: [
										{
											words: [
												{ symbols: [symbol('B', 0, 40), symbol('N', 41, 80)] },
												{ symbols: [symbol('K', 82, 120)] }
											]
										}
									]
								}
							]
						}
					]
				}
			})
		});
		const recognizer = await createPlateRecognizerWith(
			dependencies(makeModule(Promise.resolve(worker)).loadTesseract)
		);

		expect(await recognizer.readText(new Blob(['x']), 'line')).toBe('BN K');
	});

	it('übergibt der Bibliothek einen Fehlerhandler, der nichts wirft', async () => {
		const { createWorker, loadTesseract } = makeModule(Promise.resolve(makeWorker()));

		await createPlateRecognizerWith(dependencies(loadTesseract));

		const { errorHandler } = createWorker.mock.calls[0][2];
		expect(() => errorHandler()).not.toThrow();
	});

	it('beendet den Worker über terminate', async () => {
		const worker = makeWorker();
		const recognizer = await createPlateRecognizerWith(
			dependencies(makeModule(Promise.resolve(worker)).loadTesseract)
		);

		await recognizer.terminate();

		expect(worker.terminate).toHaveBeenCalledTimes(1);
	});

	it('bricht nach dem Timeout mit klarer Meldung ab und beendet einen später startenden Worker', async () => {
		const worker = makeWorker();
		let startWorker: (value: OcrWorker) => void = () => {};
		const { loadTesseract } = makeModule(
			new Promise<OcrWorker>((resolve) => {
				startWorker = resolve;
			})
		);

		const outcome = createPlateRecognizerWith(dependencies(loadTesseract));
		const assertion = expect(outcome).rejects.toThrow(
			'Zeitüberschreitung beim Laden der Texterkennung.'
		);
		await vi.advanceTimersByTimeAsync(90_000);
		await assertion;

		startWorker(worker);
		await vi.advanceTimersByTimeAsync(0);
		expect(worker.terminate).toHaveBeenCalledTimes(1);
	});

	it('räumt den Start-Timeout nach erfolgreichem Start ab', async () => {
		const { loadTesseract } = makeModule(Promise.resolve(makeWorker()));

		await createPlateRecognizerWith(dependencies(loadTesseract));

		expect(vi.getTimerCount()).toBe(0);
	});

	it('übersteht, dass das Beenden eines verspäteten Workers fehlschlägt', async () => {
		const worker = makeWorker({
			terminate: vi.fn<OcrWorker['terminate']>().mockRejectedValue(new Error('schon weg'))
		});
		let startWorker: (value: OcrWorker) => void = () => {};
		const { loadTesseract } = makeModule(
			new Promise<OcrWorker>((resolve) => {
				startWorker = resolve;
			})
		);
		const outcome = createPlateRecognizerWith(dependencies(loadTesseract));
		const assertion = expect(outcome).rejects.toThrow('Zeitüberschreitung');
		await vi.advanceTimersByTimeAsync(90_000);
		await assertion;

		startWorker(worker);
		await vi.advanceTimersByTimeAsync(0);

		expect(worker.terminate).toHaveBeenCalledTimes(1);
	});

	it('reicht einen Startfehler des Workers weiter', async () => {
		const { loadTesseract } = makeModule(Promise.reject(new Error('Kern nicht ladbar')));

		await expect(createPlateRecognizerWith(dependencies(loadTesseract))).rejects.toThrow(
			'Kern nicht ladbar'
		);
	});

	it('beendet den Worker, wenn das Setzen der Zeichenliste scheitert', async () => {
		const worker = makeWorker({
			setParameters: vi.fn<OcrWorker['setParameters']>().mockRejectedValue(new Error('kaputt'))
		});
		const { loadTesseract } = makeModule(Promise.resolve(worker));

		await expect(createPlateRecognizerWith(dependencies(loadTesseract))).rejects.toThrow('kaputt');
		expect(worker.terminate).toHaveBeenCalledTimes(1);
	});

	it('meldet den ursprünglichen Fehler, auch wenn das Beenden danach scheitert', async () => {
		const worker = makeWorker({
			setParameters: vi.fn<OcrWorker['setParameters']>().mockRejectedValue(new Error('kaputt')),
			terminate: vi.fn<OcrWorker['terminate']>().mockRejectedValue(new Error('schon weg'))
		});
		const { loadTesseract } = makeModule(Promise.resolve(worker));

		await expect(createPlateRecognizerWith(dependencies(loadTesseract))).rejects.toThrow('kaputt');
	});

	it('reicht den Fehler weiter, wenn tesseract.js nicht geladen werden kann', async () => {
		const loadTesseract = vi.fn().mockRejectedValue(new Error('Netz weg'));

		await expect(createPlateRecognizerWith(dependencies(loadTesseract))).rejects.toThrow(
			'Netz weg'
		);
	});
});

describe('createPlateRecognizer', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.doUnmock('tesseract.js');
		vi.resetModules();
	});

	it('lädt tesseract.js erst beim Aufruf und nutzt den Ursprung der Seite', async () => {
		const createWorker = vi.fn().mockResolvedValue(makeWorker());
		vi.resetModules();
		vi.doMock('tesseract.js', () => ({ createWorker, OEM: { LSTM_ONLY: 1 }, PSM }));
		vi.stubGlobal('location', { origin: 'https://blitz.example' });
		const { createPlateRecognizer: createWithMock } = await import('./plateRecognizer');
		expect(createWorker).not.toHaveBeenCalled();

		await createWithMock();

		expect(createWorker).toHaveBeenCalledExactlyOnceWith(
			'eng',
			1,
			expect.objectContaining({ workerPath: 'https://blitz.example/ocr/worker.min.js' })
		);
	});
});

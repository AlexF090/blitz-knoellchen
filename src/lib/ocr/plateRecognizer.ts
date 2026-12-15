import type { PSM } from 'tesseract.js';
import { joinSymbolsByGap } from '#lib/ocr/joinSymbolsByGap.ts';
import { OCR_ASSET_BASE_PATH } from '#lib/ocr/ocrAssets.ts';

/** Wie der Text im Bild angeordnet ist: eine Zeile (Zuschnitt) oder verstreut (ganzes Foto). */
export type TextLayout = 'line' | 'scattered';

/** Liest Text aus Bildern. Hält einen Worker offen, bis `terminate` ihn beendet. */
export interface PlateRecognizer {
	readText: (image: Blob, layout: TextLayout) => Promise<string>;
	terminate: () => Promise<void>;
}

/** Startet die Texterkennung; lädt beim ersten Aufruf mehrere MB nach. */
export type CreatePlateRecognizer = () => Promise<PlateRecognizer>;

/** Der Teil des tesseract.js-Workers, den dieses Modul braucht. */
export interface OcrWorker {
	setParameters: (parameters: {
		tessedit_char_whitelist?: string;
		tessedit_pageseg_mode?: PSM;
	}) => Promise<unknown>;
	recognize: (
		image: Blob,
		options: object,
		output: { blocks: boolean }
	) => Promise<{
		data: {
			text: string;
			blocks:
				| {
						paragraphs: {
							lines: {
								words: {
									symbols: {
										text: string;
										bbox: { x0: number; x1: number; y0: number; y1: number };
									}[];
								}[];
							}[];
						}[];
				  }[]
				| null;
		};
	}>;
	terminate: () => Promise<unknown>;
}

/** Der Teil des Moduls `tesseract.js`, den dieses Modul braucht; für Tests ersetzbar. */
export interface TesseractModule {
	createWorker: (
		language: string,
		engineMode: number,
		options: {
			workerPath: string;
			corePath: string;
			langPath: string;
			gzip: boolean;
			cacheMethod: string;
			errorHandler: () => void;
		}
	) => Promise<OcrWorker>;
	OEM: { LSTM_ONLY: number };
	PSM: { SINGLE_LINE: PSM; SPARSE_TEXT: PSM };
}

export interface PlateRecognizerDependencies {
	/** Lädt tesseract.js; der Standard nutzt ein dynamic `import()`. */
	loadTesseract: () => Promise<TesseractModule>;
	/** Ursprung der App; die Dateien liegen unter `<Ursprung>/ocr/`. */
	origin: string;
	startupTimeoutMilliseconds: number;
}

// Kennzeichen bestehen aus Großbuchstaben, Ziffern und den Trennern Leerzeichen und Bindestrich.
// Die Einschränkung verhindert, dass die Erkennung Sonderzeichen oder Kleinbuchstaben rät.
const PLATE_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -';

// Scheitert der Worker beim Start (z. B. durch eine Sicherheitsrichtlinie), meldet die Bibliothek
// das nicht an den wartenden Aufruf. Der Timeout verhindert ein endloses „wird geladen“.
const DEFAULT_STARTUP_TIMEOUT_MILLISECONDS = 90_000;

/** Zeitüberschreitung samt Abbruchfunktion, damit der Timer nach dem Start nicht weiterläuft. */
const createStartupTimeout = (
	milliseconds: number
): { promise: Promise<never>; cancel: () => void } => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const promise = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error('Zeitüberschreitung beim Laden der Texterkennung.')),
			milliseconds
		);
	});
	return { promise, cancel: () => clearTimeout(timer) };
};

/**
 * Startet den Worker mit den selbst ausgelieferten Dateien aus `/ocr/` (kein CDN, die Bilder
 * verlassen das Gerät nie). Die Abhängigkeiten sind injizierbar, damit Tests ohne die rund 7 MB
 * großen Dateien auskommen.
 */
export const createPlateRecognizerWith = async ({
	loadTesseract,
	origin,
	startupTimeoutMilliseconds
}: PlateRecognizerDependencies): Promise<PlateRecognizer> => {
	const { createWorker, OEM, PSM } = await loadTesseract();
	// Absolute URLs: Der Worker startet aus einer blob:-URL, relative Pfade lösen dort nicht auf.
	const assetUrl = `${origin}${OCR_ASSET_BASE_PATH}`;
	const workerPromise = createWorker('eng', OEM.LSTM_ONLY, {
		workerPath: `${assetUrl}/worker.min.js`,
		// Verzeichnis: Die Bibliothek wählt darin per Feature-Erkennung den passenden Kern.
		corePath: assetUrl,
		langPath: assetUrl,
		gzip: true,
		// Keine zweite Kopie der Sprachdaten in der IndexedDB; der HTTP-Cache genügt.
		cacheMethod: 'none',
		// Ohne Handler wirft die Bibliothek Startfehler zusätzlich asynchron aus dem Message-Handler.
		errorHandler: () => {}
	});
	const startupTimeout = createStartupTimeout(startupTimeoutMilliseconds);
	const worker = await Promise.race([workerPromise, startupTimeout.promise])
		.catch((error: unknown) => {
			// Ein später doch noch gestarteter Worker darf nicht offen bleiben.
			void workerPromise.then((late) => late.terminate()).catch(() => {});
			throw error;
		})
		.finally(startupTimeout.cancel);
	try {
		await worker.setParameters({ tessedit_char_whitelist: PLATE_CHARACTERS });
	} catch (error) {
		await worker.terminate().catch(() => {});
		throw error;
	}

	return {
		readText: async (image, layout) => {
			await worker.setParameters({
				tessedit_pageseg_mode: layout === 'line' ? PSM.SINGLE_LINE : PSM.SPARSE_TEXT
			});
			// Ohne `blocks` fehlen die Zeichenrahmen, die für die Lücken nötig sind.
			const { data } = await worker.recognize(image, {}, { blocks: true });
			if (!data.blocks) return data.text;
			const lines = data.blocks.flatMap((block) =>
				block.paragraphs.flatMap((paragraph) =>
					paragraph.lines.map((line) =>
						line.words.flatMap((word) =>
							word.symbols.map((symbol, symbolIndex) => ({
								text: symbol.text,
								x0: symbol.bbox.x0,
								x1: symbol.bbox.x1,
								y0: symbol.bbox.y0,
								y1: symbol.bbox.y1,
								startsWord: symbolIndex === 0
							}))
						)
					)
				)
			);
			return joinSymbolsByGap(lines);
		},
		terminate: async () => {
			await worker.terminate();
		}
	};
};

/** Startet die Texterkennung mit tesseract.js, das erst hier per dynamic `import()` geladen wird. */
export const createPlateRecognizer: CreatePlateRecognizer = () =>
	createPlateRecognizerWith({
		loadTesseract: () => import('tesseract.js'),
		origin: location.origin,
		startupTimeoutMilliseconds: DEFAULT_STARTUP_TIMEOUT_MILLISECONDS
	});

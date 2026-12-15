/** Öffentlicher Pfad, unter dem die Dateien der Texterkennung ausgeliefert werden. */
export const OCR_ASSET_BASE_PATH = '/ocr';

/** Eine Datei aus `node_modules`, die als `static/ocr/<target>` ausgeliefert wird. */
export interface OcrAsset {
	/** Pfad relativ zu `node_modules/`. */
	source: string;
	target: string;
}

// Die drei Kerne decken alle Browser ab: Die Bibliothek wählt per Feature-Erkennung den
// schnellsten, den der Browser ausführen kann. Sprachdaten: die „best“-Ganzzahl-Variante, die die
// Bibliothek bei LSTM-only selbst als Standard lädt.
export const OCR_ASSETS: readonly OcrAsset[] = [
	{ source: 'tesseract.js/dist/worker.min.js', target: 'worker.min.js' },
	{
		source: 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
		target: 'tesseract-core-relaxedsimd-lstm.wasm.js'
	},
	{
		source: 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
		target: 'tesseract-core-simd-lstm.wasm.js'
	},
	{
		source: 'tesseract.js-core/tesseract-core-lstm.wasm.js',
		target: 'tesseract-core-lstm.wasm.js'
	},
	{
		source: '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
		target: 'eng.traineddata.gz'
	}
];

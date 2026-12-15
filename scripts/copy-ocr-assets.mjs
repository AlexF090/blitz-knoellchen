// Kopiert die Dateien der Texterkennung (tesseract.js) aus node_modules nach static/ocr/.
// Läuft vor `npm run build` und `npm run dev` (prebuild/predev), weil die Dateien mit rund 14 MB
// nicht ins Repository gehören. Siehe docs/architektur.md, ADR „Kennzeichen lokal per OCR“.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OCR_ASSETS } from '../src/lib/ocr/ocrAssets.ts';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const targetDirectory = resolve(projectRoot, 'static/ocr');
mkdirSync(targetDirectory, { recursive: true });

for (const { source, target } of OCR_ASSETS) {
	const sourcePath = resolve(projectRoot, 'node_modules', source);
	if (!existsSync(sourcePath)) {
		console.error(`OCR-Datei fehlt: ${sourcePath}. Zuerst \`npm ci\` ausführen.`);
		process.exit(1);
	}
	copyFileSync(sourcePath, resolve(targetDirectory, target));
}
console.log(`${OCR_ASSETS.length} OCR-Dateien nach static/ocr/ kopiert.`);

import { cropImage } from '#lib/image/cropImage.ts';
import { parsePlateFromOcr } from '#lib/ocr/parsePlateFromOcr.ts';
import type { PlateRecognizer, TextLayout } from '#lib/ocr/plateRecognizer.ts';
import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';

// Unterhalb dieses Anteils ist der Ausschnitt eng genug für eine einzelne Textzeile; darüber liegt
// viel Umgebung im Bild, dann findet die Erkennung verstreuten Text besser.
const TIGHT_REGION_COVERAGE = 0.25;

/**
 * Liest ein Kennzeichen aus dem sichtbaren Teil eines Fotos. Probiert zuerst die zur Größe des
 * Ausschnitts passende Textanordnung und bei Misserfolg die andere. Gibt `null` zurück, wenn
 * keine der beiden Lesarten ein Kennzeichen enthält.
 */
export const readPlateFromPhoto = async (
	recognizer: PlateRecognizer,
	photo: Blob,
	region: VisibleRegion
): Promise<string | null> => {
	// Immer über das Canvas: Graustufen mit gestrecktem Kontrast lesen auch das ganze Foto besser.
	const image = await cropImage(photo, region.rectangle, { enhanceForText: true });
	const layouts: TextLayout[] =
		region.coverage < TIGHT_REGION_COVERAGE ? ['line', 'scattered'] : ['scattered', 'line'];

	for (const layout of layouts) {
		const plate = parsePlateFromOcr(await recognizer.readText(image, layout));
		if (plate) return plate;
	}
	return null;
};

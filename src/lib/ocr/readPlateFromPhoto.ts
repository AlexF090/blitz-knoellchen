import { encodeGrayImageAsPng, readPixels } from '#lib/image/pixelBuffers.ts';
import type { PixelRectangle, RgbaImage } from '#lib/image/rasterImages.ts';
import { decideByMajority, type MajorityDecision } from '#lib/ocr/decideByMajority.ts';
import { findPlateRectangles } from '#lib/ocr/findPlateRectangles.ts';
import { isolatePlateCharacters, type IsolationOptions } from '#lib/ocr/isolatePlateCharacters.ts';
import { parsePlateFromOcr } from '#lib/ocr/parsePlateFromOcr.ts';
import type { PlateRecognizer } from '#lib/ocr/plateRecognizer.ts';
import type { VisibleRegion } from '#lib/ocr/visibleImageRegion.ts';

// Geprüfte Kennzeichenkandidaten je Ausschnitt; der zweite fängt helle Schilder oder Lackflächen
// ab, die vor dem Kennzeichen liegen. Kandidaten ohne Zeichenzeile kosten keine Texterkennung.
const PLATE_CANDIDATES = 2;
// Drei Aufbereitungen derselben Zeichen (Zielhöhe, Fenster und Empfindlichkeit der Binarisierung).
// Am Nachtfoto liest jede einzeln bei bestimmten Ausschnitten falsch; zwei übereinstimmende
// Lesungen waren in allen Messungen richtig.
const ISOLATION_VARIANTS: readonly IsolationOptions[] = [
	{ characterHeight: 44, binarizationRadius: 0.75, binarizationSensitivity: 0.15 },
	{ characterHeight: 36, binarizationRadius: 0.75, binarizationSensitivity: 0.2 },
	{ characterHeight: 52, binarizationRadius: 0.5, binarizationSensitivity: 0.2 }
];
const MINIMUM_VOTES = 2;
// Ist das Kennzeichen rechts angeschnitten, können Ziffern fehlen. Vollständig ist es sicher nur
// mit vier Ziffern (mehr gibt es nicht) oder mit dem Abschluss E (Elektro) bzw. H (Oldtimer).
const ENDS_COMPLETELY = /(\d{4}|[EH])$/;

/**
 * Liest die freigestellten Zeichen einer Kennzeichenfläche in mehreren Aufbereitungen und
 * entscheidet per Mehrheit. Hört auf, sobald die Abstimmung entschieden ist.
 */
const readPlateCandidate = async (
	recognizer: PlateRecognizer,
	pixels: RgbaImage,
	plate: PixelRectangle
): Promise<string | null> => {
	const votes: (string | null)[] = [];
	let decision: MajorityDecision = { settled: false, winner: null };
	for (const [index, options] of ISOLATION_VARIANTS.entries()) {
		const characters = isolatePlateCharacters(pixels, plate, options);
		const text = characters
			? await recognizer.readText(await encodeGrayImageAsPng(characters.image), 'line')
			: '';
		const reading = parsePlateFromOcr(text);
		const mayLackCharacters = characters?.cutOffAtRight && !ENDS_COMPLETELY.test(reading ?? '');
		votes.push(mayLackCharacters ? null : reading);
		decision = decideByMajority(votes, ISOLATION_VARIANTS.length - index - 1, MINIMUM_VOTES);
		if (decision.settled) break;
	}
	return decision.winner;
};

/**
 * Liest ein Kennzeichen aus dem sichtbaren Teil eines Fotos (`null`: das ganze Foto): Sucht helle Flächen mit dem
 * Seitenverhältnis eines Kennzeichens, stellt deren Zeichen frei und liest sie. Gibt `null`
 * zurück, wenn keine Fläche übereinstimmend gelesen wird; ein unsicheres Kennzeichen ist
 * schlimmer als keines.
 */
export const readPlateFromPhoto = async (
	recognizer: PlateRecognizer,
	photo: Blob,
	region: VisibleRegion | null
): Promise<string | null> => {
	const pixels = await readPixels(photo, region?.rectangle ?? null);
	for (const plate of findPlateRectangles(pixels, PLATE_CANDIDATES)) {
		const reading = await readPlateCandidate(recognizer, pixels, plate);
		if (reading) return reading;
	}
	return null;
};

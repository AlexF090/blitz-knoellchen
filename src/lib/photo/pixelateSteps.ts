import type { PhotoEntry } from '#lib/validation/formSchema.ts';

/** Ein Ersetzen eines Fotos (Verpixeln oder Original wiederherstellen), das sich zurücknehmen lässt. */
export interface PixelateStep {
	before: PhotoEntry;
	after: PhotoEntry;
}

/** Hängt einen Schritt an das Ende der Liste an. */
export const appendPixelateStep = (steps: PixelateStep[], step: PixelateStep): PixelateStep[] => [
	...steps,
	step
];

/**
 * Der jüngste Schritt, dessen Ergebnis das angegebene Foto ist. Schritte anderer Fotos bleiben
 * außen vor, damit „Rückgängig“ nur das gerade gezeigte Foto betrifft.
 */
export const findUndoStep = (
	steps: PixelateStep[],
	photoId: string | undefined
): PixelateStep | undefined => {
	if (photoId === undefined) return undefined;
	return steps.findLast((step) => step.after.id === photoId);
};

/** Die Liste ohne den angegebenen Schritt. */
export const removePixelateStep = (steps: PixelateStep[], step: PixelateStep): PixelateStep[] =>
	steps.filter((candidate) => candidate !== step);

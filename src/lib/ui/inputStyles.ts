import type { FieldStatus } from '#lib/validation/fieldStatus.ts';

/** Klassen für die Beschriftung eines Formularfelds. */
export const labelBase = 'block text-lg font-medium text-ink';
/** Klassen für das Pflichtfeld-Sternchen in der Beschriftung. */
export const requiredMark = 'text-error-fg';

/**
 * Gemeinsame Form von Eingabefeld und Auswahlliste. Die Rahmenfarbe liefert `inputStatus`; die
 * Rahmenfarbe darf hier nicht stehen, weil zwei Farbklassen derselben Eigenschaft sich nicht
 * zuverlässig überschreiben.
 */
const inputShape =
	'mt-1 w-full rounded-control border p-2 text-lg transition-[border-color,box-shadow] duration-150 ease-out motion-reduce:transition-none';
/**
 * Klassen für ein einzeiliges Eingabefeld. Rechts bleibt immer Platz für den Haken eines
 * gültigen Feldes, damit sich der Text beim Umschalten nicht bewegt.
 */
export const inputBase = `${inputShape} pr-10`;
/**
 * Klassen für ein schmales Feld ohne Haken (Länderkennzeichen): Rechts bleibt nur wenig Platz,
 * damit drei Buchstaben und der datalist-Indikator des Browsers in die Spalte passen.
 */
export const inputCompact = `${inputShape} px-1.5`;
/**
 * Klassen für eine Auswahlliste mit eigenem Pfeil (`appearance-none`): Rechts liegen Haken und
 * Pfeil nebeneinander.
 */
export const selectBase = `${inputShape} appearance-none bg-surface pr-17 text-ink`;
/**
 * Rahmen je Feldzustand. Gültig und fehlerhaft wirken 2 px stark (1 px Rahmen plus 1 px Innenring),
 * ohne dass sich das Layout verschiebt; die stärkere Linie unterscheidet den Zustand auch ohne Farbe.
 */
export const inputStatus: Record<FieldStatus, string> = {
	neutral: 'border-border',
	valid: 'border-success-indicator ring-1 ring-inset ring-success-indicator',
	error: 'border-error-fg ring-1 ring-inset ring-error-fg'
};
/** Klassen für die Fehlermeldung unter einem Eingabefeld. */
export const fieldErrorBase = 'mt-1 text-lg text-error-fg';

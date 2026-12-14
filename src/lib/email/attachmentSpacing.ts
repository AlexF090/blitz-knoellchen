/**
 * Hängt zwei leere Absätze an den E-Mail-Text an, damit inline angezeigte Foto-Anhänge nicht
 * direkt unter dem Namen der meldenden Person stehen.
 */
// Apple Mail und iOS Mail zeigen Bild-Anhänge einer Text-Mail inline direkt hinter dem letzten
// Zeichen des Texts an; ohne Abstand klebt das erste Foto an der Grußformel.
export const ATTACHMENT_SPACING = '\n\n\n';

export const withAttachmentSpacing = (body: string): string =>
	`${body.trimEnd()}${ATTACHMENT_SPACING}`;

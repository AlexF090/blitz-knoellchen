/** Sichtbarer Validierungszustand eines Eingabefelds. */
export type FieldStatus = 'neutral' | 'valid' | 'error';

/** Eingaben für die Bestimmung des sichtbaren Feldzustands. */
export interface FieldStatusInput {
	/** Die aktuell angezeigte Fehlermeldung; ihr Vorhandensein macht das Feld rot. */
	shownError: string | undefined;
	/** Das Schema meldet für den aktuellen Wert keinen Fehler. */
	passesRules: boolean;
	hasValue: boolean;
	/** Der Nutzer hat das Feld abgeschlossen oder der Wert stammt von außen. */
	visited: boolean;
}

/** Fehler schlägt gültig schlägt neutral; ein leeres Feld ist nie gültig. */
export const resolveFieldStatus = (input: FieldStatusInput): FieldStatus => {
	if (input.shownError) return 'error';
	if (input.visited && input.hasValue && input.passesRules) return 'valid';
	return 'neutral';
};

/** Eingaben für die Bestimmung der angezeigten Fehlermeldung. */
export interface ShownErrorInput {
	/** Fehler aus dem letzten Absenden; bleibt bestehen, bis der Aufrufer ihn ersetzt. */
	submittedError: string | undefined;
	/** Ergebnis der Live-Validierung für den aktuellen Wert. */
	liveError: string | undefined;
	/** Ein Fehler wurde beim Verlassen des Feldes aufgedeckt und gilt, bis der Wert wieder stimmt. */
	revealedOnBlur: boolean;
}

/**
 * Zeigt einen Fehler nur, solange der aktuelle Wert die Regel verletzt — dann mit dem aktuellen
 * Text der Live-Validierung. Ohne Absende-Fehler oder aufgedeckten Blur-Fehler bleibt das Feld
 * beim Tippen neutral.
 */
export const resolveShownError = (input: ShownErrorInput): string | undefined => {
	if (!input.liveError) return undefined;
	return input.submittedError || input.revealedOnBlur ? input.liveError : undefined;
};

/** Was ein von `FormField` umhülltes, selbst gerendertes Control für Status und Abschluss braucht. */
export interface FieldControlContext {
	status: FieldStatus;
	/** Die angezeigte Fehlermeldung; Grundlage für `aria-invalid` und `aria-describedby`. */
	shownError: string | undefined;
	/** Meldet, dass das Control den Fokus erhalten hat. */
	onfocus: () => void;
	/** Meldet, dass das Control den Fokus verloren hat; deckt einen Fehler auf und schließt ab. */
	onblur: () => void;
	/** Meldet eine abgeschlossene, diskrete Auswahl (Select, Chip, Listenoption). */
	commit: () => void;
}

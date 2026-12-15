/** Ereignisse, die den Abschluss-Zustand eines Felds ändern können. */
export type FieldVisitEvent = 'blur' | 'commit' | 'externalChange' | 'input';

/**
 * Liefert, ob das Feld nach dem Ereignis als abgeschlossen gilt. Ein leeres Feld wird weder durch
 * Verlassen noch durch eine Befüllung von außen abgeschlossen; Tippen allein schließt nie ab.
 */
export const nextVisited = (
	visited: boolean,
	event: FieldVisitEvent,
	hasValue: boolean
): boolean => {
	if (event === 'input') return visited;
	return visited || hasValue;
};

/** Ereignisse, die einen Blur-Fehler aufdecken oder zurücknehmen können. */
export type ErrorRevealEvent = 'blur' | 'commit' | 'input';

/**
 * Liefert, ob ein Live-Fehler sichtbar sein darf. Aufgedeckt wird er beim Verlassen des Feldes
 * (auch eines leeren Pflichtfeldes) oder bei diskreter Auswahl; Fokussieren und Tippen decken
 * nichts auf, und sobald der Wert die Regel erfüllt, ist der Fehler zurückgenommen.
 */
export const nextErrorRevealed = (
	revealed: boolean,
	event: ErrorRevealEvent,
	hasLiveError: boolean
): boolean => {
	if (!hasLiveError) return false;
	if (event === 'input') return revealed;
	return true;
};

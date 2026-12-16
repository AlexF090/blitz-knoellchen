import { getContext, setContext } from 'svelte';

/**
 * Ob für den umgebenden Bereich schon ein Absende-Versuch stattgefunden hat. Danach zeigen alle
 * Felder des Bereichs ihre Fehler live, auch Felder, die beim Versuch noch gültig waren.
 */
export interface SubmitAttempt {
	readonly attempted: boolean;
}

const SUBMIT_ATTEMPT_KEY = Symbol('submitAttempt');

/** Stellt den Versuchsstand allen Feldern unterhalb der aufrufenden Komponente bereit. */
export const provideSubmitAttempt = (submitAttempt: SubmitAttempt) => {
	setContext(SUBMIT_ATTEMPT_KEY, submitAttempt);
};

/** Der Versuchsstand als Mount-Option `context` für Komponententests, ohne `ReportForm` als Bereich. */
export const submitAttemptContext = (attempted: boolean) =>
	new Map([[SUBMIT_ATTEMPT_KEY, { attempted } satisfies SubmitAttempt]]);

/** Der Versuchsstand des nächsten umgebenden Bereichs; außerhalb eines Bereichs `undefined`. */
export const readSubmitAttempt = (): SubmitAttempt | undefined => getContext(SUBMIT_ATTEMPT_KEY);

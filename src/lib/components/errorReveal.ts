import { getContext, setContext } from 'svelte';

/**
 * Aufforderung des Formulars an seine zugeklappten Abschnitte, sich bei einem Fehler zu öffnen.
 * Jeder Sprung zu einem ausgehängten Feld erhöht `requestCount`.
 */
export interface ErrorReveal {
	readonly requestCount: number;
}

const ERROR_REVEAL_KEY = Symbol('errorReveal');

/** Stellt die Aufforderung allen Abschnitten unterhalb der aufrufenden Komponente bereit. */
export const provideErrorReveal = (errorReveal: ErrorReveal) => {
	setContext(ERROR_REVEAL_KEY, errorReveal);
};

/** Die Aufforderung des umgebenden Formulars; außerhalb eines Formulars `undefined`. */
export const readErrorReveal = (): ErrorReveal | undefined => getContext(ERROR_REVEAL_KEY);

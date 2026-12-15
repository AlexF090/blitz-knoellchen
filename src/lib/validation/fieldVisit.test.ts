import { describe, expect, it } from 'vitest';
import { nextErrorRevealed, nextVisited } from './fieldVisit';

describe('nextVisited', () => {
	it('lässt Tippen vor dem ersten Verlassen unbesucht', () => {
		expect(nextVisited(false, 'input', true)).toBe(false);
	});

	it('schließt beim Verlassen eines gefüllten Feldes ab', () => {
		expect(nextVisited(false, 'blur', true)).toBe(true);
	});

	it('schließt beim Verlassen eines leeren Feldes nicht ab', () => {
		expect(nextVisited(false, 'blur', false)).toBe(false);
	});

	it('schließt bei diskreter Auswahl sofort ab', () => {
		expect(nextVisited(false, 'commit', true)).toBe(true);
	});

	it('schließt bei einer Befüllung von außen mit Wert ab', () => {
		expect(nextVisited(false, 'externalChange', true)).toBe(true);
	});

	it('ändert bei einer Befüllung von außen ohne Wert nichts', () => {
		expect(nextVisited(false, 'externalChange', false)).toBe(false);
	});

	it('behält den Abschluss, auch wenn der Wert später leer wird', () => {
		expect(nextVisited(true, 'input', false)).toBe(true);
	});
});

describe('nextErrorRevealed', () => {
	it('deckt einen Fehler beim Verlassen eines gefüllten Feldes auf', () => {
		expect(nextErrorRevealed(false, 'blur', true, true)).toBe(true);
	});

	it('deckt beim Verlassen eines leeren Feldes nichts auf', () => {
		expect(nextErrorRevealed(false, 'blur', true, false)).toBe(false);
	});

	it('deckt beim Tippen nichts auf', () => {
		expect(nextErrorRevealed(false, 'input', true, true)).toBe(false);
	});

	it('hält einen aufgedeckten Fehler beim Tippen, solange er besteht', () => {
		expect(nextErrorRevealed(true, 'input', true, true)).toBe(true);
	});

	it('nimmt den Fehler zurück, sobald der Wert die Regel erfüllt', () => {
		expect(nextErrorRevealed(true, 'input', false, true)).toBe(false);
	});

	it('deckt bei diskreter Auswahl sofort auf', () => {
		expect(nextErrorRevealed(false, 'commit', true, true)).toBe(true);
	});
});

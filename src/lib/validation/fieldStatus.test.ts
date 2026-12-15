import { describe, expect, it } from 'vitest';
import { resolveFieldStatus, resolveShownError } from './fieldStatus';

describe('resolveFieldStatus', () => {
	const valid = { shownError: undefined, passesRules: true, hasValue: true, visited: true };

	it('meldet einen gültigen, abgeschlossenen Wert als valid', () => {
		expect(resolveFieldStatus(valid)).toBe('valid');
	});

	it('lässt einen Fehler vor gültig gewinnen', () => {
		expect(resolveFieldStatus({ ...valid, shownError: 'Fehler' })).toBe('error');
	});

	it('meldet ein leeres Feld nie als gültig, auch wenn die Regeln erfüllt sind', () => {
		expect(resolveFieldStatus({ ...valid, hasValue: false })).toBe('neutral');
	});

	it('bleibt neutral, solange das Feld nicht abgeschlossen ist', () => {
		expect(resolveFieldStatus({ ...valid, visited: false })).toBe('neutral');
	});

	it('bleibt neutral, wenn der Wert die Regeln verletzt, aber kein Fehler angezeigt wird', () => {
		expect(resolveFieldStatus({ ...valid, passesRules: false })).toBe('neutral');
	});
});

describe('resolveShownError', () => {
	it('zeigt ohne Live-Fehler nichts, auch nicht den alten Absende-Fehler', () => {
		expect(
			resolveShownError({ submittedError: 'alt', liveError: undefined, revealedOnBlur: true })
		).toBeUndefined();
	});

	it('zeigt den aktuellen Live-Text, solange ein Absende-Fehler besteht', () => {
		expect(
			resolveShownError({
				submittedError: 'erforderlich',
				liveError: '5 Ziffern',
				revealedOnBlur: false
			})
		).toBe('5 Ziffern');
	});

	it('zeigt einen beim Verlassen aufgedeckten Fehler', () => {
		expect(
			resolveShownError({ submittedError: undefined, liveError: 'ungültig', revealedOnBlur: true })
		).toBe('ungültig');
	});

	it('bleibt beim Tippen still, solange nichts aufgedeckt wurde', () => {
		expect(
			resolveShownError({ submittedError: undefined, liveError: 'ungültig', revealedOnBlur: false })
		).toBeUndefined();
	});
});

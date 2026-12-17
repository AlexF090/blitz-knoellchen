import { describe, expect, it } from 'vitest';
import { findOwnValue } from './findOwnValue.ts';

describe('findOwnValue', () => {
	const table = { koeln: 1, leer: 0 };

	it('liefert den Wert eines eigenen Schlüssels, auch wenn er falsy ist', () => {
		expect(findOwnValue(table, 'koeln')).toBe(1);
		expect(findOwnValue(table, 'leer')).toBe(0);
	});

	it('liefert null für unbekannte Schlüssel', () => {
		expect(findOwnValue(table, 'bonn')).toBeNull();
	});

	it('liefert null für geerbte Schlüssel', () => {
		expect(findOwnValue(table, 'toString')).toBeNull();
		expect(findOwnValue(table, '__proto__')).toBeNull();
	});
});

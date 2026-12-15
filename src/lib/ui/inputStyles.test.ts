import { describe, expect, it } from 'vitest';
import {
	fieldErrorBase,
	inputBase,
	inputStatus,
	labelBase,
	requiredMark,
	selectBase
} from './inputStyles';

describe('inputStyles', () => {
	it('labelBase enthält die Basis-Label-Textfarbe', () => {
		expect(labelBase).toContain('text-ink');
	});

	it('requiredMark nutzt die Fehlerfarbe', () => {
		expect(requiredMark).toBe('text-error-fg');
	});

	it('inputBase definiert Rahmen und volle Breite', () => {
		expect(inputBase).toContain('border');
		expect(inputBase).toContain('w-full');
	});

	it('inputBase und selectBase reservieren rechts Platz für den Haken', () => {
		expect(inputBase).toContain('pr-10');
		expect(selectBase).toContain('pr-17');
		expect(selectBase).toContain('appearance-none');
	});

	it('inputStatus färbt Rahmen und Innenring je Zustand', () => {
		expect(inputStatus.neutral).toBe('border-border');
		expect(inputStatus.valid).toContain('border-success-indicator');
		expect(inputStatus.valid).toContain('ring-success-indicator');
		expect(inputStatus.error).toContain('border-error-fg');
		expect(inputStatus.error).toContain('ring-error-fg');
	});

	it('fieldErrorBase nutzt die Fehlerfarbe', () => {
		expect(fieldErrorBase).toContain('text-error-fg');
	});
});

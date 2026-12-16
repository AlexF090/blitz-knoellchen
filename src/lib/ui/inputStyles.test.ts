import { describe, expect, it } from 'vitest';
import {
	fieldErrorBase,
	inputBase,
	inputCompact,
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

	it('inputBase definiert Rahmen, volle Breite und mindestens 48 px Höhe', () => {
		expect(inputBase).toContain('border-[1.5px]');
		expect(inputBase).toContain('w-full');
		expect(inputBase).toContain('min-h-12');
	});

	it('inputCompact setzt nur ein schmales horizontales Padding', () => {
		expect(inputCompact).toContain('px-1.5');
		expect(inputCompact).not.toMatch(/\b(pl|pr|px)-(3|10)\b/);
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

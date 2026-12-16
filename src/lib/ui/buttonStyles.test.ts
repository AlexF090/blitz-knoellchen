import { describe, expect, it } from 'vitest';
import {
	buttonDestructive,
	buttonDestructiveSecondary,
	buttonPrimary,
	buttonSecondary,
	buttonTextDestructive
} from './buttonStyles';

describe('buttonStyles', () => {
	it('alle Buttons sind Kapseln mit mindestens 50 px Höhe', () => {
		for (const classes of [
			buttonPrimary,
			buttonSecondary,
			buttonDestructive,
			buttonDestructiveSecondary,
			buttonTextDestructive
		]) {
			expect(classes).toContain('rounded-pill');
			expect(classes).toContain('min-h-12.5');
		}
	});

	it('buttonPrimary nutzt das primäre Button-Farbtoken', () => {
		expect(buttonPrimary).toContain('bg-primary-button');
		expect(buttonPrimary).toContain('text-on-primary');
	});

	it('buttonPrimary wirkt mit aria-disabled als Kontur ohne Füllung und ohne Hover', () => {
		expect(buttonPrimary).toContain('aria-disabled:bg-transparent');
		expect(buttonPrimary).toContain('aria-disabled:border-border');
		expect(buttonPrimary).toContain('not-aria-disabled:hover:bg-primary-button-hover');
	});

	it('buttonSecondary nutzt einen Outline-Stil', () => {
		expect(buttonSecondary).toContain('border-primary-500');
	});

	it('buttonDestructive nutzt das destruktive Button-Farbtoken', () => {
		expect(buttonDestructive).toContain('bg-destructive-button');
	});

	it('buttonDestructiveSecondary nutzt einen Outline-Stil ohne Füllfarbe', () => {
		expect(buttonDestructiveSecondary).toContain('border-error-fg');
		expect(buttonDestructiveSecondary).not.toMatch(/(^| )bg-/);
	});

	it('buttonTextDestructive ist ein Text-Button ohne Kontur und Füllung', () => {
		expect(buttonTextDestructive).toContain('text-error-fg');
		expect(buttonTextDestructive).not.toContain('border');
		expect(buttonTextDestructive).not.toMatch(/(^| )bg-/);
	});
});

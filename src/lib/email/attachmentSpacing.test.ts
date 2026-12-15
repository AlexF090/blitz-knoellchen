import { describe, expect, it } from 'vitest';
import { ATTACHMENT_SPACING, withAttachmentSpacing } from './attachmentSpacing.ts';

describe('withAttachmentSpacing', () => {
	it('hängt zwei leere Absätze an den Text an', () => {
		expect(withAttachmentSpacing('Mit freundlichen Grüßen\nMax Mustermann')).toBe(
			'Mit freundlichen Grüßen\nMax Mustermann\n\n\n'
		);
	});

	it('verdoppelt vorhandene Leerzeilen am Ende nicht', () => {
		expect(withAttachmentSpacing('Max Mustermann\n\n')).toBe(`Max Mustermann${ATTACHMENT_SPACING}`);
	});
});

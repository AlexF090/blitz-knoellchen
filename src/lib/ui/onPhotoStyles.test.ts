import { describe, expect, it } from 'vitest';
import { onPhotoBadge, onPhotoControl, onPhotoSurface } from './onPhotoStyles';

describe('onPhotoStyles', () => {
	it('onPhotoSurface dunkelt den Grund ab und trägt keine Textfarbe', () => {
		expect(onPhotoSurface).toContain('bg-photo-scrim');
		expect(onPhotoSurface).toContain('backdrop-blur-sm');
		expect(onPhotoSurface).not.toContain('text-on-photo');
	});

	it('onPhotoBadge ergänzt die weiße Textfarbe, aber keinen Fokusring', () => {
		expect(onPhotoBadge).toContain(onPhotoSurface);
		expect(onPhotoBadge).toContain('text-on-photo');
		expect(onPhotoBadge).not.toContain('focus-visible');
	});

	it('onPhotoControl ergänzt den Fokusring', () => {
		expect(onPhotoControl).toContain(onPhotoBadge);
		expect(onPhotoControl).toContain('focus-visible:outline-on-photo');
	});
});

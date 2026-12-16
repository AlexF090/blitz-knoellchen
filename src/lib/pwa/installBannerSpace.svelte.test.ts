import { afterEach, describe, expect, it } from 'vitest';
import { reserveInstallBannerSpace } from './installBannerSpace.ts';

const rootStyle = document.documentElement.style;

const mountBanner = (height: string) => {
	const banner = document.createElement('div');
	banner.style.height = height;
	document.body.append(banner);
	return banner;
};

describe('reserveInstallBannerSpace', () => {
	afterEach(() => {
		document.body.replaceChildren();
		rootStyle.removeProperty('--install-banner-height');
		rootStyle.removeProperty('--install-banner-safe-area');
	});

	it('meldet die Höhe des Hinweises und übernimmt den Safe-Area-Abstand', () => {
		const cleanup = reserveInstallBannerSpace(mountBanner('64px'));

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('64px');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('0px');
		if (cleanup) cleanup();
	});

	it('folgt einer Höhenänderung des Hinweises', async () => {
		const banner = mountBanner('64px');
		const cleanup = reserveInstallBannerSpace(banner);

		banner.style.height = '96px';

		await expect.poll(() => rootStyle.getPropertyValue('--install-banner-height')).toBe('96px');
		if (cleanup) cleanup();
	});

	it('gibt den Platz beim Entfernen des Hinweises wieder frei', () => {
		const cleanup = reserveInstallBannerSpace(mountBanner('64px'));
		if (cleanup) cleanup();

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('');
	});
});

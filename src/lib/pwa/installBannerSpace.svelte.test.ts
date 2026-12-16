import { afterEach, describe, expect, it } from 'vitest';
import { reserveInstallBannerSpace } from './installBannerSpace.ts';

const rootStyle = document.documentElement.style;
const cleanups: (() => void)[] = [];

const mountBanner = (height: string) => {
	const banner = document.createElement('div');
	banner.style.height = height;
	document.body.append(banner);
	return banner;
};

const reserve = (banner: HTMLElement) => {
	const cleanup = reserveInstallBannerSpace(banner) ?? (() => {});
	cleanups.push(cleanup);
	return () => {
		cleanups.splice(cleanups.indexOf(cleanup), 1);
		cleanup();
	};
};

describe('reserveInstallBannerSpace', () => {
	afterEach(() => {
		for (const cleanup of cleanups.splice(0)) cleanup();
		document.body.replaceChildren();
	});

	it('meldet die Höhe des Hinweises und übernimmt den Safe-Area-Abstand', () => {
		reserve(mountBanner('64px'));

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('64px');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('0px');
	});

	it('folgt einer Höhenänderung des Hinweises', async () => {
		const banner = mountBanner('64px');
		reserve(banner);

		banner.style.height = '96px';

		await expect.poll(() => rootStyle.getPropertyValue('--install-banner-height')).toBe('96px');
	});

	it('gibt den Platz beim Entfernen des Hinweises wieder frei', () => {
		const release = reserve(mountBanner('64px'));
		release();

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('');
	});

	it('gibt den Platz schon mit Beginn der Ausblend-Animation frei', () => {
		const banner = mountBanner('64px');
		reserve(banner);

		banner.dispatchEvent(new CustomEvent('outrostart'));

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('');
	});

	it('reserviert den Platz wieder, wenn das Ausblenden umgekehrt wird', () => {
		const banner = mountBanner('64px');
		reserve(banner);

		banner.dispatchEvent(new CustomEvent('outrostart'));
		banner.dispatchEvent(new CustomEvent('introstart'));

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('64px');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('0px');
	});

	it('behält beim Wechsel zweier Hinweise die Höhe des neueren', () => {
		const releaseOld = reserve(mountBanner('64px'));
		reserve(mountBanner('96px'));

		releaseOld();

		expect(rootStyle.getPropertyValue('--install-banner-height')).toBe('96px');
		expect(rootStyle.getPropertyValue('--install-banner-safe-area')).toBe('0px');
	});
});

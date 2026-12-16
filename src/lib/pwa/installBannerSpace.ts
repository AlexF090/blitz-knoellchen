import type { Attachment } from 'svelte/attachments';

/** Der Hinweis, dessen Höhe gerade gemeldet ist; beim Wechsel zwischen zwei Hinweisen gilt der neuere. */
let currentBanner: HTMLElement | null = null;

const rootStyle = () => document.documentElement.style;

const release = (banner: HTMLElement) => {
	if (currentBanner !== banner) return;
	currentBanner = null;
	rootStyle().removeProperty('--install-banner-height');
	rootStyle().removeProperty('--install-banner-safe-area');
};

/**
 * Meldet die Höhe eines fixierten Installationshinweises als `--install-banner-height` an das
 * Dokument, damit fixierte Bedienelemente (Aktionsleiste, Zusammenfassung) darüber stehen statt
 * darunter. Solange der Hinweis steht, übernimmt er den Safe-Area-Abstand am unteren Rand
 * (`--install-banner-safe-area: 0px`). Mit Beginn des Ausblendens fallen beide Werte weg.
 */
export const reserveInstallBannerSpace: Attachment<HTMLElement> = (banner) => {
	currentBanner = banner;
	const update = () => {
		if (currentBanner !== banner) return;
		rootStyle().setProperty(
			'--install-banner-height',
			`${banner.getBoundingClientRect().height}px`
		);
	};
	update();
	rootStyle().setProperty('--install-banner-safe-area', '0px');
	const observer = new ResizeObserver(update);
	observer.observe(banner);
	// Svelte entfernt das Element erst nach der Ausblend-Animation; die Leiste rückt schon mit
	// deren Beginn nach unten und gleitet so mit dem Hinweis.
	const releaseOnOutro = () => release(banner);
	banner.addEventListener('outrostart', releaseOnOutro);
	return () => {
		observer.disconnect();
		banner.removeEventListener('outrostart', releaseOnOutro);
		release(banner);
	};
};

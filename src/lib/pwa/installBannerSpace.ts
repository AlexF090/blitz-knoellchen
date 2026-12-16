import type { Attachment } from 'svelte/attachments';

/**
 * Dauer, mit der der Hinweis ein- und ausgleitet; die Aktionsleiste darüber gleitet gleich lang mit.
 */
export const INSTALL_BANNER_TRANSITION_MS = 250;

/** Der Hinweis, dessen Höhe gerade gemeldet ist; beim Wechsel zwischen zwei Hinweisen gilt der neuere. */
let currentBanner: HTMLElement | null = null;

const rootStyle = () => document.documentElement.style;

/** Reserviert den Platz für den Hinweis bzw. aktualisiert dessen Höhe. */
const reserve = (banner: HTMLElement) => {
	currentBanner = banner;
	rootStyle().setProperty('--install-banner-height', `${banner.getBoundingClientRect().height}px`);
	rootStyle().setProperty('--install-banner-safe-area', '0px');
};

/** Gibt den Platz frei, sofern er noch zu diesem Hinweis gehört. */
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
	reserve(banner);
	const observer = new ResizeObserver(() => {
		if (currentBanner === banner) reserve(banner);
	});
	observer.observe(banner);
	// Svelte entfernt das Element erst nach der Ausblend-Animation; die Leiste rückt schon mit
	// deren Beginn nach unten und gleitet so mit dem Hinweis. Kehrt Svelte das Ausblenden um,
	// beginnt eine Einblend-Animation am selben Element, ohne das Attachment neu auszuführen.
	const releaseOnOutro = () => release(banner);
	const reserveOnIntro = () => reserve(banner);
	banner.addEventListener('outrostart', releaseOnOutro);
	banner.addEventListener('introstart', reserveOnIntro);
	return () => {
		observer.disconnect();
		banner.removeEventListener('outrostart', releaseOnOutro);
		banner.removeEventListener('introstart', reserveOnIntro);
		release(banner);
	};
};

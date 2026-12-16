import type { Attachment } from 'svelte/attachments';

/**
 * Meldet die Höhe eines fixierten Installationshinweises als `--install-banner-height` an das
 * Dokument, damit fixierte Bedienelemente (Aktionsleiste, Zusammenfassung) darüber stehen statt
 * darunter. Solange der Hinweis steht, übernimmt er den Safe-Area-Abstand am unteren Rand
 * (`--install-banner-safe-area: 0px`). Beim Entfernen des Hinweises fallen beide Werte weg.
 */
export const reserveInstallBannerSpace: Attachment<HTMLElement> = (banner) => {
	const rootStyle = document.documentElement.style;
	const update = () =>
		rootStyle.setProperty('--install-banner-height', `${banner.getBoundingClientRect().height}px`);
	update();
	rootStyle.setProperty('--install-banner-safe-area', '0px');
	const observer = new ResizeObserver(update);
	observer.observe(banner);
	return () => {
		observer.disconnect();
		rootStyle.removeProperty('--install-banner-height');
		rootStyle.removeProperty('--install-banner-safe-area');
	};
};

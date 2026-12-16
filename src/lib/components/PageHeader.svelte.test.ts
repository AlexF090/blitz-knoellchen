import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { appMode } from '#lib/appMode.svelte.ts';
import '../../routes/layout.css';
import PageHeader from './PageHeader.svelte';

afterEach(() => {
	appMode.reset();
	sessionStorage.clear();
});

describe('PageHeader', () => {
	it('rendert einen Home-Link zur Startseite', async () => {
		await render(PageHeader, { linkHref: '/historie', linkLabel: 'Historie', linkIcon: 'history' });

		const homeLink = page.getByRole('link', { name: 'Zur Startseite' });
		await expect.element(homeLink).toBeInTheDocument();
		await expect.element(homeLink).toHaveAttribute('href', '/');
	});

	it('richtet die Kopfleiste an der Formular- oder an der Lesespalte aus', async () => {
		// Ab lg ist die Formularspalte breiter als die Lesespalte; bei 1400 px unterscheiden sich beide.
		await page.viewport(1400, 900);
		const measureWidth = (element: Element | null | undefined) =>
			element?.getBoundingClientRect().width;
		const measureColumnWidth = (containerClass: string) => {
			const probe = document.createElement('div');
			probe.className = containerClass;
			document.body.append(probe);
			const width = measureWidth(probe);
			probe.remove();
			return width;
		};
		const pageColumnWidth = measureColumnWidth('page-container');
		const readingColumnWidth = measureColumnWidth('reading-container');
		expect(pageColumnWidth).toBeGreaterThan(readingColumnWidth ?? Infinity);

		const formHeader = await render(PageHeader, {
			linkHref: '/historie',
			linkLabel: 'Historie',
			linkIcon: 'history'
		});
		const formWidth = measureWidth(document.querySelector('header > div'));
		await formHeader.unmount();

		await render(PageHeader, {
			linkHref: '/',
			linkLabel: 'Startseite',
			linkIcon: 'history',
			contentWidth: 'reading'
		});
		const readingWidth = measureWidth(document.querySelector('header > div'));

		expect(readingWidth).toBe(readingColumnWidth);
		expect(formWidth).toBe(pageColumnWidth);
	});

	it('sperrt das Modus-Badge, bis der Modus geladen ist', async () => {
		await render(PageHeader, { linkHref: '/historie', linkLabel: 'Historie', linkIcon: 'history' });

		const badge = page.getByRole('button', { name: /^Modus wechseln/ });
		await expect.element(badge).toBeDisabled();

		appMode.restore();

		await expect.element(badge).toBeEnabled();
	});

	it('zeigt das Modus-Badge im Demo-Modus und ruft appMode.requestChange() beim Klick auf', async () => {
		appMode.set('demo');
		appMode.restore();
		await render(PageHeader, { linkHref: '/historie', linkLabel: 'Historie', linkIcon: 'history' });

		const badge = page.getByRole('button', { name: 'Modus wechseln (aktuell Demo)' });
		await expect.element(badge).toBeInTheDocument();
		await expect.element(badge).toHaveTextContent('Demo');

		await userEvent.click(badge);

		expect(appMode.isChangeRequested).toBe(true);
		expect(appMode.current).toBe('demo');
	});

	it('zeigt das Modus-Badge im Live-Modus mit entsprechendem Label', async () => {
		appMode.set('live');
		await render(PageHeader, { linkHref: '/historie', linkLabel: 'Historie', linkIcon: 'history' });

		const badge = page.getByRole('button', { name: 'Modus wechseln (aktuell Live)' });
		await expect.element(badge).toBeInTheDocument();
		await expect.element(badge).toHaveTextContent('Live');
	});

	it('rendert das History-Icon-Link mit korrektem Label, wenn linkIcon="history"', async () => {
		await render(PageHeader, { linkHref: '/historie', linkLabel: 'Historie', linkIcon: 'history' });

		const link = page.getByRole('link', { name: 'Historie' });
		await expect.element(link).toBeInTheDocument();
		await expect.element(link).toHaveAttribute('href', '/historie');
	});

	it('rendert das Zurück-Icon-Link, wenn linkIcon="back"', async () => {
		await render(PageHeader, { linkHref: '/', linkLabel: 'Zurück', linkIcon: 'back' });

		const link = page.getByRole('link', { name: 'Zurück' });
		await expect.element(link).toBeInTheDocument();
	});
});

import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { flushSync } from 'svelte';
import FreeTextDisclosure from './FreeTextDisclosure.svelte';

const LABEL = 'Weitere Angaben (optional)';

const baseProps = { id: 'notes-1', label: LABEL, maxlength: 2000 };

describe('FreeTextDisclosure', () => {
	afterEach(async () => {
		await page.viewport(414, 896);
	});

	describe('auf Mobile', () => {
		it('ist leer eingeklappt und öffnet per Klick auf die Überschrift', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, value: '' });

			await expect.element(page.getByLabelText(LABEL)).not.toBeVisible();
			await userEvent.click(page.getByText(LABEL));
			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
		});

		it('animiert den Inhalt weich, sofern Bewegung erlaubt ist', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, value: '' });

			const details = document.querySelector('details');
			const duration = getComputedStyle(details as Element, '::details-content').transitionDuration;
			const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
			expect(duration.includes('0.24s')).toBe(!reducedMotion);
		});

		it('ist mit Inhalt von Anfang an offen', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, value: 'Anwohnerparkzone' });

			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
		});

		it('öffnet sich, sobald nachträglich Inhalt hinzukommt', async () => {
			await page.viewport(390, 844);
			const props = $state({ ...baseProps, value: '' });
			await render(FreeTextDisclosure, props);
			await expect.element(page.getByLabelText(LABEL)).not.toBeVisible();

			props.value = 'GPS-Koordinaten des Fotos: 50.9413, 6.9583';
			flushSync();

			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
		});

		it('öffnet sich bei einem Fehler', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, value: '', error: 'Zu lang.' });

			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
			await expect.element(page.getByText('Zu lang.')).toBeVisible();
		});
	});

	it('zeigt das Feld auf breiten Bildschirmen immer offen und ohne Aufklapp-Element', async () => {
		await page.viewport(1024, 768);
		await render(FreeTextDisclosure, { ...baseProps, value: '' });

		await expect.element(page.getByLabelText(LABEL)).toBeVisible();
		expect(document.querySelector('details')).toBeNull();
	});
});

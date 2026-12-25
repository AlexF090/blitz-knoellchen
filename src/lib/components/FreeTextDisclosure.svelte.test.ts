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

		it('ist mit Hinweis auch leer offen und verknüpft ihn', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, value: '', hint: 'Straßenseite nennen' });

			await expect.element(page.getByText('Straßenseite nennen')).toBeVisible();
			await expect
				.element(page.getByLabelText(LABEL))
				.toHaveAttribute('aria-describedby', 'notes-1-hint');
		});

		it('öffnet sich, sobald nachträglich ein Hinweis erscheint, und bleibt danach offen', async () => {
			await page.viewport(390, 844);
			const props = $state<{ hint?: string }>({ hint: undefined });
			await render(FreeTextDisclosure, {
				...baseProps,
				get hint() {
					return props.hint;
				}
			});
			await expect.element(page.getByLabelText(LABEL)).not.toBeVisible();

			props.hint = 'Straßenseite nennen';
			await expect.element(page.getByText('Straßenseite nennen')).toBeVisible();

			props.hint = undefined;
			await expect.element(page.getByText('Straßenseite nennen')).not.toBeInTheDocument();
			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
		});

		it('behält beim Tippen den Fokus, wenn ein Hinweis erscheint', async () => {
			await page.viewport(390, 844);
			const props = $state<{ hint?: string }>({ hint: undefined });
			await render(FreeTextDisclosure, {
				...baseProps,
				value: '',
				get hint() {
					return props.hint;
				}
			});
			await userEvent.click(page.getByText(LABEL));
			await userEvent.type(page.getByLabelText(LABEL), 'vor dem');

			props.hint = 'Straßenseite nennen';
			await expect.element(page.getByText('Straßenseite nennen')).toBeVisible();

			await expect.element(page.getByLabelText(LABEL)).toHaveFocus();
			await userEvent.keyboard(' Eingang');
			await expect.element(page.getByLabelText(LABEL)).toHaveValue('vor dem Eingang');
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

	describe('als Pflicht-, gesperrtes oder eingebettetes Feld', () => {
		it('ist als Pflichtfeld auch auf Mobile offen und markiert', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, label: 'Beschreibung', required: true });

			const field = page.getByLabelText('Beschreibung');
			await expect.element(field).toBeVisible();
			await expect.element(field).toHaveAttribute('aria-required', 'true');
			await expect.element(page.getByText('(Pflichtfeld)')).toBeInTheDocument();
		});

		it('ist gesperrt sichtbar, behält den Inhalt und verknüpft den Hinweis', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, {
				...baseProps,
				value: 'Kita nebenan',
				disabled: true,
				hint: 'Erst eine Personengruppe auswählen'
			});

			const field = page.getByLabelText(LABEL);
			await expect.element(field).toBeDisabled();
			await expect.element(field).toHaveValue('Kita nebenan');
			await expect.element(field).toHaveAttribute('aria-describedby', 'notes-1-hint');
		});

		it('verknüpft Hinweis und Fehler gemeinsam', async () => {
			await render(FreeTextDisclosure, {
				...baseProps,
				required: true,
				hint: 'Kurz beschreiben',
				error: 'Fehlt.'
			});

			await expect
				.element(page.getByLabelText(LABEL))
				.toHaveAttribute('aria-describedby', 'notes-1-hint notes-1-error');
		});

		it('ist eingebettet auf Mobile offen statt einklappbar', async () => {
			await page.viewport(390, 844);
			await render(FreeTextDisclosure, { ...baseProps, embedded: true });

			await expect.element(page.getByLabelText(LABEL)).toBeVisible();
			expect(document.querySelector('details')).toBeNull();
		});
	});
});

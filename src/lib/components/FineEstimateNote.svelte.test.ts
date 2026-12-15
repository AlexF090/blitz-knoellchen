import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import FineEstimateNote from './FineEstimateNote.svelte';

describe('FineEstimateNote', () => {
	it('zeigt ohne Schätzung keine Aufstellung', async () => {
		const { container } = await render(FineEstimateNote, { estimate: null });

		expect(container.querySelector('dl')).toBeNull();
	});

	it('zeigt Bußgeld, Gebühren mit Rechnung und Gesamtbetrag', async () => {
		await render(FineEstimateNote, { estimate: { min: 70, max: 70 } });

		const list = page.getByRole('term').first().element().closest('dl');
		expect(list?.textContent).toContain('ca. 70 €');
		expect(list?.textContent).toContain('25 € + 3,50 € = 28,50 €');
		expect(list?.textContent).toContain('ca. 98,50 €');
		await expect
			.element(page.getByRole('link', { name: '(ohne Gewähr)' }))
			.toHaveAttribute('href', expect.stringContaining('/faq#bussgeld'));
	});

	it('nennt bei Verwarnungsgeld keine Gebühren', async () => {
		await render(FineEstimateNote, { estimate: { min: 25, max: 55 } });

		await expect.element(page.getByText('keine (Verwarnungsgeld bis 55 €)')).toBeInTheDocument();
	});

	it('erklärt die gemischte Spanne', async () => {
		await render(FineEstimateNote, { estimate: { min: 50, max: 70 } });

		await expect.element(page.getByText('0–28,50 €')).toBeInTheDocument();
		await expect.element(page.getByText(/Gebührenfrei bis 55 €/)).toBeInTheDocument();
		await expect
			.element(page.getByText('ca. 50–98,50 €', { exact: true }).last())
			.toBeInTheDocument();
	});

	it('sagt per Live-Region nur den Gesamtbetrag an', async () => {
		const { container } = await render(FineEstimateNote, { estimate: { min: 70, max: 70 } });

		const liveRegion = container.querySelector('[aria-live="polite"]');
		expect(liveRegion?.textContent?.trim()).toBe(
			'Geschätzter Gesamtbetrag einschließlich Gebühren ca. 98,50 €, ohne Gewähr.'
		);
	});
});

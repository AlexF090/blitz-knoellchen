import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { estimateFees } from '#lib/fines/estimateFees.ts';
import FineBreakdown from './FineBreakdown.svelte';

const estimateFor = (min: number, max: number) => {
	const estimate = estimateFees({ min, max });
	if (!estimate) throw new Error('Schätzung erwartet');
	return estimate;
};

describe('FineBreakdown', () => {
	it('enthält nur div-Gruppen als direkte Kinder der Definitionsliste, auch mit Gebührenhinweis', async () => {
		const { container } = await render(FineBreakdown, { estimate: estimateFor(50, 70) });

		const list = container.querySelector('dl');
		expect(list).not.toBeNull();
		expect(Array.from(list?.children ?? []).map((child) => child.tagName)).toEqual([
			'DIV',
			'DIV',
			'DIV'
		]);
		expect(list?.querySelector(':scope > p')).toBeNull();
	});

	it('rendert den Gebührenhinweis als Beschreibung zur Gebührenzeile', async () => {
		await render(FineBreakdown, { estimate: estimateFor(50, 70) });

		const note = page.getByText(/Gebührenfrei bis 55 €/);
		await expect.element(note).toBeInTheDocument();
		expect(note.element().tagName).toBe('DD');
		await expect.element(page.getByText('ca. 50–98,50 €').last()).toBeInTheDocument();
	});
});

import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import RequiredMark from './RequiredMark.svelte';

describe('RequiredMark', () => {
	it('verbirgt den Stern vor Screenreadern', async () => {
		const { container } = await render(RequiredMark);

		const star = container.querySelector('span[aria-hidden="true"]');
		expect(star?.textContent).toBe('*');
	});

	it('nennt „Pflichtfeld“ im zugänglichen Text', async () => {
		await render(RequiredMark);

		await expect.element(page.getByText('(Pflichtfeld)')).toHaveClass('sr-only');
	});
});

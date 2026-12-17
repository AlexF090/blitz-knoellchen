import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import CityStatusNotice from './CityStatusNotice.svelte';

describe('CityStatusNotice', () => {
	it('hält die Live-Region ohne Hinweis leer im DOM', async () => {
		await render(CityStatusNotice, { message: null, id: 'notice' });

		const region = page.getByRole('status');
		await expect.element(region).toBeInTheDocument();
		await expect.element(region).toBeEmptyDOMElement();
	});

	it('füllt dieselbe Live-Region, sobald ein Hinweis entsteht, und leert sie wieder', async () => {
		const view = await render(CityStatusNotice, { message: null, id: 'notice' });
		const initial = page.getByRole('status').element();

		await view.rerender({ message: 'Bußgeldstelle gewechselt.', id: 'notice' });
		await expect.element(page.getByRole('status')).toHaveTextContent('Bußgeldstelle gewechselt.');
		expect(page.getByRole('status').element()).toBe(initial);

		await view.rerender({ message: null, id: 'notice' });
		await expect.element(page.getByRole('status')).toBeEmptyDOMElement();
	});
});

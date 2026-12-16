import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { FormIssue } from '#lib/validation/missingFields.ts';
import ErrorSummary from './ErrorSummary.svelte';

const profileCity: FormIssue = {
	message: 'Ort ist erforderlich.',
	target: { type: 'profileField', elementId: 'addressCity' }
};
const locationCity: FormIssue = {
	message: 'Ort ist erforderlich.',
	target: {
		type: 'vehicleField',
		fieldElementId: 'locationCity-v',
		blockElementId: 'vehicle-block-v'
	}
};

describe('ErrorSummary', () => {
	it('zeigt wortgleiche Meldungen getrennt und springt zum jeweiligen Feld', async () => {
		const onJump = vi.fn();
		await render(ErrorSummary, { issues: [profileCity, locationCity], onJump });

		const summary = page.getByRole('alert', { name: 'Angaben unvollständig' });
		const buttons = summary.getByRole('button', { name: 'Ort ist erforderlich.' });
		await expect.element(buttons.nth(1)).toBeVisible();

		await userEvent.click(buttons.nth(1));
		expect(onJump).toHaveBeenCalledWith(locationCity.target);
	});
});

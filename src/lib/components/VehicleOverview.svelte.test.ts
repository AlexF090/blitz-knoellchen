import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { VehicleOverviewEntry } from '#lib/validation/missingFields.ts';
import VehicleOverview from './VehicleOverview.svelte';

const incomplete: VehicleOverviewEntry = {
	vehicleId: 'a',
	licensePlate: '',
	missingCount: 2,
	firstIssue: {
		type: 'vehicleField',
		fieldElementId: 'licensePlate-a',
		blockElementId: 'vehicle-block-a'
	}
};
const complete: VehicleOverviewEntry = {
	vehicleId: 'b',
	licensePlate: 'K-AB 123',
	missingCount: 0
};

describe('VehicleOverview', () => {
	it('zeigt je Vorfall Kennzeichen und Stand', async () => {
		await render(VehicleOverview, {
			entries: [incomplete, complete],
			checkedVehicleIds: new Set(['a', 'b']),
			onSelect: vi.fn()
		});

		const buttons = page.getByRole('button');
		await expect
			.element(buttons.nth(0))
			.toMatchTextContent(/Vorfall 1.*ohne Kennzeichen.*2 fehlen/);
		await expect.element(buttons.nth(1)).toMatchTextContent(/Vorfall 2.*K-AB 123.*vollständig/);
	});

	it('nennt eine einzelne fehlende Angabe im Singular', async () => {
		await render(VehicleOverview, {
			entries: [{ ...incomplete, missingCount: 1 }],
			checkedVehicleIds: new Set(['a', 'b']),
			onSelect: vi.fn()
		});

		await expect.element(page.getByRole('button')).toMatchTextContent('1 fehlt');
	});

	it('verschweigt fehlende Angaben ungeprüfter Vorfälle, meldet aber vollständige', async () => {
		await render(VehicleOverview, {
			entries: [incomplete, complete],
			checkedVehicleIds: new Set<string>(),
			onSelect: vi.fn()
		});

		const buttons = page.getByRole('button');
		await expect.element(buttons.nth(0)).not.toMatchTextContent(/fehl/);
		await expect.element(buttons.nth(1)).toMatchTextContent(/vollständig/);
	});

	it('erklärt ohne Vorfälle, woher sie kommen', async () => {
		await render(VehicleOverview, {
			entries: [],
			checkedVehicleIds: new Set<string>(),
			onSelect: vi.fn()
		});

		await expect
			.element(page.getByText('Noch keine – sie entstehen aus den Fotos.'))
			.toBeInTheDocument();
		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
	});

	it('meldet den gewählten Vorfall', async () => {
		const onSelect = vi.fn();
		await render(VehicleOverview, {
			entries: [incomplete, complete],
			checkedVehicleIds: new Set(['a', 'b']),
			onSelect
		});

		await userEvent.click(page.getByRole('button', { name: /Vorfall 2/ }));

		expect(onSelect).toHaveBeenCalledWith(complete);
	});
});

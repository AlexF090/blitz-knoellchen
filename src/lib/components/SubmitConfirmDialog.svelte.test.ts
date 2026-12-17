import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import SubmitConfirmDialog from './SubmitConfirmDialog.svelte';

const renderOpened = async (citiesWithoutRecipient: string[]) => {
	const screen = await render(SubmitConfirmDialog, {
		dialog: undefined,
		vehicles: [createEmptyVehicle('vehicle-1')],
		incidentTypes: [],
		recipients: [{ email: 'live@koeln.example.org', cityLabels: ['Köln'] }],
		citiesWithoutRecipient,
		mode: 'live',
		onConfirm: () => {}
	});
	screen.container.querySelector('dialog')?.showModal();
};

describe('SubmitConfirmDialog', () => {
	it('warnt, dass Anzeigen an Bußgeldstellen ohne Empfänger nicht gesendet werden', async () => {
		await renderOpened(['Bonn', 'Siegburg']);

		await expect
			.element(
				page.getByText(
					'Für Bonn, Siegburg ist kein Empfänger hinterlegt. Diese Anzeigen werden nicht gesendet.'
				)
			)
			.toBeInTheDocument();
	});

	it('zeigt ohne fehlende Empfänger keine Warnung', async () => {
		await renderOpened([]);

		await expect.element(page.getByText('kein Empfänger hinterlegt')).not.toBeInTheDocument();
	});
});

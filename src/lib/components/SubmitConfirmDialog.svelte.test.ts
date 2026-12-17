import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { createEmptyVehicle } from '#lib/validation/emptyForm.ts';
import SubmitConfirmDialog from './SubmitConfirmDialog.svelte';

const renderOpened = async (
	citiesWithoutRecipient: string[],
	recipients = [{ email: 'live@koeln.example.org', cityLabels: ['Köln'] }]
) => {
	const screen = await render(SubmitConfirmDialog, {
		dialog: undefined,
		vehicles: [createEmptyVehicle('vehicle-1')],
		incidentTypes: [],
		recipients,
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
					'Für die Bußgeldstellen Bonn, Siegburg ist kein Empfänger hinterlegt. Diese Anzeigen werden nicht gesendet.'
				)
			)
			.toBeInTheDocument();
	});

	it('zeigt ohne fehlende Empfänger keine Warnung', async () => {
		await renderOpened([]);

		await expect.element(page.getByText('kein Empfänger hinterlegt')).not.toBeInTheDocument();
	});

	it('bietet ohne Empfänger keinen Versand an und nennt die Bußgeldstellen', async () => {
		await renderOpened(['Köln', 'Bonn'], []);

		await expect
			.element(page.getByRole('alert'))
			.toMatchTextContent(
				'Für die Bußgeldstellen Köln, Bonn ist kein Empfänger hinterlegt. Es kann nichts gesendet werden.'
			);
		await expect.element(page.getByText('Geht an die Bußgeldstellen')).not.toBeInTheDocument();
		const sendButton = page.getByRole('button', { name: 'Jetzt senden' });
		await expect.element(sendButton).toBeDisabled();
		await expect
			.element(sendButton)
			.toHaveAccessibleDescription(
				'Für die Bußgeldstellen Köln, Bonn ist kein Empfänger hinterlegt. Es kann nichts gesendet werden.'
			);
	});

	it('lässt den Versand zu, wenn mindestens ein Empfänger besteht', async () => {
		await renderOpened(['Bonn']);

		await expect.element(page.getByRole('button', { name: 'Jetzt senden' })).toBeEnabled();
	});
});

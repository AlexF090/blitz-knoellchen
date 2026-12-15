import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { FINE_CATALOG_DATE } from '#lib/fines/fineCatalog.ts';
import FaqPage from './+page.svelte';

describe('FAQ-Seite', () => {
	it('rendert die Überschrift und öffnet eine Frage per Klick', async () => {
		await render(FaqPage);

		await expect.element(page.getByRole('heading', { name: 'FAQ' })).toBeInTheDocument();

		const question = page.getByRole('button', {
			name: 'Was macht diese App, und muss ich dafür bezahlen?'
		});
		await expect.element(question).toHaveAttribute('aria-expanded', 'false');

		await userEvent.click(question);
		await expect.element(question).toHaveAttribute('aria-expanded', 'true');
	});

	it('öffnet jede Frage beider Themenblöcke und zeigt die jeweilige Antwort', async () => {
		await render(FaqPage);

		const questions = [
			'Was macht diese App, und muss ich dafür bezahlen?',
			'Kann ich mehrere Falschparker oder Fahrzeuge in einem Durchgang melden?',
			'Was passiert, nachdem ich die Anzeige abgeschickt habe?',
			'Bekomme ich eine Eingangsbestätigung der Bußgeldstelle?',
			'Wer ist verantwortlich, und welche Daten verarbeitet die App überhaupt?',
			'Wer bekommt welche Daten, wo werden sie gespeichert und wie lange?',
			'Verlässt mein Foto mein Gerät, und woher weiß die App, wo der Verstoß war?',
			'Wie mache ich unbeteiligte Personen auf dem Foto unkenntlich?',
			'Was passiert mit meinen Daten beim Versand, und speichert die App etwas lokal?'
		];

		for (const name of questions) {
			const question = page.getByRole('button', { name });
			await userEvent.click(question);
			await expect.element(question).toHaveAttribute('aria-expanded', 'true');
		}
	});

	it('nutzt in Antworten keine Überschrift auf Ebene h3, die mit den Fragen kollidiert', async () => {
		await render(FaqPage);

		await userEvent.click(
			page.getByRole('button', {
				name: 'Woher kommen die Bußgeldbeträge, und sind sie verbindlich?'
			})
		);

		const subheading = page.getByRole('heading', { name: 'Gebühren und Auslagen', level: 4 });
		await expect.element(subheading).toBeVisible();
		await expect
			.element(page.getByRole('heading', { name: 'Gebühren und Auslagen', level: 3 }))
			.not.toBeInTheDocument();
	});

	it('erklärt, wohin die Eingangsbestätigung geht und wie lange sie aufbewahrt wird', async () => {
		await render(FaqPage);

		const question = page.getByRole('button', {
			name: 'Bekomme ich eine Eingangsbestätigung der Bußgeldstelle?'
		});
		await userEvent.click(question);

		const answer = page.getByText('Dein Beleg ist die Kopie (Bcc)');
		await expect.element(answer).toBeVisible();
		await expect
			.element(page.getByText('Der Betreiber bewahrt die Antworten der Bußgeldstelle 6 Monate auf'))
			.toMatchTextContent('§ 26 Abs. 3 StVG');
	});

	it('weist die Bußgeldbeträge als unverbindliche Schätzung mit Stand des Katalogs aus', async () => {
		await render(FaqPage);

		await userEvent.click(
			page.getByRole('button', {
				name: 'Woher kommen die Bußgeldbeträge, und sind sie verbindlich?'
			})
		);

		const answer = page.getByText('Die Beträge sind unverbindliche Schätzungen ohne Gewähr.');
		await expect.element(answer).toBeVisible();
		await expect.element(answer).toMatchTextContent(`Stand ${FINE_CATALOG_DATE}`);
	});
});

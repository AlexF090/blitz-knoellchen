import { BREVO_MOCK_SEND_URL, expect, test } from './fixtures';
import { TEST_ENVIRONMENT } from './testEnvironment';

const sendToMock = (recipient: string) =>
	fetch(BREVO_MOCK_SEND_URL, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			to: [{ email: recipient }],
			bcc: [{ email: 'max@example.com' }],
			subject: 'Schutztest'
		})
	});

test('Brevo-Mock lehnt echte Behördenadressen ab', async () => {
	for (const recipient of [
		'bussgeldstelle@stadt-koeln.de',
		'stvo@bonn.de',
		'fremdanzeigen@siegburg.de',
		'bussgeld@stadt-oldenburg.de',
		'privatanzeigen32-12@stuttgart.de'
	]) {
		const response = await sendToMock(recipient);
		expect(response.status, recipient).toBe(403);
		expect(await response.json()).toMatchObject({ code: 'e2e_real_recipient_blocked' });
	}
});

test('Brevo-Mock nimmt die Platzhalter-Empfänger an', async () => {
	for (const recipient of [
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_DEMO,
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_KOELN,
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_BONN,
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_SIEGBURG,
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_OLDENBURG,
		TEST_ENVIRONMENT.RECIPIENT_EMAIL_LIVE_STUTTGART
	]) {
		const response = await sendToMock(recipient);
		expect(response.status, recipient).toBe(201);
	}
});

import { describe, expect, it } from 'vitest';

describe('Netzsperre der Unit-Tests', () => {
	it('lässt ungestubbtes fetch an die Brevo-API scheitern', async () => {
		await expect(fetch('https://api.brevo.com/v3/smtp/email')).rejects.toThrow(
			'Unit-Test ohne gestubbtes fetch wollte ins Netz: https://api.brevo.com/v3/smtp/email'
		);
	});
});

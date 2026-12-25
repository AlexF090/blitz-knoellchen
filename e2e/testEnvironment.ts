// Gemeinsame Werte für E2E-Tests, den Brevo-Mock und `npm run screenshots`. Läuft auch unter
// plain Node (Mock-Server, Screenshot-Skript), darum nur abstreifbare TypeScript-Syntax.

/**
 * Umgebungswerte, die jeder Testlauf per `wrangler dev --var` setzt. `--var` hat Vorrang vor der
 * lokalen `.env`, in der echte Behördenadressen und der echte Brevo-Key stehen: So erreicht ein
 * Testlauf nie eine Bußgeldstelle, selbst wenn die Umleitung auf den Brevo-Mock ausfiele.
 */
export const TEST_ENVIRONMENT = {
	RECIPIENT_EMAIL_DEMO: 'demo-empfaenger@example.org',
	RECIPIENT_EMAIL_LIVE_KOELN: 'bussgeldstelle-koeln@example.org',
	RECIPIENT_EMAIL_LIVE_BONN: 'bussgeldstelle-bonn@example.org',
	RECIPIENT_EMAIL_LIVE_SIEGBURG: 'ordnungsamt-siegburg@example.org',
	RECIPIENT_EMAIL_LIVE_OLDENBURG: 'bussgeldstelle-oldenburg@example.org',
	RECIPIENT_EMAIL_LIVE_STUTTGART: 'bussgeldstelle-stuttgart@example.org',
	BREVO_API_KEY: 'test-dummy-key'
} as const;

// Für Dokumentation und Tests reservierte Domains (RFC 2606): Dort existiert kein Postfach.
const RESERVED_TEST_DOMAINS = ['example.org', 'example.com'];

/** Prüft, ob eine Adresse auf einer für Tests reservierten Domain liegt. */
export const isPlaceholderEmail = (email: unknown): boolean =>
	typeof email === 'string' &&
	RESERVED_TEST_DOMAINS.some((domain) => email.toLowerCase().endsWith(`@${domain}`));

/** Formatiert die Werte als `--var`-Argumente für `wrangler dev`. */
export const toWranglerVariableArguments = (variables: Record<string, string>): string[] =>
	Object.entries(variables).map(([name, value]) => `--var ${name}:${value}`);

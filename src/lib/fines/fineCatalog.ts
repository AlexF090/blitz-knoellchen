/** Stand der Regelsätze in der Konfiguration (Bußgeldkatalog nach der Novelle vom 09.11.2021). */
export const FINE_CATALOG_DATE = 'Dezember 2026';

/**
 * Gebühren und Auslagen eines Bußgeldverfahrens in Cent (ganzzahlig, damit keine Fließkommafehler
 * entstehen). Rechtsgrundlage: § 107 OWiG (https://lxgesetze.de/owig/107), Überblick unter
 * https://www.bussgeldkataloge.de/bussgeldbescheid-gebuehren/.
 */
export const PROCEEDING_COSTS = {
	/** Verwarnungsgeld nach § 56 OWiG: bis einschließlich 55 € gebührenfrei, kein Bescheid. */
	warningFineLimitCents: 5_500,
	/** § 107 Abs. 1 OWiG: Gebühr von 5 % der Geldbuße (als ganze Prozent, für Ganzzahl-Rechnung). */
	feePercent: 5,
	/** § 107 Abs. 1 OWiG: mindestens 25 €. */
	minimumFeeCents: 2_500,
	/** § 107 Abs. 1 OWiG: höchstens 7.500 €. */
	maximumFeeCents: 750_000,
	/** § 107 Abs. 3 Nr. 2 OWiG: Auslagen je Zustellung pauschal 3,50 €. */
	deliveryExpensesCents: 350
} as const;

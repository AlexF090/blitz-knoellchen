import type { Page } from '@playwright/test';

/** Der Bereich „Beweisfotos“; die Vorfälle zeigen dieselben Fotos noch einmal. */
export const photoPool = (page: Page) => page.getByRole('region', { name: /Beweisfotos/ });

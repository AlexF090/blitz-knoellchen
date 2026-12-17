# CLAUDE.md

Kurzanleitung für Claude Code in diesem Repository. Vollständige Architekturentscheidungen
(ADRs), Ordnerstruktur und Umgebungsvariablen: siehe [`docs/architektur.md`](./docs/architektur.md).

## Kommandos

Node-Version steht in `.nvmrc` (`nvm use`). `engines.node` ist auf `26.x` gepinnt, `engine-strict`
bricht den Install mit jeder anderen Node-Major-Version ab. Ein Node-Upgrade ändert `.nvmrc` und
`engines.node` gemeinsam. Node gilt nur für den Build; der Worker läuft in workerd
(`compatibility_date` in `wrangler.jsonc`).

```bash
npm run dev                            # Dev-Server
npm run build                          # Production-Build
npm run preview                        # gebauten Worker lokal in workerd starten (wrangler dev)
npm run check                          # svelte-check (Typprüfung)
npm run lint                           # Prettier --check + ESLint
npm run format                         # Prettier --write
npm run test:unit                      # Vitest (Unit- + Komponententests)
npm run test:unit -- --run --coverage  # wie die CI, inklusive Coverage-Thresholds
npm run test:e2e                       # Playwright (baut + startet die App automatisch)
npm run test                           # test:unit + test:e2e
npm run screenshots                    # README-Screenshots aus dem Production-Build
npm run og-image                       # Link-Vorschaubild static/og-image.png neu erzeugen
```

## Wichtigste Konventionen

- Business-Logik (E-Mail-Template, EXIF-Parsing, Geocoding, Validierung, Bildkompression) liegt
  als reine, framework-unabhängige Funktion in `src/lib/`, testbar ohne Rendering. `.svelte`-
  Dateien bleiben dünn: Markup, Bindings, Aufruf der `src/lib/`-Funktionen.
- Svelte 5 Runes (`$state`, `$derived`) statt `svelte/store`.
- `interface` für Objektformen, `type` nur für Union/Intersection; `import type` für reine
  Typ-Importe; kein `any` ohne Begründung.
- Farben ausschließlich als `oklch()` — kein `#hex`/`rgb()`/`hsl()`/benannte CSS-Farben. Einzige
  Ausnahmen sind die Hintergrundfarben der Icon-Erzeugung (`pwa-assets.config.ts`) und die
  synthetischen Testfotos (`scripts/generate-plate-fixture.mjs`): Sie sind Eingaben für die
  Bildverarbeitung, keine Styles.
- Tailwind: `size-5` statt `h-5 w-5`, wenn Höhe und Breite gleich sind.
- Design-System „Inset Grouped“ (Tokens und Utilities in `src/routes/layout.css`, Referenz
  `docs/design/prototyp.html`): Inhalte in `group-inset`-Gruppen mit `section-header` darüber,
  Zeilen als direkte Geschwister mit `group-row`. Buttons aus `src/lib/ui/buttonStyles.ts`,
  Eingabefelder aus `src/lib/ui/inputStyles.ts`. Neue Farb-Tokens brauchen gemessene Kontraste
  (Text ≥ 7:1, Bedienelement-Grenzen ≥ 3:1) im Kommentar.
- Jede zusätzliche Dependency muss begründet werden — vor dem Hinzufügen prüfen, ob
  Web-Standard-APIs ausreichen.
- Kommentare auf Deutsch: JSDoc beschreibt das _Was_, Inline-Kommentare das _Warum_ des aktuellen
  Stands — keine Vorgeschichte, die gehört in die Commit-Message. Details
  unter „Coding-Konventionen" in `docs/architektur.md`.
- Commits auf Deutsch im Conventional-Commits-Format (`feat`, `fix`, `chore`, `refactor`, `docs`,
  `test`, `ci`). Der Pre-Commit-Hook führt Prettier, ESLint und `npm run check` aus,
  der Pre-Push-Hook die Unit-Tests mit Coverage-Schwellen.

## Tests (Vitest 5)

- Zwei Projekte: `*.svelte.test.ts` läuft in echtem Chromium (Komponenten, Browser-APIs),
  `*.test.ts` in Node.
- `render()` und `unmount()` aus `vitest-browser-svelte` sind async — immer `await`.
- `toHaveTextContent` prüft den **vollständigen** Text. Für Teilstrings `toMatchTextContent`;
  sonst ist z.B. `.not.toHaveTextContent('(')` immer grün, ohne etwas zu prüfen.
- Text-Locator (`getByLabelText`, `getByText`) matchen per Teilstring, weil `locators.exact: false`
  in `vite.config.ts` gesetzt ist. `getByLabelText('Uhrzeit')` findet so auch „Uhrzeit \*".
- Coverage-Thresholds sind ein Regressions-Floor. Nicht senken, damit ein Test grün wird;
  datei-spezifische Ausnahmen nur mit Begründung im Kommentarblock in `vite.config.ts`.

## Fallstricke

- Umgebungsvariablen sind in `src/env.ts` deklariert und werden über `$app/env/private`
  importiert. Keine Variable trägt `static: true`, sonst stünde der Wert im Worker-Bundle.
  `wrangler dev` (`npm run preview`) liest echte Werte aus der lokalen `.env` bzw. `.dev.vars`.
  Darum übergeben E2E-Tests und `npm run screenshots` alle Empfänger und den Brevo-Key aus
  `e2e/testEnvironment.ts` per `--var`, das hat Vorrang.
- Tests dürfen nie eine echte Behörde erreichen. Drei Sperren: Platzhalter-Empfänger
  (`*@example.org`) aus `e2e/testEnvironment.ts`, der Brevo-Mock lehnt jede andere Domain mit 403
  ab (`e2e/brevo-mock-guard.e2e.ts`), und im Vitest-Server-Projekt wirft ungestubbtes `fetch`
  (`src/vitest-server-setup.ts`). Neue Städte und Tests senden nur an Platzhalter.
- Eine leere `RECIPIENT_EMAIL_*`-Variable (z. B. vergessenes Worker-Secret) sperrt nur ihre Stadt:
  Seite lädt weiter, die Stadt zeigt „kein Empfänger hinterlegt“, `api/send` antwortet 503, und
  der Server loggt Stadt und Modus. Der Build verlangt die Variablen trotzdem.
- Eine neue Pflicht-Variable (z. B. `RECIPIENT_EMAIL_LIVE_<STADT>`) gehört in `src/env.ts`,
  `.env.example`, `.github/workflows/ci.yml`, `e2e/testEnvironment.ts` und als Platzhalter in
  Workers Builds.
- Der Build verlangt alle Pflicht-Umgebungsvariablen, auch wenn sie erst zur Laufzeit gelesen
  werden (SvelteKit prüft sie beim „Analysing routes“). Workers Builds hat dafür Platzhalter als
  Build-Variablen; eine neue Pflicht-Variable muss dort ebenfalls eingetragen werden.
- `wrangler.jsonc` enthält bewusst kein `main` und kein `assets`: `@sveltejs/adapter-cloudflare`
  erzeugt die eigentliche Konfiguration beim Build (`.svelte-kit/cloudflare/worker/wrangler.json`,
  Verweis in `.wrangler/deploy/config.json`). Änderungen an `wrangler.jsonc` greifen erst nach
  `npm run build`.
- `vite preview` funktioniert nicht: Es führt den Server in Node aus, und Node kann
  `cloudflare:workers` nicht laden (`ERR_UNSUPPORTED_ESM_URL_SCHEME`). `npm run preview` ist
  deshalb `wrangler dev`.
- Imports aus `src/lib` laufen über `#lib/…` mit Dateiendung (`package.json` → `imports`), z. B.
  `#lib/validation/formSchema.ts`. Das frühere `$lib` gibt es seit SvelteKit 3 nicht mehr.
- `static/ocr` (OCR-Worker, WASM, Sprachmodell) ist nicht eingecheckt, sondern wird von `predev`/`prebuild`
  über `scripts/copy-ocr-assets.mjs` aus `node_modules` erzeugt. Das Plugin `requireOcrAssets` lässt
  `vite build` ohne die Dateien scheitern; also `npm run build` statt direkt `vite build`.
  Das Install-Skript von `tesseract.js@7.0.0` ist in `allowScripts` abgelehnt (`false`); bei einer
  neuen Version mit `--ignore-scripts` installieren und `npm install-scripts deny tesseract.js` ausführen.
- Der Service Worker ist in den E2E-Tests global blockiert (`playwright.config.ts`), weil
  `page.route()` seine Anfragen nicht sieht. Nur `e2e/service-worker.e2e.ts` lässt ihn zu.
- Install-Skripte laufen nur für die versionsgenauen Einträge in `allowScripts` (`package.json`);
  `strict-allow-scripts` in `.npmrc` lässt den Install sonst mit `ESTRICTALLOWSCRIPTS` scheitern.
  Ändert sich die Version eines dort gelisteten Pakets (auch per Dependabot), muss der Eintrag
  mitgezogen werden: `npm install-scripts approve` bzw. `npm install-scripts prune`.

Details, ADRs und die vollständige Ordnerstruktur-Tabelle: [`docs/architektur.md`](./docs/architektur.md).

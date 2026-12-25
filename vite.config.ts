import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-cloudflare';
import { withPwa } from '@vite-pwa/sveltekit';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };
import pwaAssetsConfig from './pwa-assets.config.ts';
import { OCR_ASSETS } from './src/lib/ocr/ocrAssets.ts';
import { listGeneratedPwaAssets } from './src/lib/pwa/listGeneratedPwaAssets.ts';

const appVersion = pkg.version;

/**
 * Bricht den Build ab, wenn eine von `pwa-assets-generator` erzeugte Datei in `static/` fehlt.
 */
const requireGeneratedPwaAssets = (): Plugin => ({
	name: 'require-generated-pwa-assets',
	apply: 'build',
	buildStart() {
		const { preset } = pwaAssetsConfig;
		if (typeof preset !== 'object') {
			this.error(
				'pwa-assets.config.ts braucht ein eigenes Preset-Objekt, kein eingebautes Preset.'
			);
		}
		const missingFiles = listGeneratedPwaAssets(preset).filter(
			(fileName) => !existsSync(resolve('static', fileName))
		);
		if (missingFiles.length === 0) return;
		// Ohne die Dateien verweisen Manifest und <link>s auf 404. `vite build` allein führt das
		// Script prebuild nicht aus, nur `npm run build`.
		this.error(
			`PWA-Icons fehlen in static/: ${missingFiles.join(', ')}. Mit \`npm run build\` bauen, ` +
				'das erzeugt sie vorher (Script prebuild).'
		);
	}
});

/**
 * Bricht den Build ab, wenn eine Datei der Texterkennung in `static/ocr/` fehlt.
 */
const requireOcrAssets = (): Plugin => ({
	name: 'require-ocr-assets',
	apply: 'build',
	buildStart() {
		const missingFiles = OCR_ASSETS.filter(
			({ target }) => !existsSync(resolve('static/ocr', target))
		).map(({ target }) => target);
		if (missingFiles.length === 0) return;
		// Wie bei den PWA-Icons: `vite build` allein führt prebuild nicht aus.
		this.error(
			`OCR-Dateien fehlen in static/ocr/: ${missingFiles.join(', ')}. Mit \`npm run build\` ` +
				'bauen, das kopiert sie vorher (Script prebuild).'
		);
	}
});

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(appVersion)
	},
	plugins: [
		tailwindcss(),
		requireGeneratedPwaAssets(),
		requireOcrAssets(),
		// withPwa ruft sveltekit() selbst auf und verbindet Adapter und Service-Worker-Build.
		...withPwa(
			{
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},

				// Fest @sveltejs/adapter-cloudflare statt adapter-auto (einziges Deployment-Ziel). Worker-
				// Name, compatibility_date und Bindings stehen in wrangler.jsonc. Die Laufzeit ist workerd,
				// die Node-Version aus .nvmrc gilt nur für den Build.
				adapter: adapter(),

				// CSP über SvelteKits eingebaute Unterstützung statt manuell in hooks.server.ts, damit
				// SvelteKit das von ihm selbst injizierte Bootstrap-<script> automatisch per Nonce/Hash
				// freischaltet (mode: 'auto' → Nonce bei dynamischem Rendering, Hash bei Prerendering).
				// Direktiven basieren auf einer vollständigen Durchsicht aller externen Aufrufe:
				// Geoapify (api/geocode) und Brevo (api/send) laufen ausschließlich serverseitig, der
				// Browser ruft nur eigene /api/*-Endpunkte auf. style-src braucht 'unsafe-inline':
				// dynamische style="..."-Attribute in PullToRefresh.svelte, PhotoLightbox.svelte
				// (Per-Frame-Transform, nicht hashbar), Wordmark.svelte und app.html. Gilt nur für
				// HTML-Seiten (SvelteKits Render-Pfad) — die übrigen Sicherheits-Header für alle Responses
				// inkl. /api/* setzt src/lib/server/applySecurityHeaders.ts.
				csp: {
					mode: 'auto',
					directives: {
						'default-src': ['self'],
						// wasm-unsafe-eval: Der WASM-Kern der Texterkennung (tesseract.js) wird im Blob-Worker
						// per WebAssembly.instantiate kompiliert; ohne die Direktive bricht Chromium mit "violates
						// the following Content Security policy directive 'unsafe-eval'" ab (live gegen den
						// Production-Build geprüft). Erlaubt nur WASM, kein eval() von JavaScript.
						'script-src': ['self', 'wasm-unsafe-eval'],
						'style-src': ['self', 'unsafe-inline'],
						'img-src': ['self', 'blob:'],
						'font-src': ['self'],
						'connect-src': ['self'],
						// blob: für den HEIC-Konvertierungs-Worker von heic-to/csp (URL.createObjectURL).
						'worker-src': ['self', 'blob:'],
						'manifest-src': ['self'],
						'object-src': ['none'],
						'base-uri': ['self'],
						'form-action': ['self'],
						'frame-ancestors': ['none']
						// KEIN `require-trusted-types-for: ['script']`: live gegen den Production-Build
						// getestet (Chromium/Playwright) — SvelteKits eigener Chunk-Loader weist
						// dynamisch `script.src` zu (Lazy-Loading der Route-Module), was der Browser
						// dann mit "This document requires 'TrustedScriptURL' assignment" blockt und die
						// komplette Client-Hydration verhindert. Eine eigene Trusted-Types-Policy dafür
						// wäre ein separates, nicht triviales Vorhaben (Policy für den Vite/SvelteKit-
						// Modul-Loader schreiben) — daher hier bewusst nicht aktiviert. Der Lighthouse-
						// Befund `trusted-types-xss` bleibt dadurch offen.
					}
				}
			},
			{
				registerType: 'autoUpdate',
				manifest: {
					name: 'Blitz-Knöllchen',
					short_name: 'Blitz-Knöllchen',
					description:
						'Falschparker in rund 30 Sekunden in Köln, Bonn, Siegburg, Oldenburg und Stuttgart melden.',
					lang: 'de',
					start_url: '/',
					display: 'standalone',
					// Seitenhintergrund und Kopfleiste im hellen Modus (--color-grouped-background).
					background_color: 'oklch(96.5% 0.004 260)',
					theme_color: 'oklch(96.5% 0.004 260)'
					// icons: von @vite-pwa/assets-generator generiert, s. pwaAssets unten
					// (overrideManifestIcons).
				},
				pwaAssets: {
					// Bild und Preset stehen in pwa-assets.config.ts, dort steht auch, wer die PNGs erzeugt.
					config: true,
					// theme-color wird bereits hell/dunkel-abhängig in +layout.svelte gesetzt.
					injectThemeColor: false,
					overrideManifestIcons: true
				},
				// Registriert wird in src/hooks.client.ts: SvelteKit rendert die Seiten selbst, eine
				// Einbindung ins HTML greift dort nicht.
				injectRegister: false,
				// Große Dateien bleiben außerhalb des Precache, vor allem heic-to (mehrere MB durch die
				// gebündelte libheif-WASM, nur bei HEIC-Fotos gebraucht). Dasselbe gilt für static/ocr/
				// (s. globIgnores). Ohne `throw…: false` bräche
				// der Build an ihnen ab, statt sie nur auszulassen.
				maximumFileSizeToCacheInBytes: 512 * 1024,
				throwMaximumFileSizeToCacheInBytes: false,
				generateSW: {
					// Nur die App-Shell vorcachen, kein komplexes Runtime-Caching. Das Präfix `client/`
					// verlangt das Plugin; ohne ergänzt es ein eigenes Muster und jede Datei steht doppelt
					// im Precache.
					globPatterns: ['client/**/*.{js,css,html,svg,png,ico,webmanifest}'],
					// Das Vorschaubild brauchen nur Link-Vorschau-Crawler, nicht die App offline.
					globIgnores: [
						'**/og-image.png',
						// Texterkennung: worker.min.js (111 KB) bliebe unter dem Größenlimit oben und käme sonst
						// in den Precache; ohne die ~3,9 MB großen Kerne und die Sprachdaten nützt er nichts.
						// Die Dateien holt der Browser erst, wenn jemand ein Kennzeichen aus dem Foto liest.
						'**/ocr/**'
					],
					// Das Plugin ergänzt immer ein Muster für vorgerenderte Seiten (`prerendered/**`).
					// Die App rendert alle Seiten serverseitig, das Muster findet also nichts; ohne
					// diese Option bricht Workbox den Build deshalb ab.
					globStrict: false,
					// Seiten kommen immer vom Server: Sie werden serverseitig gerendert (mit
					// Server-Daten und CSP-Nonce pro Antwort) und liegen nie im Precache. Der
					// Standard-Fallback auf `/` ließe deshalb jede Navigation scheitern.
					navigateFallback: null,
					runtimeCaching: [
						{
							// /api/* darf nie gecacht werden — Geocoding/Send brauchen immer das Netz.
							// Als Funktion statt RegExp: Workbox prüft eine RegExp gegen die volle URL,
							// ein Muster mit `^/api/` träfe dann nie.
							urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
							handler: 'NetworkOnly'
						}
					]
				}
			}
		)
	],
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'istanbul',
			reporter: ['text', 'html'],
			include: ['src/**/*.{ts,svelte}'],
			exclude: [
				'src/**/*.{test,spec}.{ts,js}',
				'src/vitest-browser-setup.ts',
				'src/**/*.d.ts',
				'src/lib/geocode/geocodeAddress.ts',
				'src/lib/report/sendResults.ts',
				// Reine Verdrahtung von applySecurityHeaders (eigene Unit-Tests). Ob die Header wirklich
				// ankommen, prüft e2e/security-headers.e2e.ts gegen den Production-Build.
				'src/hooks.server.ts',
				// Reine Weitergabe von `cloudflare:workers`; Tests ersetzen das Modul (s. Kommentar dort).
				'src/lib/server/workerBindings.ts',
				'src/routes/**/$types.d.ts'
			],
			// Provider ist bewusst istanbul, nicht v8. v8 leitet die Coverage aus den Zählern der
			// JS-Engine ab und führt sie über die parallel laufenden Testdateien zusammen. Dabei gehen
			// im Browser-Projekt Informationen verloren, z.B. gilt eine nachweislich ausgeführte
			// Top-Level-Konstante als nicht abgedeckt. Wie viel verloren geht, hängt an der Zahl
			// parallel laufender Dateien und damit an der Kernzahl: Lokal und in der CI entstünden
			// verschiedene Werte. Istanbul instrumentiert den Code selbst und hat das Problem nicht.
			//
			// Ziel ist 100% — praktisch jede Datei erreicht das auch. Für den Rest gibt es zwei
			// begründete, einzeln recherchierte Ausnahme-Kategorien (kein pauschaler Freifahrtschein):
			// (a) Svelte-Compiler-Artefakt: `bind:value`, Template-Interpolationen (z.B.
			//     `{buttonPrimary}`) und `$props()`-Default-Destrukturierung erzeugen kompilierten
			//     Code, der als zusätzliche Branch/Function gezählt wird, obwohl es im Quellcode
			//     keine solche Verzweigung gibt — verifiziert an mehreren bereits vollständig
			//     getesteten Stellen (z.B. beide Zweige von Props mit Default explizit getestet,
			//     trotzdem 0% Branch). Häufigster Fall: `bind:value={obj.feld}` an eine
			//     Kind-Komponente kompiliert zu einem `get`/`set`-Paar, von dem eine Hälfte als nie
			//     aufgerufen gilt. Gegenprobe in IncidentLocationFieldset.svelte: genau sieben
			//     unabgedeckte Funktionen bei sieben Bindings — obwohl der Test "übernimmt Datum,
			//     Uhrzeit und Adressfelder in das Fahrzeug" in jedes dieser sieben Felder schreibt
			//     und das Ergebnis am Fahrzeug-Objekt assertiert. Der Effekt hängt nicht vom
			//     Coverage-Provider ab: Der generierte Code existiert real.
			// (b) Echter, aber über die öffentliche Komponenten-/Modul-API nie erreichbarer Defensiv-Code
			//     (z.B. `if (!container) return;` bei einem `bind:this`, das nie vor dem ersten Event
			//     ungebunden ist; ein `if (oldVersion < 3)`-Zweig, den `idb` laut eigener Semantik nie
			//     falsch aufruft; ein SSR-Guard, der im Browser-Testprojekt strukturell immer true ist).
			//
			// WICHTIG: vitest wendet die globalen Thresholds unten IMMER auf die Gesamtsumme aller
			// Dateien an, auch wenn einzelne Dateien per Glob unten eigene (niedrigere) Werte haben —
			// die globalen Werte sind daher bewusst knapp unter dem aktuell tatsächlich erreichten
			// Gesamtwert gesetzt, nicht 100. Die Glob-Einträge sind zusätzliche, engere Regressions-Floors
			// für genau die betroffenen Dateien. Für nicht gelistete Dateien gibt es damit KEINE harte
			// 100%-Grenze: Der Spielraum bis zum globalen Floor ist klein (je etwa ein Branch oder eine
			// Funktion), eine einzelne ungetestete Stelle kann aber durchrutschen. `perFile: true` ist
			// keine Lösung: vitest prüft damit auch die per Glob gelisteten Dateien gegen die globalen
			// Werte. Neue Lücken zeigt ein Probelauf mit `perFile: true` und globalen 100%.
			thresholds: {
				lines: 99.7,
				branches: 89,
				functions: 97.3,
				statements: 98.6,
				'src/lib/components/Footer.svelte': { branches: 70 }, // (a) __APP_VERSION__ Vite-Define
				'src/lib/components/IncidentLocationFieldset.svelte': {
					statements: 91,
					branches: 65,
					functions: 82
				}, // (a) sieben `bind:value` an FormField/AddressAutocomplete
				'src/lib/components/InstallBanner.svelte': { branches: 85 }, // (a)
				'src/lib/components/PhotoLightbox.svelte': {
					statements: 95,
					branches: 80,
					lines: 95
				}, // (b) bind:this-Guards für container/dialog
				'src/lib/components/PhotoPool.svelte': { branches: 80 }, // (a)
				'src/lib/components/ProfileCard.svelte': {
					statements: 93,
					branches: 70,
					functions: 81
				}, // (a) sieben `bind:value` an FormField/AddressAutocomplete
				'src/lib/components/PullToRefresh.svelte': { statements: 95, branches: 90 }, // (a)+(b)
				// (b) vier Defensiv-Guards, deren Abbruchzweig über die UI nicht erreichbar ist:
				// `!photo.gps` in resolvePhotoAddress (nur für Fotos mit GPS aufgerufen), `!photo` in
				// applyPhotoExifToVehicle (die ID stammt aus dem Pool), `form.vehicles.length <= 1` in
				// removeVehicle (der Button fehlt bei nur einer Karte) und `!target` beim Scrollen zum
				// ersten Fehler (läuft nur, wenn es einen Fehler gibt).
				'src/lib/components/ReportForm.svelte': { statements: 95, branches: 75 },
				// (a) fünf `bind:` an CheckboxGroupFieldset/FreeTextDisclosure: Svelte erzeugt je einen
				// Getter und Setter, die Setter laufen nur bei Eingaben in den Kindkomponenten und
				// drücken `functions` unter 95; (b) „—“ bei zugeklappter Karte ohne Fotos (die Karte
				// öffnet sich dann sofort wieder).
				'src/lib/components/VehicleBlock.svelte': {
					statements: 95,
					branches: 70,
					functions: 94,
					lines: 95
				},
				'src/lib/components/VehicleDetailsFieldset.svelte': {
					statements: 96,
					branches: 50,
					functions: 91
				}, // (a) drei `bind:value` an FormField + Interpolation der VEHICLE_TYPES/VEHICLE_MAKES-Listen
				'src/lib/components/VehiclePreviewDialog.svelte': { branches: 80 }, // (a) Interpolation in Titel-/alt-Attributen
				'src/lib/components/icons/*.svelte': { branches: 0 }, // (a) $props()-Default
				// (b) — Reserve für die Migrationszweige in `upgrade`: je Schemaversion ein Zweig, den
				// nur ein Test mit Datenbank genau dieses Altstands erreicht.
				'src/lib/history/db.ts': { branches: 97 },
				'src/lib/pwa/installPrompt.svelte.ts': { branches: 80 }, // (b) `if (browser)`-SSR-Guard
				'src/routes/+page.svelte': { statements: 80, branches: 45, lines: 75 }, // (a) Prop-Weitergabe an ReportForm
				'src/routes/historie/+page.svelte': { statements: 95, branches: 60 } // (b) zwei Defensiv-Guards (gelöschtes Lightbox-Target)
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }],
						// Ab Vitest 5 matchen Text-Locator ohne Option exakt, obwohl der Typ-Kommentar
						// weiterhin `@default false` nennt. Die Tests suchen Pflichtfelder bewusst über
						// den sichtbaren Labeltext ohne Pflicht-Sternchen (getByLabelText('Uhrzeit')
						// für "Uhrzeit *") — deshalb Teilstring-Matching wie bis Vitest 4 global setzen.
						locators: { exact: false }
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**'],
					setupFiles: ['./src/vitest-browser-setup.ts']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					setupFiles: ['./src/vitest-server-setup.ts']
				}
			}
		]
	}
});

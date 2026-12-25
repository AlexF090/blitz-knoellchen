# Architektur

Vollständige Architekturentscheidungen (ADRs), Ordnerstruktur und Umgebungsvariablen für
Blitz-Knöllchen. Einstieg, Setup und Kommandos: [`../README.md`](../README.md).

## Projektüberblick

**Blitz-Knöllchen** ist eine Progressive Web App, mit der Falschparker in Köln, Bonn, Siegburg, Oldenburg und Stuttgart
der Bußgeldstelle der jeweiligen Stadt per E-Mail gemeldet werden können ("Fremdanzeige"). Zielgruppe: Menschen, die spontan im
Alltag ein falsch geparktes Auto sehen und es in rund 30 Sekunden vom Smartphone aus melden
wollen, ohne eine native Mail-App zu öffnen. Ablauf: Foto machen → App liest Datum/GPS aus den
EXIF-Daten aus und ermittelt per Reverse-Geocoding eine Adresse → Verstoßart wählen → Absenden
verschickt eine fertig formulierte E-Mail; die Anzeige erscheint danach in einer lokalen
Historie.

## Architekturentscheidungen (ADRs)

### E-Mail-Versand über Brevo, nie clientseitig

Eine beliebige, vom Nutzer eingegebene E-Mail-Adresse kann technisch nicht als `From` dienen
(SPF/DKIM/DMARC würden das als Spoofing werten). Der Versand läuft daher über den
Transactional-Email-Dienst **Brevo** (EU-Anbieter, DSGVO-konform) und ausschließlich über den
serverseitigen Endpunkt `src/routes/api/send/+server.ts` — der API-Key darf nie ins
Client-Bundle gelangen. Brevo wird bewusst per `fetch` gegen die REST-API
(`https://api.brevo.com/v3/smtp/email`) angesprochen statt über das `@getbrevo/brevo`-SDK, da
Web-Standard-APIs für den einzelnen Sende-Call ausreichen (siehe Coding-Konvention zu
Dependencies). `from`/`sender` ist eine feste, per ENV konfigurierte Adresse; `replyTo` und
`bcc` sind die vom Nutzer eingegebene E-Mail-Adresse (löst "Kopie im eigenen Postfach", ohne
dass eine Nutzer-Adresse oder ein Passwort je den Server verlässt bzw. gebraucht wird).

Autoresponder antworten an `From`, nicht an `Reply-To`. Die automatische Eingangsbestätigung der
Bußgeldstelle landet deshalb im Postfach von `EMAIL_FROM`, nicht beim Melder; Antworten von
Sachbearbeitern über „Antworten“ gehen an den Melder. Eine Weiterleitung an den Melder würde
Inbound-Parsing und eine Absenderadresse pro Melder brauchen; der Nutzen ist gering, weil die
Auto-Antwort nur einen Standardtext enthält. Das Postfach bewahrt Mails der Bußgeldstelle
6 Monate auf (Verjährung nach § 26 Abs. 3 StVG); FAQ und Datenschutzerklärung (Abschnitte 5 und 11)
nennen diese Frist.

Weil die BCC-Kopie an eine Adresse vom Client geht, ließe sich der Endpunkt sonst als Relay
nutzen. `/api/send` drosselt deshalb auf 10 Anfragen pro Minute und IP und nimmt nur Anhänge an,
die als `image/jpeg` deklariert sind und mit der JPEG-Signatur beginnen. Das Limit zählt das
Cloudflare Rate Limiting Binding (s. ADR „Hosting auf Cloudflare Workers“); ein CAPTCHA bräuchte
einen externen Dienst.

**`EMAIL_FROM` muss eine in Brevo domain-authentifizierte Adresse sein, keine private
Adresse eines fremden Großanbieters.** Ursprünglich stand hier testweise eine private
`@icloud.com`-Adresse — Brevo meldete den Versand trotzdem als `delivered` (SMTP-Annahme durch
den Empfänger-Server), Proton Mail zeigte die Mail dem Empfänger aber mit der Warnung "Diese
E-Mail hat die Domain-Authentifizierungsanforderungen nicht bestanden" an bzw. ließ sie in
anderen Fällen (GMX, freenet.de) gar nicht erst ankommen. Grund: Große Provider wie
`icloud.com` haben eine strikte DMARC-Policy; da Brevos sendende IPs nicht als autorisierter
Absender für eine fremde Domain SPF-/DKIM-aligned sein können, scheitert die
DMARC-Alignment-Prüfung beim Empfänger nach der SMTP-Annahme — für Brevo selbst unsichtbar
(daher weiterhin `delivered` im Log), für den Empfänger aber als Spoofing-Verdacht sichtbar
oder die Mail wird kommentarlos verworfen. `EMAIL_FROM` muss daher auf eine selbst besessene
Domain zeigen, die in Brevo unter Senders & IPs → Domains per SPF-/DKIM-DNS-Records
authentifiziert wurde — keine Adresse bei Apple/Google/Microsoft/GMX/freenet o.ä.

### Geocoding über Geoapify, proxied über eigene Server-Endpunkte

**Geoapify** (EU-Endpunkt `api-eu.geoapify.com`, Verarbeitung laut AVV in der EU/im EWR,
hausnummer-genau; kostenloser Tarif: 3.000 Anfragen pro Tag, 5 pro Sekunde) liefert
Reverse-Geocoding und Autocomplete. Die Aufrufe laufen über `src/routes/api/geocode/+server.ts`
und `src/routes/api/geocode/autocomplete/+server.ts`, damit der API-Key nie ins Client-Bundle
gelangt. Geoapify ist der einzige geprüfte Anbieter mit dauerhaft kostenlosem Kontingent, AVV
auch im Free-Tarif und Verarbeitung in der EU. Andere scheiden aus: Nominatim verbietet
Autocomplete und blockt Dauernutzung, OpenCage schließt Free-Nutzer aus der AVV aus, LocationIQ
und BigDataCloud verarbeiten außerhalb der EU ohne Standardvertragsklauseln, und der kostenlose
Endpunkt von BigDataCloud darf laut Fair-Use-Policy nicht vom Server aufgerufen werden.

Es gibt keinen Fallback-Anbieter. Scheitert Geoapify, wird das Adressfeld im Formular
editierbar/Pflicht; ein fehlender GPS-EXIF-Tag ist ein erwarteter Zustand (sofortige manuelle
Eingabe), kein Fehler. `reverseGeocode` (`src/lib/geocode/reverseGeocode.ts`) bleibt
providerbasiert, damit ein weiterer Anbieter ohne Umbau ergänzt werden kann.

`/api/geocode` liefert eine strukturierte `GeocodeAddress` (`street`/`houseNumber`/`postcode`/
`city`, `src/lib/geocode/geocodeAddress.ts`) statt eines fertigen String-Feldes — das Formular
hat dafür eigene Felder für Straße, Hausnummer, PLZ und Ort statt eines einzelnen
Freitextfeldes (`Tatort-Adresse`), damit die Bußgeldstelle die Angaben eindeutig zuordnen kann.
`src/lib/geocode/formatAddress.ts` fügt die vier Felder dort wieder zu einer Zeile zusammen, wo
nur Anzeige-/Fließtext gebraucht wird (E-Mail-Text, lokale Historie). `houseNumber` ist bewusst
optional (Formular wie Provider) — nicht jeder Verstoßort lässt sich einer exakten Hausnummer
zuordnen.

Der kostenlose Tarif von Geoapify verlangt einen sichtbaren Link „Powered by Geoapify“ plus
OSM-Hinweis — umgesetzt im global eingebundenen `Footer.svelte`, dadurch auf jeder Route.

Zusätzlich zum Reverse-Geocoding gibt es einen **Autocomplete**-Proxy
(`src/routes/api/geocode/autocomplete/+server.ts`, `src/lib/geocode/autocomplete.ts`) für die
Adressvorschlagsliste während des Tippens ("Deine Angaben" und Tatort) — nutzt denselben
`GEOAPIFY_API_KEY`; bei Fehler kommt einfach eine leere Liste, kein Nutzer-blockierendes Ereignis. Anders als der bestehende
Reverse-Geocode-Proxy (der pro Formular nur einmal blockierend wartet) drosselt der
Autocomplete-Proxy **non-blocking**: Bei potenziell einem Call pro Tastendruck würde
blockierendes Warten Anfragen stauen und alte Antworten zeitversetzt gegen neuere Queries laufen
lassen. Beide Endpunkte teilen sich stattdessen ein gemeinsames Soft-Limit-Modul
(`src/lib/geocode/rateLimiter.ts`, 250 ms Mindestabstand pro Isolate), da Geoapifys Limit von
5 Anfragen pro Sekunde für beide gilt; Client-seitiges Debounce (~300ms) ist der wichtigste Hebel gegen Request-Flut.

Die Autocomplete-Suche ist zusätzlich per Geoapify-Filter `rect:` hart auf ein Rechteck begrenzt,
das alle Städte umschließt (`SEARCH_RECTANGLE` in `src/lib/geocode/autocomplete.ts`, berechnet aus
`City.autocompleteRectangle`). Ein Rechteck je Stadt geht nicht: Geoapify verknüpft mehrere Filter
per `|` mit UND und erlaubt je Filtertyp nur einen. Orte zwischen den Städten (z. B. Hürth,
Troisdorf) tauchen deshalb als Vorschlag auf; die PLZ-Prüfung des Formulars fängt sie ab (s.
„Städte“ unten).

Weil das Rechteck von Oldenburg bis Stuttgart reicht, füllen gleichnamige Straßen anderer Orte sonst
die fünf Plätze der Liste. Ist die Stadt schon bekannt, gewichtet die Suche sie deshalb per
`bias=rect:`: `findPreferredCityId` (`src/lib/geocode/findPreferredCityId.ts`) nimmt die Bußgeldstelle des
Fahrzeugs, sonst die Stadt der PLZ aus „Deine Angaben“. Der Client schickt nur die Stadt-id
(`city`), der Server prüft sie mit `findCityById`; eine unbekannte id sucht ohne Gewichtung. `bias`
sortiert nur, Adressen in Nachbarorten bleiben auffindbar. Eine Anfrage je Stadt scheidet aus, weil
sie das Kontingent (3.000 pro Tag, 5 pro Sekunde) vervielfacht.

`parseExif` (`src/lib/exif/parseExif.ts`) nutzt **`exifreader`**, nicht `exifr`: `exifr` hat
einen fest einprogrammierten Größen-Sanity-Check für die `ftyp`-Box von HEIC-Dateien, den neuere
iPhones (mehr "compatible brands" wegen HDR-Gain-Map, siehe Abschnitt zu HEIC unten)
überschreiten — `exifr.parse` liefert dann kommentarlos ein leeres Ergebnis zurück (kein Fehler,
kein Wurf), wodurch Datum/Uhrzeit/Adresse im Formular unbefüllt bleiben. `exifreader` ist davon
nicht betroffen und wird aktiv gegen aktuelle Apple-Dateiformate getestet. API-mäßig arbeitet
`parseExif` mit dem `expanded: true`-Output (`tags.gps.Latitude`/`Longitude`,
`tags.exif.DateTimeOriginal.description`) statt Rohbytes zu parsen.

### Lokale Historie in IndexedDB, kein Server-Storage

Versendete Anzeigen werden clientseitig über `idb` (`src/lib/history/db.ts`) in IndexedDB
gespeichert — Nachschlage-Komfort, keine dauerhafte Beweisquelle (das ist die abgeschickte
E-Mail selbst). iOS kann diesen Storage nach längerer Inaktivität evictieren. Es wird nur ein
komprimiertes Foto-Thumbnail gespeichert, nie das Originalfoto. Das Nutzerprofil (Name,
Adresse, E-Mail) liegt separat im Store `profile` derselben IndexedDB
(`src/lib/profile/profileStore.svelte.ts`), damit es beim nächsten Öffnen sofort vorausgefüllt ist.

### Historie speichert den vollständigen Vorfall

`HistoryEntry.incident` (optional) hält zum Versandzeitpunkt alle Angaben zum Vorfall fest: die
Stadt, an deren Bußgeldstelle die Anzeige ging (`cityId`, Pflichtfeld), Tatzeit (`timeMode`, `date`, `time`, `endTime`), strukturierten Ort
samt GPS des ersten Fotos, Kennzeichen (normalisiert), Fahrzeugart, Marke, Farbe, Verstöße,
Behinderung und gefährdete Personen (jeweils ids und Beschriftungen), Notizen,
`mentionPreviousReports` sowie Empfänger, Modus, Betreff und Mailtext der versendeten E-Mail.
Wozu: der Wiederholungshinweis (unten), ein Nachweis, was genau gesendet wurde, und ein späterer
Export. Den Mailtext erzeugt `submitVehicleReports` mit denselben Funktionen wie der Server
(`buildEmailTemplateInput` + `city.buildEmailBody` + `withAttachmentSpacing`). Die flachen Felder
bleiben für ältere Einträge und die bestehende Anzeige. Alles bleibt lokal; die
Sicherungsdatei (`backupSchema.ts`) validiert und überträgt das Feld, ältere Sicherungen ohne das
Feld bleiben gültig, und die Datenschutzerklärung nennt es.

Jeder Vorfall im Speicher hat eine `cityId`. Fehlt sie, erhält er `CITY_ID_OF_ENTRIES_WITHOUT_CITY`
(Köln, `src/lib/config/cities.ts`): Das IndexedDB-Upgrade auf Version 5 setzt sie bei allen
Vorfällen ohne Stadt, und der Import einer Sicherung ohne Stadt tut dasselbe (`BACKUP_VERSION`
bleibt 1). Eine leere `cityId` in einer Sicherung gilt wie eine fehlende; eine unbekannte Stadt (z. B. aus einer neueren App-Version) bleibt erhalten und lässt den Import nicht scheitern, die Historie zeigt sie mit festem Text (`describeHistoryCity`). Die Historie nennt
die Bußgeldstelle je Eintrag.

Scheitert die Zuordnung im Upgrade, bricht `db.ts` die Upgrade-Transaktion ab (ein
`InvalidStateError` beim Abbruch wird protokolliert statt unbehandelt zu bleiben) und `openDB`
lehnt ab. `getDb` hält eine gescheiterte Öffnung nicht im Cache, der nächste Zugriff versucht es
erneut. Die Historie-Seite zeigt den Fehler als „Die Historie konnte nicht geladen werden.“ mit
Button zum erneuten Laden.

### Wiederholungshinweis aus der lokalen Historie

Wird ein Fahrzeug erfasst, das bereits in der Historie steht (gleiches Kennzeichen und Land nach
`normalizeLicensePlate`, leeres Land = D; bei ausländischen Kennzeichen zählen Leerzeichen und
Bindestriche nicht, „AB 123“ = „AB-123“; kein Zeitfenster) und wurde die frühere Anzeige nicht im Demo-Modus versendet, zeigt `VehicleDetailsFieldset` unter dem Kennzeichen
die früheren Meldungen und eine Opt-in-Checkbox „Frühere Anzeigen in der Meldung erwähnen“.
Der Server nimmt höchstens `MAX_PREVIOUS_REPORTS_ACCEPTED` (50) frühere Meldungen an und behält
bei Überschreitung die neuesten.
Hintergrund: Bei Wiederholung kann die Behörde das Bußgeld nach § 17 Abs. 3 OWiG erhöhen, und die
Bußgeldstelle erkennt Wiederholungen bei Parkverstößen nicht zuverlässig selbst. Die Schätzung
rechnet bewusst keinen Aufschlag ein.

- **Keine Demo-Sendungen:** Demo-Sendungen gingen an den Melder selbst und zählen nicht. Einträge
  ohne gespeicherten Vorfall (`incident.email.mode`, ältere App-Versionen) speichern den Modus
  nicht und gelten als live versendet, damit die Historie aus der Zeit vor dem
  Wiederholungshinweis weiter zählt.
- **Alle Städte:** `findPreviousReports` filtert bewusst nicht nach Stadt. Eine frühere Meldung zum
  selben Fahrzeug gilt auch dann, wenn sie an die Bußgeldstelle einer anderen Stadt ging; der Absatz
  nennt frühere Meldungen aus allen Städten.
- **Quelle:** `src/lib/history/findPreviousReports.ts`. Die Historie wird einmal beim Öffnen des
  Formulars (und nach einem Versand) geladen und im Speicher gefiltert. Zeitpunkt je Meldung:
  `incident.date/time/endTime`; für Einträge ohne Vorfall die EXIF-Aufnahmezeit (`parseExif`) der gespeicherten Fotos,
  sonst der Versandtag („gemeldet am …“). EXIF wird nur für Treffer gelesen und je Eintrag einmal.
- **Nicht im Entwurf:** Gespeichert wird nur das Opt-in (`VehicleEntry.mentionPreviousReports`,
  fehlend = false). Die Meldungen selbst werden bei Vorschau und Versand frisch aus der Historie
  ermittelt, damit sie stimmen.
- **E-Mail:** `buildPreviousReportsParagraph` (`src/lib/email/previousReportsSection.ts`) fügt
  nach den Weiteren Angaben einen sachlichen Absatz ein, höchstens 10 Meldungen einzeln, der Rest
  als „sowie N weitere Male“. Vorschau und Versand nutzen dieselbe Template-Funktion.
- **Server:** Der Client schickt die Meldungen als JSON-Feld `previousReports`. Der Server
  vertraut ihnen nicht blind: `sanitizePreviousReports` prüft Datum, Uhrzeit und Quelle, kürzt den
  Ort auf eine Zeile mit 200 Zeichen und begrenzt auf 50 Einträge. Er kann die lokale Historie
  nicht prüfen; die Angaben sind wie alle Formularangaben Selbstauskunft des Melders.

### Abgleich per Datei statt Server/CloudKit

Der Anbieter soll keinen Server betreiben, der für Nutzerdaten verantwortlich ist. Historie und
Profil lassen sich deshalb als eine versionierte JSON-Datei sichern und auf einem anderen Gerät
wieder einlesen (Abschnitt „Sicherung & Abgleich“ auf `/historie`, `src/lib/backup/`).

- **Ladefehler:** Scheitert das Laden der Historie (z. B. IndexedDB im privaten Modus gesperrt),
  meldet die Seite das mit „Erneut versuchen“, statt bei „Historie wird geladen…“ stehen zu bleiben.
  „Sicherung & Abgleich“ bleibt dabei erreichbar, weil Wiederherstellen der Ausweg ist.
- **Darstellung:** Mit Einträgen in der Historie startet der Abschnitt zugeklappt (Disclosure über
  die Überschrift), damit die Liste im Vordergrund steht. Ohne Einträge ist er eine feste Box, weil
  Wiederherstellen dann der naheliegende nächste Schritt ist. Ein Import hält ihn offen, auch wenn
  er dadurch klappbar wird.
- **Format:** `{ format: 'blitz-knoellchen-backup', version: 1, exportedAt, profile?, history }`.
  Die Vorschaubilder stehen als Base64-Data-URL (mit MIME-Typ) in der Datei. Der Entwurf gehört
  bewusst nicht dazu: Er ist flüchtig (höchstens sieben Tage) und enthält die Originalfotos.
- **Teilen:** `navigator.share({ files })`, wenn `navigator.canShare({ files })` zutrifft (iOS:
  „In Dateien sichern“, z. B. iCloud Drive), sonst Download über `<a download>`. Ein Abbruch im
  Teilen-Menü löst keinen Download aus.
- **Import:** `parseBackup` validiert per Type-Guards, ohne Dependency. Ein einziger fehlerhafter
  Eintrag verwirft die ganze Datei, damit nie ein Teil einer beschädigten Sicherung landet.
  `mergeHistory` gleicht per id ab: Fehlende ids kommen ohne Rückfrage hinzu, bekannte ids mit
  gleichem Inhalt werden übersprungen. Der Inhaltsvergleich (`compareHistoryEntries.ts`) behandelt
  fehlende und leere Felder sowie eine leere Stadt wie die Standardstadt als gleich und vergleicht
  Vorschaubilder byteweise. Weicht eine bekannte id ab, oder hat eine neue id denselben Vorfall
  (Kennzeichen per `plateIdentityKey`, Tatdatum, Tatzeit) wie ein lokaler Eintrag, zeigt
  `BackupConflictDialog` die Abweichungen und fragt pro Meldung: App-Stand behalten oder Stand der
  Sicherung übernehmen bzw. Dublette weglassen oder beide behalten. Standard ist jeweils die
  Wahl, bei der nichts verloren geht und nichts doppelt hinzukommt. Abbrechen schreibt nichts,
  auch keine neuen Einträge und kein Profil. `buildWritePlan` (`applyHistoryMerge.ts`) setzt die
  Entscheidungen um; ersetzt wird per `addEntry` (`put`). Einträge älterer Versionen ohne Vorfall
  gelten nie als Dublette. Lokal gelöschte Meldungen kommen beim Einspielen einer älteren
  Sicherung zurück, weil es keine Lösch-Markierungen gibt.
  Weil „Wiederherstellen“ während des Abgleichs gesperrt ist, setzt `returnFocusToRestoreButton`
  den Fokus nach dem letzten Dialog (Abgleich, ggf. Profil) zurück auf den Button.
  Das Profil wird nur automatisch übernommen, wenn lokal keines existiert; weicht es ab, fragt ein
  `ConfirmDialog`. Validiert werden u. a. Bußgeld-Schätzung (`min <= max`) und Vorschaubilder
  (nur `data:image/…`); Dateien über `MAX_BACKUP_FILE_SIZE_BYTES` (25 MB, die Meldung nennt das Limit) werden vor dem Lesen
  abgelehnt. Das Einspielen ist nicht atomar: Scheitert ein Schreibzugriff, bleiben bereits
  geschriebene Einträge, die Liste lädt neu, und die Meldung nennt den Teilerfolg. Scheitern
  erst danach das Neuladen der Liste oder der Profilschritt, nennt eine eigene Meldung genau das,
  statt die Sicherung als unvollständig eingespielt zu melden.
- **Alternativen:** Ein eigener Sync-Server oder CloudKit scheiden aus: Beide machen den Anbieter
  zum Verantwortlichen für personenbezogene Daten und Fotos und brächten Konten, Betrieb oder
  eine Plattformbindung mit sich.
- **Nachteil:** Der Abgleich ist manuell und kein Echtzeit-Sync. Die Datei enthält personenbezogene
  Daten und Fotos unverschlüsselt und liegt in der Verantwortung des Nutzers (Hinweis in der UI,
  der FAQ und der Datenschutzerklärung).

### Bildkompression über native Canvas API

Vor dem Versand wird das Foto über `HTMLCanvasElement`/`toBlob` verkleinert
(`src/lib/image/compress.ts`) — bewusst ohne zusätzliche Dependency, da Web-Standard-APIs
ausreichen. Kleine Fotos halten den Brevo-Body klein: Base64 und `JSON.stringify` kosten
CPU-Zeit, und Cloudflare Workers Free erlaubt 10 ms CPU pro Anfrage.

### PWA über `@vite-pwa/sveltekit`

Manifest und Service Worker laufen über das offizielle Vite/SvelteKit-PWA-Modul statt über
handgeschriebene Konfiguration (`vite.config.ts`). Seit Version 2 umhüllt `withPwa(kitOptions,
pwaOptions)` die SvelteKit-Konfiguration und ruft `sveltekit()` selbst auf; die Workbox-Optionen
stehen unter `generateSW`. iOS/Safari kennt kein `beforeinstallprompt` — bei Erkennung
(`src/lib/pwa/isIosSafari.ts`) zeigt `IosInstallBanner.svelte` einen dezenten, dismissable
Hinweis ("Teilen → Zum Home-Bildschirm") statt eines Modals.

Die Strategie ist bewusst simpel gehalten:

- **Registrierung** in `src/hooks.client.ts` (`registerSW` aus `virtual:pwa-register`). Eine
  HTML-Einbindung greift nicht, weil SvelteKit die Seiten selbst rendert. Eine neue Version wird
  im Hintergrund aktiv, die offene Seite lädt aber nicht automatisch neu (`onNeedReload` leer):
  Ein Reload mitten im Ausfüllen kostete Eingaben. Sichtbar wird die neue Version beim nächsten
  Öffnen oder per Pull-to-Refresh (`src/lib/pwa/reloadLatest.ts`).
- **Precache nur für Assets** (JS, CSS, Icons, Manifest). Seiten kommen immer vom Server
  (`navigateFallback: null`): Sie werden serverseitig mit Server-Daten und CSP-Nonce pro Antwort
  gerendert und liegen nie im Precache. Offline lädt die App deshalb nicht; Absenden braucht
  ohnehin Netz.
- **`/api/*` ist `NetworkOnly`** (Geocoding/Send dürfen nie gecacht werden). Die Regel ist eine
  Pfadprüfung statt einer RegExp, weil Workbox eine RegExp gegen die volle URL prüft.
- **Größenlimit 512 KiB** (`maximumFileSizeToCacheInBytes`, `throwMaximumFileSizeToCacheInBytes:
false`): Größere Dateien, vor allem der `heic-to`-Chunk (mehrere MB durch die gebündelte
  `libheif`-WASM), bleiben ohne Build-Abbruch außerhalb des Precache. SvelteKit hasht
  Chunk-Dateinamen ohne lesbaren Namensanteil, daher Größen- statt Glob-Filterung.
- Eigene `globPatterns` brauchen das Präfix `client/`, sonst ergänzt das Plugin ein eigenes
  Muster und jede Datei steht doppelt im Precache. `globStrict: false`, weil das Plugin immer ein
  Muster für vorgerenderte Seiten ergänzt und die App keine hat.

### Hosting auf Cloudflare Workers

Die App läuft als Cloudflare Worker (`@sveltejs/adapter-cloudflare`, Konfiguration in
`wrangler.jsonc`) unter `blitz-knoellchen.appool.de`. Grund ist die Auftragsverarbeitung: Für den
Free-Tarif bindet Cloudflare seinen DPA in das Self-Serve Subscription Agreement ein. Bei Vercel
gilt der DPA nur für Pro und Enterprise.

- **Laufzeit workerd, nicht Node.** Die Node-Version aus `.nvmrc` gilt nur für den Build. Ab
  `compatibility_date` 2026-08-04 ist `nodejs_compat` Standard; der Code nutzt trotzdem
  Web-APIs (`Uint8Array.prototype.toBase64()` statt `Buffer`).
- **Umgebungsvariablen zur Laufzeit.** Keine Variable trägt `static: true`: Secrets stünden sonst
  im Worker-Bundle. Auf Cloudflare kommen sie aus den Variablen und Secrets des Workers, lokal aus
  `.env` oder `.dev.vars`.
- **Rate-Limits über das Rate Limiting Binding** (`ratelimits` in `wrangler.jsonc`,
  `src/lib/server/rateLimiters.ts`): `/api/send` 10, Geocoding 30 Anfragen pro Minute und IP. Das
  Binding kennt nur Fenster von 10 oder 60 Sekunden und zählt pro Standort ungefähr. Ein Zähler
  im Speicher gälte nur pro Isolate. Er dient deshalb nur als Ersatz für E2E-Tests
  (`SEND_LIMIT_PER_MINUTE`) und für Umgebungen ohne Binding.
- **Wrangler-Konfiguration erzeugt der Adapter.** `wrangler.jsonc` enthält weder `main` noch
  `assets`; der Adapter setzt beides und bricht ab, wenn `main` auf `.svelte-kit/cloudflare`
  zeigt. Der Build schreibt Client-Dateien nach `.svelte-kit/cloudflare/client`, den Worker samt
  vollständiger Konfiguration nach `.svelte-kit/cloudflare/worker/wrangler.json` und einen
  Verweis darauf nach `.wrangler/deploy/config.json`. `wrangler dev` und `wrangler deploy` folgen
  diesem Verweis, lesen `.env`/`.dev.vars` aber weiterhin aus dem Projektroot. Änderungen an
  `wrangler.jsonc` wirken deshalb erst nach einem neuen Build.
- **`npm run preview` ist `wrangler dev`.** `vite preview` führt den Server in Node aus und kann
  `cloudflare:workers` nicht laden. Die E2E-Tests laufen deshalb gegen den gebauten Worker in
  workerd.
- **CPU-Limit 10 ms pro Anfrage (Free), bewusst in Kauf genommen.** `/api/send` braucht mit drei
  Fotos in normaler Größe rund 27 ms CPU (gemessen per `wrangler tail`), weil Request-Annahme,
  Base64 und der Upload zu Brevo mit der Bytezahl wachsen. Cloudflare duldet gelegentliche
  Überschreitungen; bricht eine Anfrage doch mit Fehler 1102 ab, zeigt die App einen Fehler und der
  Entwurf bleibt lokal erhalten. Tauchen in den Workers Logs regelmäßig `exceededCpu`-Einträge
  auf, ist Workers Paid (5 USD/Monat, 30 s CPU) der Ausweg, ohne Codeänderung.
- **Indexierung:** Nur `SITE_ORIGIN` ist indexierbar (`applyIndexingPolicy`). `*.workers.dev`,
  Preview-URLs und `localhost` bekommen `X-Robots-Tag: noindex`, ohne eigene Umgebungsvariable.

### Keine Reichweitenmessung

Die App misst keine Seitenaufrufe. Eine Reichweitenmessung wäre ein weiterer Dienstleister in
der Datenschutzerklärung, ohne dass die Zahlen eine Entscheidung tragen. Die automatische
Web-Analytics-Injektion von Cloudflare bleibt für die Zone ausgeschaltet.

### Branding-Assets über `@vite-pwa/assets-generator` statt eigenem Skript

Icons/Favicons wurden ursprünglich über ein eigenes Skript (`scripts/generate-icons.mjs`)
erzeugt; das ist entfallen. Stattdessen erzeugt `@vite-pwa/assets-generator` alle benötigten
Icon-Größen und Favicons zur Build-Zeit aus einer einzigen SVG-Quelle (`static/app-icon.svg`) —
eine Quelle statt mehrerer manuell gepflegter PNG-Exporte. Bild und Preset stehen in
`pwa-assets.config.ts`. Zwei Stellen lesen die Datei: Das Script `prebuild` ruft vor jedem
`npm run build` die CLI `pwa-assets-generator` auf, die die PNGs und `favicon.ico` nach `static/`
schreibt (in `.gitignore`, nicht eingecheckt). Die `pwaAssets`-Option von `withPwa`
(`vite.config.ts`, `config: true`) setzt daraus die Icons ins Manifest und die `<link>`s in den
`<head>`. Der Umweg über die CLI ist nötig, weil `withPwa` aus `@vite-pwa/sveltekit` 2.0.4 die
Bilder beim Build nicht selbst erzeugt. Ein direkter Aufruf von `vite build` überspringt
`prebuild`; das Plugin `requireGeneratedPwaAssets` in `vite.config.ts` bricht den Build dann ab,
statt ihn mit fehlenden Icons durchlaufen zu lassen. Die erwarteten Dateinamen leitet
`src/lib/pwa/listGeneratedPwaAssets.ts` aus dem Preset ab. `e2e/pwa-icons.e2e.ts` prüft, dass
jedes verlinkte Icon ausgeliefert wird.
`static/app-icon.svg` muss direkt in `static/` liegen (SvelteKits Pendant zu Vites
`publicDir`), nicht in einem Unterordner, da die generierten Dateinamen (`pwa-*.png`,
`favicon.ico`, …) root-relativ ins Manifest geschrieben werden.

Es kommt ein eigenes `preset` statt des `minimal-2023`-Defaults zum Einsatz: Das Icon ist
bereits ein randloses, quadratisches Vollbild-Motiv mit eigenem Innenabstand, das
Standard-Padding (30 % + weißer Hintergrund für maskable/apple) würde es zusätzlich verkleinern
und einen sichtbaren weißen Rand einfügen.

Die Logo-/Wortmarken-Komponenten (`src/lib/components/branding/BrandIcon.svelte`,
`LogoLockup.svelte`, `Wordmark.svelte`) nutzen die bestehende Primary-Farbe der App statt eines
eigenen Markenrots — ein eigenes Markenrot wurde testweise eingeführt und wieder verworfen, um
konsistent mit der bestehenden `oklch()`-Token-Konvention (s. u., Coding-Konventionen) zu
bleiben.

### Link-Vorschau über Open Graph mit versioniertem PNG

Messenger und soziale Netzwerke bauen die Vorschau geteilter Links aus den `og:*`- und
`twitter:*`-Tags in `src/routes/+layout.svelte`. Crawler brauchen absolute URLs. Sie entstehen
aus der festen Origin `SITE_ORIGIN` (`src/lib/site.ts`, `https://blitz-knoellchen.appool.de`)
und dem Pfad (`buildPageMetadata` in `src/lib/seo/pageMetadata.ts`), nicht mehr aus
`page.url.origin`. Begründung: Mit der Origin der Anfrage zeigten `og:url` und `canonical` auf
den jeweiligen Aufrufhost, also auch auf Preview-Deployments und alte Hostnamen;
Suchmaschinen und Messenger sähen mehrere gleichwertige Adressen. Mit fester Origin bleibt die
Produktionsdomain die einzige kanonische Adresse. Dazu kommen ein `<link rel="canonical">`,
JSON-LD (`WebApplication`, `src/lib/seo/structuredData.ts`) und `/sitemap.xml` (vorgerendert,
`src/lib/seo/sitemap.ts`). Der JSON-LD-Block ist ein Datenblock, `script-src` der CSP gilt für
ihn nicht; er braucht weder Nonce noch Hash. `<` wird maskiert, damit kein `</script>` ausbricht.
Das Impressum liegt zentral auf `https://appool.de/impressum` (`/impressum` leitet per 301
dorthin). `og:image` muss ein
Rasterbild sein (SVG zeigen die meisten Messenger nicht), deshalb erzeugt
`npm run og-image` einmalig `static/og-image.png` (1200×630) mit Playwright aus App-Icon,
Wortmarke und Claim. Das PNG ist versioniert und muss nach Änderungen an Icon, Wortmarke oder
Claim neu erzeugt werden. Es ist aus dem Workbox-Precache ausgenommen (`globIgnores`), weil nur
Crawler es abrufen.

### HEIC/HEIF-Fotos werden client-seitig zu JPEG konvertiert

iPhones speichern Fotos standardmäßig als HEIC; `createImageBitmap` (für Vorschau/Kompression)
wird dafür nicht von allen Browsern unterstützt (Chrome/Firefox auf Desktop typischerweise
nicht). `src/lib/image/convertHeic.ts` erkennt HEIC/HEIF anhand MIME-Type oder Dateiendung
(`isHeicFile`) und konvertiert bei Bedarf per `heic-to` zu JPEG, bevor `compressImage`
darauf zugreift. EXIF (Datum/GPS) wird bewusst **vor** der Konvertierung aus der Original-Datei
gelesen (`parseExif`), da die Konvertierung Metadaten verwirft. `heic-to` (Nachfolger von
`heic2any`, das an neueren iPhone-HEIC-Dateien mit Apples HDR-Gain-Map mit
`heif_error_Invalid_input` scheiterte, da die von `heic2any` gebündelte `libheif`-WASM-Version
seit Jahren nicht aktualisiert wurde; `heic-to` zieht aktuelle `libheif`-Releases nach) wird
per dynamic `import()` nur bei tatsächlicher HEIC-Auswahl geladen und ist deshalb vom
Service-Worker-Precache ausgeschlossen (s. o.), um die App-Shell klein zu halten.

Da sowohl die HEIC-Konvertierung als auch die anschließende Canvas-Kompression
(`compressImage`) das Bild neu encodieren und dabei jedes EXIF-Segment verwerfen, wird das per
`parseExif` gelesene Datum/GPS über `src/lib/image/embedExif.ts` (`piexifjs`) nach der
Kompression wieder in die finale JPEG-Datei eingebettet — nicht nur für HEIC-Importe, sondern
für jedes Foto, da `compressImage` unabhängig vom Ursprungsformat immer durchlaufen wird. So
lässt sich Datum/Ort auch direkt aus dem versendeten Beweisfoto prüfen, nicht nur aus dem
E-Mail-Text. Schlägt das Einbetten fehl, wird das unveränderte komprimierte Foto verschickt
(fail-open) — die Angaben stehen ohnehin im E-Mail-Text.

Zwei Folgen der Content-Security-Policy: `heic-to/csp` startet seinen Worker über eine
`blob:`-URL, deshalb erlaubt `worker-src` neben `'self'` auch `blob:`. Und `embedExif.ts`
dekodiert die data:-URL von `piexifjs` von Hand statt per `fetch`, weil `connect-src` nur
`'self'` zulässt. `e2e/heic-upload.e2e.ts` lädt ein HEIC-Foto gegen den Production-Build hoch und
schlägt bei jedem CSP-Verstoß fehl.

### Mehrere Verstoßarten pro Anzeige

`incidentTypeIds` ist ein Array (Checkbox-Mehrfachauswahl statt Dropdown). Jede Verstoßart in
`src/lib/config/cities.ts` hat neben `label` (UI, kurze Liste) eine `description` (vollständiger
Satz für die E-Mail). `buildEmailBody` kombiniert bei mehreren gewählten Verstoßarten die
Labels zu einer Aufzählung ("Art des Verstoßes: X, Y") und die Beschreibungen zu einer
Stichpunktliste im Fließtext — so bleibt der Text auch bei mehreren gleichzeitig vorliegenden
Verstößen (z. B. Gehweg + Kreuzungsbereich) klar strukturiert.

`emailLabel` und `description` dürfen die Platzhalter `{verb}` und `{noun}` enthalten.
`applyTimeModeWording` (`src/lib/email/timeModeWording.ts`) ersetzt sie je nach gewählter
Zeitangabe: Halteverstoß → „hielt“/„Halten“, Parkverstoß → „parkte“/„Parken“. So bleibt der
E-Mail-Satz zur Auswahl „Halteverstoß“ bzw. „Parkverstoß“ stimmig.

Eine Verstoßart-id behält ihre Bedeutung, weil Entwürfe und Historie sie speichern; eine
präzisere Fassung bekommt eine neue id. So wurden `kreuzung` („Parken im Kreuzungsbereich“) und
`fussgaengerueberweg` („auf oder vor einem Fußgängerüberweg“) durch `kreuzung-davor`,
`fussgaengerueberweg-auf` und `fussgaengerueberweg-davor` ersetzt. Die alten ids stehen in
`LEGACY_INCIDENT_TYPES` mit unverändertem Text: Die Historie rekonstruiert damit weiter Bußgeld
(`KNOWN_INCIDENT_TYPES`), nichts wirft. Neue Meldungen kennen nur `INCIDENT_TYPES`: Beim
Fortsetzen eines Entwurfs entfernt `prepareVehiclesForResume` die alten und alle sonstigen nicht auswählbaren ids, der
Melder wählt neu (sonst wären sie unsichtbar und nicht abwählbar), und `api/send` lehnt sie mit 400
„Unbekannte Verstoßart.“ ab. Eine genaue TBNR lässt sich aus ihnen nicht ableiten.

Die Platzhalter tragen alle Verstoßarten, bei denen schon das Halten verboten ist (Gehweg,
Halteverbot, zweite Reihe, Feuerwehrzufahrt, Radweg, entgegen der Fahrtrichtung, Fußgängerüberweg); ihr Formular-Label lautet „Halten/Parken
…“. Parkverbot, Schwerbehinderten-Parkplatz, Kreuzung und Grundstücksein-/-ausfahrt
(§ 12 Abs. 3 Nr. 3 StVO) verbieten nur das Parken und
bleiben beim festen „parkte“. Sie tragen in der Konfiguration `parkingOnly: true`;
`validateVehicle` lehnt sie zusammen mit „Halteverstoß“ ab (Fehler am Zeitmodus, auch
serverseitig mit 400), weil kurzes Halten dort erlaubt ist und die Anzeige sonst keine Grundlage
hätte. Die Freitexte „Weitere Angaben“ und „Weitere Angaben zu gefährdeten Personen“ sind auf
2000 Zeichen begrenzt (`MAX_FREE_TEXT_LENGTH`).

„Halten/Parken, das andere behindert“ (§ 1 Abs. 2 StVO, `obstructionFallback` in `cities.ts`) ist
ein Auffangtatbestand. Er tritt hinter jeden spezielleren Verstoß zurück, der eine eigene
Behinderungsstufe hat. Sobald so ein Verstoß gewählt ist, wählt `VehicleBlock` die Option ab, sagt
das per `role="status"` an und sperrt sie (`disabledReasons` von `CheckboxGroupFieldset`, mit
`aria-disabled`, damit sie fokussierbar bleibt). Darunter steht der Grund in einem kurzen Satz. Die
Behinderung selbst gehört dann unter „Ausmaß der Behinderung“. Neben Verstößen ohne
Behinderungsstufe (Schwerbehinderten-Parkplatz, Parkscheibe) bleibt die Option wählbar. Die Regel
steckt in `src/lib/fines/obstructionFallback.ts`. Auch `prepareVehiclesForResume` wendet sie an,
damit ein Entwurf die gesperrte Option nicht gewählt ins Formular trägt.

Zwei weitere, optionale Abschnitte ergänzen die E-Mail. „Ausmaß der Behinderung“ ist eine
Stichpunktliste vollständiger Sätze, „Gefährdete Personen“ ein Satz („Durch das Fahrzeug wurden
insbesondere X, Y und Z gefährdet bzw. behindert.“) mit verpflichtender Freitextnotiz. Die Auswahl
kommt aus `src/lib/config/impactOptions.ts` (`IMPAIRMENT_OPTIONS`, `ENDANGERED_PERSON_OPTIONS`,
je `label` für die Checkbox und `emailText` für die E-Mail); `joinGermanList` verbindet die
Aufzählung mit „und“. Ohne Auswahl entfällt der Abschnitt vollständig.

Die Gruppe „Gefährdete Personen“ startet zugeklappt (`initiallyCollapsed`), weil sie selten
zutrifft. Aufgeklappt steht darin in Rot `ENDANGERMENT_NOTICE` (Prop `notice` von
`CheckboxGroupFieldset`). Der Bußgeldkatalog erhöht den Satz nur bei einer konkreten
Gefährdung durch das angezeigte Fahrzeug. Dass eine Personengruppe anwesend war oder das Queren
erschwert wurde, gilt als Behinderung. Dafür gibt es eigene Optionen in `IMPAIRMENT_OPTIONS`, z. B.
`queren-kinder-erschwert`. Die konkrete Situation gehört in die Freitextnotiz.

Die Freitextnotiz steht als letzte Zeile in der Gruppe (Snippet `footer` von
`CheckboxGroupFieldset`). Ohne angehakte Personengruppe ist sie sichtbar, aber gesperrt, mit dem
Hinweis „Erst eine Personengruppe auswählen“. Sobald eine Gruppe angehakt ist, ist sie Pflicht
(„Bitte beschreibe kurz, wer gefährdet wurde.“): Eine Gefährdung erhöht den Regelsatz, und die
Bußgeldstelle erkennt sie nur mit einer konkreten Schilderung an. Wer alle Gruppen wieder abwählt,
verliert den Text nicht; er bleibt im Feld und im Entwurf, wird aber weder validiert noch
gesendet noch in der Historie gespeichert. Diese Regel steckt in `effectiveEndangeredPersonsNote`
(`src/lib/validation/formSchema.ts`), die `sendFormData`, `buildEmailTemplateInput` und
`buildHistoryEntry` gemeinsam nutzen; `validateVehicleFields` prüft die Notiz nur mit Auswahl,
serverseitig ebenso (400 ohne Notiz).

Alle drei Checkbox-Gruppen (Verstöße, Ausmaß der Behinderung, gefährdete Personen) zeigen vor
jedem Label ein Icon, damit sich die langen Listen schneller überfliegen lassen. Die Zuordnung
id → Icon liegt getrennt von den Auswahllisten in `src/lib/config/incidentTypeIcons.ts` und
`src/lib/config/impactOptionIcons.ts`, weil `cities.ts` und `impactOptions.ts` auch serverseitig im
E-Mail-Pfad laufen und dort keine Svelte-Komponenten brauchen. Ein `OptionIcon`
(`src/lib/config/optionIcon.ts`) ist ein amtliches Verkehrszeichen (SVG unter `static/signs`,
lokal gehostet), ein Emoji oder ein Lucide-Icon, in dieser Rangfolge: Verkehrszeichen dort, wo ein
einzelnes Schild den Ort des Verstoßes eindeutig zeigt (Zeichen 237, 239, 283, 286, 350), sonst ein
Emoji, und Lucide nur, wo es kein passendes Emoji gibt (Kreuzungsbereich). Alle Icons stehen in einer
Spalte fester Breite, damit die Labels bündig bleiben. Die Icons
sind `aria-hidden`; der zugängliche Name der Checkbox bleibt der Label-Text.

### Entwurf: sofort speichern beim Verlassen, Fortsetzen-Banner, eigener Foto-Store

**Kontext.** Wer mitten im Ausfüllen den Tab wechselt oder die PWA schließt, soll nichts verlieren.
Ein Entwurf mit vielen Fotos ist groß, und ein still wiederhergestellter Entwurf überrascht, wenn
er Tage alt ist oder aus einem früheren Vorgang stammt.

**Entscheidung.**

- `createDraftAutosave` (`src/lib/history/draftAutosave.ts`) entprellt das Speichern (800 ms),
  führt Schreibvorgänge nacheinander aus und kann den vorgemerkten Stand sofort schreiben
  (`flush`). `ReportForm.svelte` ruft `flush` bei `pagehide` und bei `visibilitychange` auf
  `hidden` auf und beim Verlassen der Seite (z. B. Wechsel zur Historie).
- Der Entwurf speichert neben Fahrzeugen und Fotos den Ansichtszustand (zugeklappte Karten,
  Scrollposition, Adress-Hinweise). Die Fotos (samt Originalen verpixelter Fotos) liegen in
  einem eigenen Store `draftPhotos`; ein Speichern schreibt nur die Metadaten neu und legt die
  Blobs unbekannter Fotos an
  (`src/lib/history/db.ts`, Schema und Validierung in `src/lib/history/draftSchema.ts`).
- Beim Öffnen wird ein vorhandener Entwurf nicht still wiederhergestellt: `DraftResumeBanner.svelte`
  fragt „Fortsetzen oder Verwerfen“. Bis zur Entscheidung ist der Autosave ausgeschaltet, und
  Absenden ist gesperrt, damit nichts den gespeicherten Entwurf überschreibt oder löscht.
  „Verwerfen“ löscht Fotos und fragt deshalb über `ConfirmDialog` nach.
- Aufbewahrung höchstens sieben Tage (`DRAFT_MAX_AGE_MS`): Ein nie abgesendeter Entwurf soll nicht
  unbegrenzt als Datenschutz-Altlast in der IndexedDB liegen.

**Konsequenzen.**

- `pagehide` ist nur Best-Effort: Chromium bricht IndexedDB-Schreibvorgänge beim Beenden des
  Renderers ab (in Playwright selbst ein reiner `put` aus `pagehide`). `visibilitychange` auf
  `hidden` läuft, solange die Seite noch lebt, und ist vor allem auf iOS verlässlicher. Der
  Debounce bleibt die Grundabsicherung; im ungünstigsten Fall gehen die letzten Änderungen
  seit dem letzten Debounce-Schreibvorgang verloren. `e2e/draft-persistence.e2e.ts` prüft deshalb
  den `visibilitychange`-Pfad, nicht das Schließen des Tabs.
- Zwei Tabs teilen sich einen Entwurfsschlüssel: Der zuletzt schreibende Tab gewinnt.
- Der Hinweis kostet einen Klick bei jedem Öffnen mit Entwurf; dafür gibt es keine
  unerwartet wiederhergestellten Altstände.

### Fotos: Pool ohne Obergrenze, höchstens drei pro Fahrzeug

Der Foto-Pool nimmt beliebig viele Fotos auf (`processPhotoQueue.ts` verarbeitet sie nacheinander
mit Fortschrittsanzeige, ein gescheitertes Foto bricht die übrigen nicht ab). Pro Fahrzeug gelten
höchstens drei Fotos (`MAX_PHOTOS_PER_VEHICLE` in `formSchema.ts`): Jedes Fahrzeug geht als
eigener POST an `/api/send`. Die Grenze schont das CPU-Budget des Workers (10 ms pro Anfrage
im Free-Tarif), Brevos Anhangsgrenze und Mobilnetze. Die Fotos werden vorher komprimiert. Automatisch zugeordnet wird nur das Foto,
das das erste Fahrzeug anlegt (`addPhotoEntry` in `ReportForm.svelte`, solange es noch kein Fahrzeug
gibt). Alle weiteren Fotos bleiben im Pool, auch beim Mehrfach-Upload und auch wenn ein Fahrzeug
noch leer ist: Mehrere Fotos können mehrere Fälle sein, und nur der Nutzer weiß, welches Foto zu
welchem Fahrzeug gehört. Eine automatische Zuordnung erzeugte sonst leicht falsche Anzeigen. Der
Pool kennzeichnet solche Fotos als „nicht zugeordnet“ und nennt unter dem Grid ihre Zahl samt dem
Hinweis, dass sie nicht mitgesendet werden. Die Ansage nach dem Verarbeiten (`role="status"`)
nennt denselben Hinweis, damit ihn auch Bildschirmleser-Nutzer hören.

### Hausnummer bei der eigenen Adresse: Pflicht, mit Straße zusammengelegt

Die eigene Adresse des Anzeigenden ("Deine Angaben") muss laut Bußgeldstelle immer
vollständig/zustellbar sein — anders als beim Tatort (dort bleibt die Hausnummer bewusst
optional und ein separates Feld, s. o.: nicht jeder Verstoßort lässt sich einer exakten
Hausnummer zuordnen). Statt eines eigenen Pflichtfelds wird die Hausnummer Teil des
Straße-Freitextfelds (`addressStreet`, z. B. "Musterstraße 12") und per Regex
(`HOUSE_NUMBER_SUFFIX_PATTERN` in `src/lib/validation/formSchema.ts`: endet auf eine Zahl,
optional gefolgt von einem Buchstaben) statt eines vollständigen Adress-Parsers validiert — für
die reine "ist eine Hausnummer angegeben"-Prüfung reicht das, ein echter Parser wäre
Overengineering für diesen einen Anwendungsfall.

### Vorgaben aus dem Original-Meldeformular der Stadt Köln (FAQ-Kandidaten)

Beim Abgleich mit dem Original-Formular der Bußgeldstelle Köln sind mehrere Vorgaben
aufgefallen, die nicht offensichtlich aus dem Code hervorgehen. Als Rohtext für eine spätere
eigene FAQ-Seite festgehalten — **Stand 11.09.2026, kann sich ändern, vor Produktivbetrieb
erneut mit der Stadt Köln abgleichen**:

- **Telefonnummer (optional):** Das Original-Formular bittet um eine Telefonnummer "für den
  Fall, dass wir kurzfristig Rückfragen haben ..., unter der Sie tagsüber zu erreichen sind."
  Mobil oder Festnetz, keine Formatvorgabe — daher `phone?: string` ohne Regex-Validierung (s.
  Coding-Konventionen, keine Validierung ohne echten Bedarf). Steht in `buildEmailBody.ts` unter
  „Angaben zu mir" als eigene Zeile nach Anschrift und E-Mail-Adresse, wenn vorhanden. Die
  E-Mail-Adresse ist Pflichtfeld und steht immer im Text: Der `Reply-To`-Header allein geht
  verloren, sobald die Anzeige ausgedruckt oder in ein Fachverfahren übernommen wird.
- **4-Minuten-Regel bei Parkverstößen:** "Der Tattag und die Tatzeit sind genau zu benennen. Für
  die Ahndung von Parkverstößen ist zwingend eine Mindestparkzeit von vier Minuten
  erforderlich. Halteverstöße können selbstverständlich nach wie vor mit Zeiten unter vier
  Minuten angegeben werden." Umgesetzt als explizite Nutzer-Auswahl "Halteverstoß" (Default,
  Einzelzeitpunkt) vs. "Parkverstoß" (Zeitraum von–bis, hart auf ≥ 4 Minuten validiert) in
  `VehicleBlock.svelte`/`validateVehicle` (`src/lib/validation/formSchema.ts`) — eine explizite
  Auswahl statt eine automatische Ableitung aus der Verstoßart, da die App sonst eine
  zusätzliche Halte-/Park-Klassifizierung pro `incidentTypeId` bräuchte.
- **Kennzeichen-Format:** "Aus verarbeitungstechnischen Gründen benötigen wir das Autokennzeichen
  in folgendem Format: H-VA1234. Dabei muss sich zwischen dem Kürzel für den
  Kennzeichenbezirk und der Buchstabenkombination ein Bindestrich befinden, zwischen Buchstaben-
  und Ziffernkombination darf kein weiteres Zeichen, auch kein Leerzeichen stehen." Die Eingabe
  bleibt tippfreundlich/flexibel; `normalizeLicensePlate()` (`src/lib/validation/formSchema.ts`)
  formt sie erst beim Versand/in der Historie ins kanonische Format um — kein
  Formatzwang beim Tippen selbst. Für den Mailtext geschieht das einmalig in
  `buildEmailTemplateInput`, damit der in der Historie gespeicherte Text dem versendeten
  entspricht.
- **Marke und Farbe:** "Bitte geben Sie die Farbe an. Hilfsweise gehen auch Beschreibungen wie
  hell, dunkel et cetera." Beide Angaben sind Pflichtfelder (`VehicleEntry.make`/`.color`);
  Die Marke startet leer und wird bewusst gewählt: `MakeCombobox.svelte` (ARIA-Combobox nach
  APG, ersetzt die `<datalist>`, die auf iOS Safari unzuverlässig ist) bietet Chips für die
  häufigsten Marken und „Unbekannt“ sowie eine per `filterVehicleMakes()` gefilterte
  Vorschlagsliste aus `src/lib/config/vehicleMakes.ts`; Freitext bleibt möglich. Farbe ist
  reiner Freitext ohne Formatvorgabe.
- **Fahrzeugart:** Das Original-Formular erwartet eine geschlossene Auswahl statt Freitext.
  Umgesetzt als feste Liste (`VEHICLE_TYPES` in `src/lib/config/vehicleTypes.ts`: PKW, LKW, LKW
  mit Anhänger, Motorrad, Bus, Anhänger ohne Zugfahrzeug, Sonstiges) — anders als bei Marke
  bewusst kein Freitext/keine Vorschlagsliste, da hier keine offene Auswahl erwartet wird.
- **Länderkennzeichen:** Pflichtfeld, Default `"D"` (weit überwiegender Regelfall bei in den
  unterstützten Städten gemeldeten Verstößen, bleibt aber editierbar für ausländische Kennzeichen).

### Live-Modus als Standard, Demo-Modus pro Session über das Header-Badge

Die App startet ohne Rückfrage im **Live-Modus** (Anzeige geht an die Bußgeldstelle der Stadt des Tatorts). Wer
einen geteilten Link öffnet, soll direkt melden können, ohne erst einen Dialog wegzuklicken. Ein
Klick auf das Modus-Badge im Header (`PageHeader.svelte`) ruft `appMode.requestChange()` auf und
öffnet den Auswahldialog (`src/lib/components/AppModeDialog.svelte`, global über
`src/routes/+layout.svelte` eingebunden). Dort lässt sich in den **Demo-Modus** wechseln
(Anzeige geht nur an eine interne Test-Adresse, zum gefahrlosen Ausprobieren). Escape und
Backdrop-Klick schließen den Dialog, ohne den Modus zu ändern.

Ein Wechsel wird in `sessionStorage` gespeichert (`STORAGE_KEY` in `src/lib/appMode.svelte.ts`)
und gilt **pro Tab/Session**: Ein Reload behält die Wahl, ein neuer Tab startet wieder live.
Bewusst kein `localStorage`: Wer vor Wochen einmal Demo ausprobiert hat, soll nicht unbemerkt
ins Leere melden. Beim SSR ist der Modus immer `live`; ein gespeicherter Demo-Modus greift erst
nach dem Mount, das Badge wechselt dann kurz nach dem Laden. Bis dahin ist das Badge `disabled`
(`appMode.isRestored`), weil ein Klick vor der Hydration wirkungslos bliebe.

„Absenden“ versendet ohne weitere Bestätigung: Wer eine Anzeige ausfüllt und abschickt, tut das
bewusst. Den Live-Modus zeigt das Badge in Fehlerfarbe an.

Der gewählte Modus liegt als Client-Runen-Modul in `src/lib/appMode.svelte.ts` (`AppMode =
'demo' | 'live'`) und wird an zwei Stellen konsumiert: `PageHeader.svelte` zeigt ihn dauerhaft
als klickbares Badge neben dem Logo/Titel an (Live auffällig in Fehlerfarbe, da real
konsequenzenbehaftet), `ReportForm.svelte` leitet daraus die angezeigte
E-Mail-Vorschau-Adresse ab und schickt den Modus beim Absenden als `mode`-Feld im FormData an
`/api/send`. Der Server (`src/routes/api/send/+server.ts`) validiert `mode` gegen `'live'` und
fällt bei jedem anderen/fehlenden Wert **sicher auf `'demo'`** zurück — ein manipulierter oder
vergessener Client-Wert darf nie zu einem ungewollten Live-Versand führen.

Empfänger-seitig gibt es eine gemeinsame Demo-Adresse (`RECIPIENT_EMAIL_DEMO`) und je Stadt eine
Live-Adresse (`RECIPIENT_EMAIL_LIVE_KOELN`, `_BONN`, `_SIEGBURG`, `_OLDENBURG`, `_STUTTGART`;
`src/lib/config/cities.server.ts`, `getRecipientEmail(cityId, mode)`, `null` bei leerem Wert) — bewusst über Env-Vars
statt hartcodiert im Code, damit sich die Zieladressen ohne Deploy ändern lassen und alle
Empfänger-Adressen an einer Stelle konfigurierbar bleiben. Die offizielle Adresse der
Bußgeldstelle Köln für Fremdanzeigen ist laut
["Falsch geparktes Fahrzeug melden – Stadt Köln"](https://www.stadt-koeln.de/service/produkte/00449/index.html)
**`bussgeldstelle@stadt-koeln.de`** (Stand 2026-09-13, vor Produktivbetrieb erneut
gegenprüfen, s. auch FAQ-Rohtext-Abschnitt oben).

### Bußgeld-Schätzung aus der Konfiguration, ohne Gewähr

Jede Verstoßart trägt in `src/lib/config/cities.ts` (`INCIDENT_TYPES`, die einzige Quelle für alle
Städte, weil der Bußgeldkatalog bundeseinheitlich ist) ihre Regelsätze nach Bußgeldkatalog
(`fines`: Halten und Parken, je Grundbetrag, „mit Behinderung“ und „mit Gefährdung“) und zu jeder
Stufe die Tatbestandsnummer (`catalogNumbers`, TBNR aus dem bundeseinheitlichen
Tatbestandskatalog, Quelle weg.li/charges, Stand 22.08.2024). `pickFineTier` wählt die Stufe einmal
für Betrag und TBNR; die E-Mail nennt die TBNR je Verstoß („Art des Verstoßes: … (TBNR 141312)“).
Zeitstufen (z. B. „länger als 1 Stunde“) bildet die App nicht ab, sie nennt immer den Grund-,
Behinderungs- oder Gefährdungstatbestand. Die
reinen Funktionen in `src/lib/fines/` rechnen daraus die Schätzung je Fahrzeug:

- Mehrere Verstöße eines Fahrzeugs sind Tateinheit (§ 19 OWiG): Es zählt der höchste
  Einzelbetrag, nicht die Summe.
- Angaben zu Behinderung bzw. gefährdeten Personen heben das Maximum auf die nächste Stufe. Das
  Minimum bleibt der Grundbetrag, weil offen ist, ob die Behörde die Folge anerkennt.
- Der Katalog staffelt nicht nach Art der Behinderung oder Personengruppe; die Hinweise an den
  Checkboxen zeigen darum für alle Optionen dieselbe Aufschlag-Spanne.

Zum Bußgeld kommen Gebühren und Auslagen, getrennt ausgewiesen als grobe Rechnung
(`estimateFees.ts`, `formatFees.ts`, Konstanten in `PROCEEDING_COSTS` in `fineCatalog.ts`):

- Rechtsgrundlage ist § 107 OWiG: Gebühr 5 % der Geldbuße, mindestens 25 €, höchstens 7.500 €;
  Auslagen pauschal 3,50 € je Zustellung. Beides fällt nur beim Bußgeldbescheid an, also bei
  Geldbußen über 55 €; Verwarnungsgeld bis 55 € (§ 56 OWiG) ist gebührenfrei.
- Gerechnet wird in ganzen Cent. Die 5 % werden ganzzahlig kaufmännisch gerundet (halbe Cent
  nach oben). Bei Parkverstößen ergibt das praktisch immer 25 € + 3,50 € = 28,50 €.
- Die Kosten wachsen mit dem Bußgeld: Die untere Grenze der Spanne bekommt die niedrigsten, die
  obere die höchsten Kosten. Liegt nur die untere Grenze im gebührenfreien Bereich, zeigt die App
  z. B. „0–28,50 €“ mit Erklärung.
- Jede Anzeige ist ein eigenes Verfahren mit eigenem Bescheid; bei mehreren Fahrzeugen und in der
  Historie addieren sich Bußgeld, Gebühren und Auslagen je Bescheid.
- Annahmen: ein Bescheid mit einer Zustellung, Verfahren endet nicht vor Gericht. Nicht enthalten
  sind der Kostenbescheid an den Halter bei unbekanntem Fahrer (§ 25a StVG, 20 € zzgl. Auslagen),
  der Übergang eines unbezahlten Verwarnungsgelds in einen Bußgeldbescheid und Gerichtskosten;
  die FAQ nennt sie. Die Historie leitet die Gebühren aus dem gespeicherten `fineEstimate` ab,
  das Schema bleibt unverändert.

Die Historie speichert die Schätzung beim Versand (`HistoryEntry.fineEstimate`). Ältere Einträge
ohne Feld werden über die gespeicherten Labels rekonstruiert (ohne Zeitmodus mit dem Park-Satz)
oder bleiben ohne Schätzung. In die E-Mail an die Behörde fließt kein Betrag ein. Der Hinweis
„ohne Gewähr“ steht in der FAQ (`/faq#bussgeld`); das Impressum ist eine externe Seite.

### Zwei Bildansichten: einfacher Viewer und Kennzeichen-Lightbox

Fotos öffnen an zwei Stellen unterschiedlich. `PhotoViewer.svelte` ist die einfache Ansicht für
Foto-Pool, E-Mail-Vorschau und Historie: natives `<dialog>` (Top-Layer, liegt also über
`ConfirmDialog` und `VehiclePreviewDialog`), das Bild mobil in voller Viewport-Breite, ein
44-px-Schließen-Button rechts oben (mit Safe-Area), kein Zoom und kein Verschieben. Schließen per
Button, Escape oder Tippen auf den Hintergrund; der Fokus kehrt zum Vorschaubild zurück. Die
Lightbox im Vorfall (`PhotoLightbox.svelte`, aus `VehicleBlock.svelte`) bleibt bewusst getrennt:
Dort wird das Kennzeichen abgelesen und eingegeben, dafür braucht es Zoom und Verschieben samt
Kennzeichenfeld und „Aus Foto lesen“ (s. ADR „Kennzeichen lokal per OCR“). Wer nur ein Foto
ansehen will, soll nicht mit diesen Bedienelementen konfrontiert werden.

Öffnen und Schließen laufen als Shared-Element-Transition (FLIP): Das Foto wächst aus dem
angetippten Vorschaubild (`origin`) in die Endposition und schrumpft zurück
(`computeFlipTransform` in `src/lib/motion/flipTransform.ts`, rein und ohne Browser testbar).
Animiert werden nur `transform`, `clip-path` (beschneidet wie `object-fit: cover` des
Vorschaubilds) und `opacity` per Web Animations API; Öffnen dauert 280 ms mit ease-out, Schließen
200 ms. Fehlt das Ursprungselement oder ist es nicht sichtbar, blendet das Foto mit leichtem Scale
ein und aus. Bei `prefers-reduced-motion` entfällt die Animation. Die View Transitions API
(`document.startViewTransition`) ist bewusst nicht im Einsatz: Sie fotografiert die ganze Seite,
braucht einen synchron aktualisierten DOM-Zustand (unpassend zum asynchronen Dekodieren des
Bildes und zum Top-Layer-Dialog), und ein Fallback ohne die API wäre ohnehin nötig. Die
Web-Animations-Lösung ist plattformübergreifend gleich und unterbrechbar (laufende Animationen
werden beim Wechsel der Richtung abgebrochen).

### Kennzeichen lokal per OCR

**Ziel:** Das Kennzeichen aus einem Foto lesen, ohne dass das Bild das Gerät verlässt. Ein Treffer wird
nie still übernommen: Er landet im Kennzeichenfeld, bekommt den Fokus mit markiertem Text, und
eine Statusmeldung (`aria-live`) sagt „Kennzeichen erkannt, bitte prüfen“.

**Dependency-Begründung:** `tesseract.js` 7.0.0 (Apache-2.0, exakt gepinnt) mit
`@tesseract.js-data/eng` 1.0.0. Eine Web-Standard-API reicht nicht: `TextDetector`
(Shape Detection API) fehlt in Safari und Firefox, die App ist aber primär eine iPhone-PWA.
Das Install-Skript von `tesseract.js` (opencollective-Werbung) wird in `allowScripts` abgelehnt
(`"tesseract.js@7.0.0": false`); Installieren mit `--ignore-scripts`, dann
`npm install-scripts deny tesseract.js`.

**Einschränkungen:** Der Button „Aus Foto lesen“ erscheint nur bei Land „D“, „DE“ oder leer, weil der
Parser nur das deutsche Schema kennt. Offline (`navigator.onLine === false`) meldet die Leiste
vorab „Die Texterkennung braucht eine Internetverbindung.“, solange noch kein Worker geladen ist.
Der Start-Timeout wird nach dem Start abgeräumt.

**Bedienung:** Die Kennzeichen-Lightbox (`PhotoLightbox.svelte`) schmiegt sich an das Foto: Die
Bildfläche ist so hoch wie das eingepasste Foto plus die Hälfte des Rests bis zur vollen
verfügbaren Höhe (CSS mit `cqw` und dem Seitenverhältnis des geladenen Fotos), der Grund dahinter
ist in beiden Farbmodi dunkel (`--color-viewer-stage`). Auf dem Foto liegen oben rechts das X,
oben links die Position („2 / 3“), links und rechts die Blätter-Pfeile und unten in der Mitte eine
schwebende Leiste mit Zoom, „Verpixeln“, „Rückgängig“ und „Verpixelung entfernen“ (s. ADR
„Personen verpixeln“), einhändig mit dem Daumen erreichbar. Darunter folgt das Kennzeichenfeld
(`PlateLightboxFooter.svelte`, gebunden an `vehicle.licensePlate`) mit genau einem Button „Aus
Foto lesen“. Ein `ResizeObserver` misst die Einpassung neu, sobald sich die Bildfläche ändert. Der Button
liest **exakt den gerade sichtbaren Bildausschnitt** (Zoom und Verschieben). Es gibt keine
Rechteck-Auswahl: Zoom per Button bzw. Mausrad ersetzt sie und erfüllt WCAG 2.5.7 (Alternative
zu Ziehgesten) ohne zusätzliche Bedienlogik. Dieselbe Lightbox öffnet auch der Button „Aus Foto
lesen“ am Kennzeichenfeld des Formulars (`VehicleDetailsFieldset.svelte`), dann ohne Zoom (ganzes
Foto). Beim Lesen zeigt der Button „Liest …“ (`aria-busy`, deaktiviert). Ohne Treffer bleibt das
Feld unverändert, die Meldung rät zum Heranzoomen.

**Ablauf (reine Funktionen, ohne Rendering testbar):**

- `visibleImageRegion` rechnet Zoom/Verschiebung rückwärts auf den sichtbaren Pixelbereich des
  Fotos um (Schnitt mit der `object-contain`-Bildbox) und liefert zusätzlich den Anteil am
  Gesamtbild (`coverage`).
- `readPixels` (`pixelBuffers.ts`) liest den Bereich als RGBA-Bildpunkte (begrenzt auf die
  Bildgrenzen).
- `findPlateRectangles` sucht helle Flächen mit dem Seitenverhältnis eines Kennzeichens (2,8 bis
  6,5, Ideal 4,7), ausreichend gefüllt (Zeichen sind Löcher) und mindestens 40 Bildpunkte breit,
  bewertet nach Nähe zur Bildmitte. Neben der Otsu-Schwelle gelten zwei höhere Schwellen: Bei
  silbernem Lack unter Laternenlicht verschmilzt das Kennzeichen sonst mit dem Fahrzeug.
  Vollständig sichtbare Flächen kommen vor solchen am Bildrand; geprüft werden höchstens zwei.
- `isolatePlateCharacters` (Vorverarbeitung) vergrößert die Fläche bikubisch
  (`resizeGrayImage`, eigene Umsetzung statt Canvas, damit jeder Browser dasselbe Bild liefert)
  auf eine Ziel-Zeichenhöhe, binarisiert lokal adaptiv nach Sauvola (`binarizeSauvola`, gleicht
  ungleichmäßige Beleuchtung und Streulicht aus) und entfernt lange waagerechte und senkrechte
  Strecken (Rahmen, an dem Zeichen hängen). Übrig bleiben nur Flächen in Zeichenhöhe, die in
  Höhe und Lage zur Mehrheit passen; blauer Euro-Streifen, runde Plaketten (HU, Stadtsiegel),
  Händlerschriftzug und Schrauben werden weißer Grund. Als Euro-Streifen gilt nur kräftiges Blau:
  Blau übersteigt Rot um mindestens 20 und um mindestens 80 % des Blauwerts. In der blauen
  Dämmerung haben auch die dunklen Zeichen deutlich mehr Blau als Rot, aber nur einen Teil des
  Blauwerts; der Anteil hält sie als Zeichen. Ein blasser Euro-Streifen, den die Regel verfehlt,
  fällt in der Zeichenauswahl weg. Grenze: Liegt ein Lichthof direkt am Kennzeichen eines
  unscharfen Fotos, verschmilzt das Kennzeichen bei jeder Helligkeitsschwelle mit Lack oder
  Lichthof, und das Ergebnis bleibt leer. Ergebnis ist ein Schwarz-Weiß-Bild nur mit
  den Zeichen. Ist die Fläche links angeschnitten oder stößt ein Zeichen oben/unten an den
  Bildrand, gibt es kein Ergebnis (Zeichen könnten fehlen).
- `readPlateFromPhoto` liest dieses Bild als Einzelzeile (`SINGLE_LINE`) in drei Aufbereitungen
  (Zielhöhe 44/36/52 Bildpunkte mit unterschiedlichem Binarisierungsfenster) und entscheidet per
  Mehrheit (`decideByMajority`: mindestens zwei gleiche Lesungen, strikt vorn). Stehen zwei
  gleiche Lesungen fest, entfällt die dritte; meist genügen zwei Läufe. Ist die Fläche rechts
  angeschnitten, zählt eine Lesung nur mit vier Ziffern oder dem Abschluss E/H.
  Ohne Kennzeichenfläche oder ohne Mehrheit bleibt das Ergebnis `null`. Gemessen an einem
  echten Nachtfoto (Kennzeichen nach der Kompression rund 130 × 27 Bildpunkte, Schrift etwa
  18 Bildpunkte, Plaketten zwischen Unterscheidungszeichen und Buchstaben): Den ganzen
  Ausschnitt in Graustufen als Zeile bzw. verstreuten Text zu lesen, liefert bei Zoom 2 bis 5
  kein oder ein falsches Kennzeichen und erfindet auf Flächen ohne Kennzeichen (Pflaster,
  Fassade) Kennzeichen. Jede einzelne Aufbereitung liest bei manchen Ausschnitten falsch (z. B. „0“ als
  „G“ oder ein fehlendes Endzeichen), die Mehrheit war in allen Messungen richtig oder leer.
  Den ganzen Ausschnitt ohne Freistellung zu lesen, entfällt deshalb; zweizeilige Kennzeichen
  (Motorräder) erkennt die App damit nicht.
- `joinSymbolsByGap` fügt Leerzeichen an Wortanfängen, großen Lücken und Größensprüngen ein. Der
  blaue Euro-Streifen („D“) wird sonst mit dem Kennzeichen verschmolzen („3K-AB 1234“).
- `parsePlateFromOcr` ist ein strenger Parser: positionsabhängige Verwechslungskorrektur
  (O/0, I/1, B/8, S/5, Z/2, G/6, 4→A), höchstens zwei Korrekturen, höchstens zwei
  abgeschnittene Zeichen am Ende, mindestens ein echter Buchstabe, Ziffernblock beginnt nicht
  mit 0. Die Bewertung zieht Korrekturen (0,9) und abgeschnittene Zeichen (0,25) von der Länge
  ab. Ein „großzügiger“ Rückfallpfad existiert bewusst nicht: Er lieferte falsche
  Kennzeichen. Das Ergebnis läuft durch `normalizeLicensePlate` aus `formSchema.ts`.
- `plateRecognizer` kapselt den Worker (`createPlateRecognizerWith` mit injizierbarem
  `loadTesseract` für Tests). Whitelist `A–Z 0–9 Leerzeichen -`, `OEM.LSTM_ONLY`. Ein stiller
  Start-Fehler lässt `tesseract.js` hängen, daher gilt ein Timeout von 90 s und ein
  `errorHandler`; ein zu spät startender oder nach einem Fehler verbliebener Worker wird
  beendet.

**Assets und Bundle:** `tesseract.js` wird per dynamischem `import()` erst beim ersten Lesen
geladen, der Worker, die WASM-Kerne und `eng.traineddata.gz` liegen selbst gehostet unter
`/ocr` (kein CDN, keine Drittanbieter-Anfrage). `scripts/copy-ocr-assets.mjs` kopiert sie aus
`node_modules` nach `static/ocr` (nicht eingecheckt, `.gitignore`); `npm run dev`/`build` rufen
es über `predev`/`prebuild` auf. Ein Vite-Plugin (`requireOcrAssets` in `vite.config.ts`) lässt
`vite build` ohne die Dateien scheitern, statt eine App ohne OCR auszuliefern. Ein Skript statt
eines Vite-Plugins zum Kopieren, weil die Dateien auch für `wrangler`/`playwright` und den Dev-
Server als echte statische Dateien vorliegen müssen. Die Dateien stehen in `globIgnores` des
Service Workers: Sie werden **nicht vorab gecacht** (OCR ist optional und mehrere MB groß); die
größte Datei bleibt unter dem Cloudflare-Limit von 25 MiB pro Datei. `cacheMethod: 'none'`
verhindert, dass `tesseract.js` das Sprachmodell zusätzlich in IndexedDB ablegt.

**CSP:** Das WASM im Blob-Worker braucht `'wasm-unsafe-eval'` in `script-src`
(`vite.config.ts`, begründet im Kommentar). Im Production-Build war ohne diese Quelle die
Verletzung „violates … 'unsafe-eval'“ nachweisbar. `'unsafe-eval'` selbst bleibt gesperrt.
`e2e/plate-ocr.e2e.ts` sammelt `securitypolicyviolation`-Ereignisse und erwartet eine leere
Liste.

**Datenschutz:** Foto und erkannter Text bleiben im Browser; die Datenschutzerklärung nennt das
im Abschnitt „Foto und Metadaten“.

**Tests:** Unit (Parser, Lücken-Verbindung, Bildausschnitt, Kennzeichensuche, Freistellung,
Binarisierung, Skalierung, Mehrheitsentscheidung, Recognizer mit injiziertem Tesseract inkl.
Timeout mit Fake-Timers), Komponenten (Lightbox-Leisten, Footer-Phasen, VehicleBlock) und echte
OCR im Production-Build (`e2e/plate-ocr.e2e.ts` mit den synthetischen Fotos
`e2e/fixtures/plate-photo.jpg`, `e2e/fixtures/plate-photo-night.jpg` und
`e2e/fixtures/plate-photo-dusk.jpg`, erzeugt von `scripts/generate-plate-fixture.mjs`; erfundene
Kennzeichen, kein echtes Fahrzeug). Die Nachtaufnahme bildet die schwierigen Bedingungen nach:
kleines Kennzeichen, zwei Plaketten, rotes Streulicht, Rauschen, Unschärfe, JPEG-Qualität 0,8.
Die Dämmerungsaufnahme legt blaues Licht über die Szene, sodass die Zeichen bläulich sind; sie
prüft, dass diese Zeichen nicht als Euro-Streifen wegfallen. Echte Fotos fremder Fahrzeuge gehören
nicht ins Repository.

### Inline-Validierung: Gültig-Zustand für Eingabefelder

Felder mit `liveValidation` (`FormField`, `LicensePlateInput`, `MakeCombobox`,
`AddressAutocomplete`) zeigen ihren Zustand: grüner 2-px-Rand mit Haken (`FieldStatusIcon`),
roter Rand mit Meldung oder neutral. Die Regeln stehen nur in `validateVehicleFields` und
`validateProfileFields`; die Fieldsets führen sie als `$derived` aus und reichen das Ergebnis
als `liveError` an die Felder.

- **Grün** erscheint für einen nicht leeren, gültigen Wert, sobald das Feld verlassen wurde
  (`nextVisited`), bei diskreter Auswahl (Select, Chip, Listenoption, `change` von Datum und
  Uhrzeit) oder wenn der Wert von außen kommt (Entwurf, Profil, EXIF, GPS). Entwurf und Profil
  sind beim ersten Rendern ohne Animation grün. Das OCR-Kennzeichen wird erst nach Fokus und
  Verlassen grün (`externalChangeCompletes={false}`), weil ein Lesefehler formal gültig sein kann.
- **Rot** erscheint für einen ungültigen Wert, auch für ein leeres Pflichtfeld, beim Verlassen
  oder bei Auswahl (`nextErrorRevealed`), nie beim Fokussieren oder Tippen, und nach einem
  Absende-Versuch für jeden ungültigen Wert der dabei geprüften Vorfälle und des Profils, live
  (Context `submitAttempt.ts`; nach dem Versuch hinzugekommene Vorfälle bleiben ohne Fehler). Ein
  Fehler zeigt immer den aktuellen Text der Live-Validierung und verschwindet sofort, sobald der
  Wert stimmt. Ausgenommen sind die Auswahlen aus festen Listen „Ausmaß der Behinderung“ und
  „Gefährdete Personen“: Sie melden nur unbekannte Einträge, bleiben beim Stand des Versuchs und
  zählen nicht für „Angaben unvollständig“.
- Optionale Felder ohne Regel (Telefon, Hausnummer) werden grün, sobald sie Inhalt haben. Land,
  Textareas und Checkbox-Gruppen werden nie grün.
- Der Haken ist `aria-hidden`, es gibt keine Live-Ansage, `aria-invalid` gilt nur für Fehler.
  `prefers-reduced-motion` schaltet die Animation ab. Farbe: Token `--color-success-indicator`.
- Rechts bleibt in `inputBase` immer Platz für den Haken (`pr-10`); schmale Spalten (PLZ,
  Hausnummer) sind deshalb 7 rem breit, das Land-Feld nutzt `inputCompact` ohne reserviertes Padding.

### Personen verpixeln in der Kennzeichen-Lightbox

**Ziel:** Unbeteiligte Personen auf dem Beweisfoto unkenntlich machen, bevor es gespeichert oder
versendet wird, auf dem Handy wie am Desktop.

**Entscheidung.**

- Der Button „Verpixeln“ in der schwebenden Leiste unten auf dem Foto (`aria-pressed`) schaltet
  einen Modus um. Ein einzeiliger Hinweis steht darüber, nie unter der Leiste. Darin
  zeichnet ein Ziehen mit Finger oder Maus (Pointer Events, `touch-action: none`) ein Rechteck
  statt zu verschieben; zwei Finger zoomen weiterhin. Auswahlen unter 8 Bildschirmpixeln gelten
  als Versehen. Escape verlässt zuerst den Modus, erst das nächste Escape schließt. Das Zeichnen
  hat keine Tastatur-Alternative; der Modus-Button und „Rückgängig“ sind per Tastatur erreichbar.
- `selectionToImageRectangle` (rein, Umkehrung derselben Einpassung wie `visibleImageRegion`)
  rechnet die Auswahl unter Zoom und Verschiebung in Bildpunkte um. `pixelateRegion` (rein)
  ersetzt jeden Block durch den Mittelwert seiner Bildpunkte; die Blockgröße ist ein Vierzigstel
  der längeren Bildkante (mindestens 8, bei 1600 px also 40 px), damit Gesichter wirklich
  unkenntlich werden. Ein leichter Weichzeichner ließe sich teilweise zurückrechnen.
- `pixelatePhoto` (`src/lib/photo/`) kodiert das Ergebnis mit derselben JPEG-Qualität wie beim
  Import (`PHOTO_COMPRESSION`) neu und bettet Datum und GPS aus dem alten Foto per
  `embedExifMetadata` wieder ein.
- Das verpixelte Foto **ersetzt** das Original unter einer neuen id im Pool und in allen
  Fahrzeugen (`replacePhoto` in `ReportForm.svelte`). Damit nutzen Vorschau, Entwurf, E-Mail
  und „Aus Foto lesen“ automatisch die verpixelte Fassung; der Entwurfsspeicher legt den Blob an,
  weil die id neu ist. Zoom und Verschiebung bleiben beim Ersetzen erhalten.
- **Original bis zum Absenden:** Das Foto vor dem ersten Verpixeln hängt als
  `PhotoEntry.original` (`{ id, blob }`, alte id) am verpixelten Foto (`toPixelatedPhoto` in
  `src/lib/photo/photoOriginal.ts`). „Verpixelung entfernen“ in der Leiste (nur bei vorhandenem
  Original) ersetzt das Foto überall wieder durch das Original unter seiner alten id
  (`restorePhotoOriginal`), auch nach dem Schließen der Lightbox und nach einem Neuladen.
  „Rückgängig“ nimmt einzelne Schritte (auch das Wiederherstellen) zurück, solange die Lightbox
  offen ist, und betrifft nur das gerade gezeigte Foto (`findUndoStep` in
  `src/lib/photo/pixelateSteps.ts`); beim Schließen verwirft `VehicleBlock` den Verlauf. Während
  ein Bereich verpixelt wird, sperrt die Lightbox das Blättern.
- **Bekannte Einschränkung:** Das Verpixeln lässt sich nicht per Tastatur bedienen, weil das
  Rechteck nur per Zeiger gezogen wird. Die Pfeiltasten verschieben das gezoomte Foto
  (`keyboardPanTranslation`) und blättern nur im ungezoomten Zustand.
- Der Entwurf speichert das Original wie ein Foto im Store `draftPhotos` unter seiner alten id,
  die Metadaten tragen nur `originalId`; keine Datenbank-Migration, alte Entwürfe bleiben gültig.
  Ein id-Blob-Paar ändert sich so nie, und ein Original ohne Foto, das es trägt, löscht der
  nächste Autosave. `joinPhotoBlobs`/`parseStoredDraft` setzen das Original wieder an und
  verwerfen ein unvollständiges Original, ohne das verpixelte Foto zu verlieren.
- Versendet wird nur `blob`, nie `original` (`submitVehicleReports`); die Historie speichert nur
  Vorschaubilder der versendeten Fassung. Nach einem erfolgreichen Versand entfernt
  `discardPhotoOriginals` die Originale der versendeten Fotos. Entfernen eines Fotos sowie
  Verwerfen des Entwurfs löschen das Original mit.

**Konsequenzen.** Bis zum Absenden liegt eine unverpixelte Fassung lokal in der IndexedDB
(höchstens sieben Tage wie der ganze Entwurf); die Datenschutzerklärung nennt das. Ein Entwurf
mit verpixelten Fotos braucht bis zu doppelt so viel Speicher.

**Tests:** Unit (`pixelateRegion`, `selectionToImageRectangle`), Browser (`pixelatePhoto` mit
EXIF-Erhalt), Komponenten (Lightbox-Modus, VehicleBlock, ReportForm) und
`e2e/pixelate.e2e.ts` (Maus am Desktop, echte Touch-Ereignisse mobil; Pixel im Pool, Rückgängig,
EXIF in Foto und Original im Entwurf, Lage der Leiste, „Verpixelung entfernen“ nach Schließen und
Neuladen, Versand nur der verpixelten Fassung über ein gemocktes `/api/send`, Original danach
gelöscht). Unit: `photoOriginal`, `draftSchema` (Original anhängen und bereinigen), `db` (Blobs
von Foto und Original).

### Formularabschnitte auf- und zuklappbar

Tatort, Fahrzeug, Verstöße, Ausmaß der Behinderung und Gefährdete Personen nutzen
`CollapsibleFieldset` (Disclosure-Muster nach WAI-ARIA APG: Button in der Legende mit
`aria-expanded`/`aria-controls`). Zugeklappt zeigt ein Abschnitt seine Angaben schreibgeschützt,
die Eingabefelder sind dann nicht im DOM. Ein Validierungsfehler klappt den Abschnitt auf, damit
die Fokussierung des ersten Fehlers (`fieldOrder.ts`) ein Ziel hat. Nach dem Absende-Versuch
öffnet auch ein erst danach live entstandener Fehler (z. B. Zeitart nach einem Wechsel der
Verstoßart, gelesenes Kennzeichen) den Abschnitt; klappt der Nutzer ihn danach von Hand zu, bleibt
er zu, bis sich der Fehlerzustand ändert oder ein Sprung ihn anfordert. Wurde ein fehlerhafter
Abschnitt von Hand wieder zugeklappt, öffnet ihn ein Sprung aus Statuszeile oder Übersicht
trotzdem: `ReportForm` stellt per Context (`src/lib/validation/errorReveal.ts`) einen Zähler
bereit, den jeder Sprung zu einem ausgehängten Feld erhöht. Die Freitextfelder klappen nur auf
Mobile (`FreeTextDisclosure`); ab `sm` sind sie immer offen.

### Design-System „Inset Grouped“

Die Oberfläche folgt dem Inset-Grouped-Stil der iOS-Einstellungen: Gruppen aus weißen Zeilen
auf grauem Seitenhintergrund, kleine graue Abschnittstitel darüber, iOS-Blau als einziger Akzent.
Referenz mit allen Zuständen ist der klickbare Prototyp `docs/design/prototyp.html`; sein
Kommentarblock enthält die Tokens mit gemessenen Kontrasten.

- **Tokens** stehen im `@theme`-Block von `src/routes/layout.css`, die dunkle Variante im
  Dark-Block darunter. Kontrastziele: Text mindestens 7:1 (WCAG-AAA, SC 1.4.6), Grenzen von
  Bedienelementen mindestens 3:1 (SC 1.4.11). Jeder Token trägt seine gemessenen Werte als
  Kommentar; ein neuer Token braucht dieselbe Messung. `on-primary` ist im dunklen Modus dunkel,
  weil der Akzent dort hell ist; Bedienelemente auf Fotos nutzen deshalb `on-photo` (immer weiß).
- **Utilities** in `layout.css`: `group-inset` (Gruppe mit Radius und Fläche), `group-row`
  (Zeile mit Mindesthöhe und Haarlinie zur vorigen Zeile, nur zwischen direkten Geschwistern),
  `section-header` (Abschnittstitel, eingerückt auf die Textkante der Zeilen), `reading-container`
  (Lesespalte der Textseiten und ihrer Kopfleiste), `page-container`
  (Inhaltsspalte der Formularseite und ihrer Kopfleiste) und `bar-material` (Glasleiste, deckend ohne
  `backdrop-filter`, bei reduzierter Transparenz oder erhöhtem Kontrast).
- **Bedienelemente:** Buttons sind Kapseln aus `src/lib/ui/buttonStyles.ts`, Eingabefelder kommen
  aus `src/lib/ui/inputStyles.ts`. Aktionen als ganze Zeile einer Gruppe („Vorschau“, „Fertig“,
  „Bearbeiten“) kommen aus `rowActionCentered` (`rowAction`, mittig mit vorangestelltem Icon); das
  gilt auch für „Bearbeiten“ unter „Deine Angaben“. Am Ende eines Vorfalls stehen „Vorschau“ und
  „Fertig“ in zwei eigenen Gruppen nebeneinander, solange jede mindestens 14 rem breit sein kann,
  sonst untereinander.
- **Gesperrte Aktionen:** Eine Aktion, die noch nicht auslösen darf, trägt `aria-disabled="true"`
  statt `disabled` und verweist per `aria-describedby` auf den Grund (z. B. die Liste
  „Noch nicht einklappbar, bitte prüfen“). Sie bleibt fokussierbar, ihr Handler prüft die
  Bedingung selbst. Gesperrt erscheint sie grau und in normaler Schriftstärke, damit der Zustand
  nicht allein am Farbton hängt.
- **Linienstärken:** Zwei Tokens im `@theme`-Block statt roher Pixelwerte: `--border-width-control`
  (1,5 px, Rahmen von Bedienelementen und Gruppen, Utility `border-control`) und
  `--border-width-hairline` (0,5 px, Haarlinien, Utilities `border-t-hairline` und
  `border-b-hairline`; die Höhe der Zeilentrenner in `group-row` und `before:h-(--border-width-hairline)`
  lesen die Variable direkt). Tailwind erzeugt die `border-*`-Utilities aus dem Namespace
  `--border-width-*`.
- **Marke:** iOS-Blau als einzige Akzentfarbe, auch in App-Icon, PWA-Icons und Link-Vorschau.
  `theme-color` und `theme_color` im Manifest folgen dagegen der Kopfleiste (`bar-solid`, hell
  und dunkel), damit die Statusleiste des Browsers nahtlos in die Glasleiste übergeht.

### Desktop-Layout: Arbeitsfläche mit Zusammenfassung ab `lg`

Ab dem Breakpoint `lg` (64rem) steht das Formular wie eine Checkout-Seite in zwei Spalten. Links
liegt die breite Arbeitsspalte: Meldungen, „Deine Angaben“ solange sie bearbeitet
werden, Beweisfotos, die Vorfälle und „+ Weiteres Fahrzeug hinzufügen“. Rechts steht eine sticky
Zusammenfassung (`<aside>`, 18rem, ab `xl` 21rem): das gespeicherte Profil im Lesemodus, die
Übersicht der Vorfälle (`VehicleOverview.svelte`), die Gesamtkosten, die Statuszeile mit den
Aktionen und im Demo-Modus ein Hinweis auf die Test-Adresse. Die Übersicht zeigt je Vorfall
Kennzeichen und Stand aus `listVehicleOverview` (`src/lib/validation/missingFields.ts`); ein Klick
springt zur ersten fehlenden Angabe oder, wenn der Vorfall vollständig ist, zum Vorfall selbst.
Ohne Vorfälle erklärt sie, dass sie aus den Fotos entstehen.

Fehlende Angaben erscheinen erst nach dem ersten Absende-Versuch: vorher nennt die
Statuszeile keine, „Absenden“ wirkt aktiv, und die Übersicht nennt nur vollständige Vorfälle und führt
bei den übrigen zum Vorfall statt zur ersten Lücke. Ein frisches Formular startet so nicht mit
Warnungen zu Feldern, die noch niemand ausfüllen konnte. Das gilt auch für die Belehrung: Ihr Fehler
(Feld und Statuszeile) erscheint nur, wenn ein Vorfall, der sie verlangt, schon beim letzten
Absende-Versuch bestand (`isLegalDeclarationChecked`); ein später hinzugekommener Siegburg-Vorfall
startet ohne Belehrungs-Warnung. Danach rechnen Statuszeile und
Übersicht live mit, bis alles vollständig ist. Sperrgründe ohne Bezug zu fehlenden Angaben
(offener Entwurf, laufende Fotoverarbeitung) stehen sofort da.

Eine eigene Fehlerliste über dem Formular gibt es nicht: Jede Meldung steht an ihrem Feld, und die
Statuszeile springt zur ersten. Fehlt eine Pflichtangabe, steht am Feld nur „erforderlich“
(`FieldError.svelte`); Screenreader lesen die volle Meldung aus `REQUIRED_MESSAGES`
(`formSchema.ts`), etwa „Vorname ist erforderlich.“. Ungültige Werte, etwa eine falsche
Postleitzahl, erklären sich am Feld vollständig, weil „erforderlich“ dort nicht stimmt.

„Deine Angaben“ wandert: Beim Bearbeiten (erster Besuch, „Bearbeiten“) steht die Karte in der
Arbeitsspalte, nach „Speichern“ in der Zusammenfassung. `ProfileCard` setzt den Fokus nach dem
Wechsel per id auf „Bearbeiten“ bzw. in „Vorname“, weil die Karte dabei neu gemountet wird.

Die breite Spalte nutzt den Platz: Ab `lg` stehen Marke und Farbe nebeneinander, ebenso Straße mit
Hausnummer und PLZ mit Ort; ab `xl` (80rem) bekommt das Profil eine Spalte für die Kontaktdaten
und die Checkbox-Gruppen zwei Spalten. Ein zugeklappter, vollständiger Vorfall fasst seine Angaben
zweispaltig zusammen. Ohne Fotos wird die Foto-Kachel zur großen Ablagefläche („Fotos hierher
ziehen“ oder „Fotos auswählen“). Der ganze Foto-Abschnitt nimmt auf allen Breiten abgelegte Dateien
an; `pickImageFiles` (`src/lib/photo/pickImageFiles.ts`) lässt dabei wie `accept="image/*"` nur
Fotos durch, HEIC/HEIF auch ohne MIME-Typ. Fällt dabei etwas weg, nennt der Abschnitt das („Nur
Fotos lassen sich hinzufügen.“), bis wieder Fotos hinzukommen oder eine neue Meldung beginnt
(`ReportForm` baut den Foto-Bereich über `startNewReport` neu auf: nach dem
Entfernen des letzten Vorfalls und nach vollständigem Versand). Der
Dateidialog bleibt der gleichwertige Weg ohne Ziehen (SC 2.5.7). Daneben abgelegte Dateien fängt
`ReportForm` auf Fensterebene ab, auch solange der Entwurfs-Hinweis steht, damit der Browser sie
nicht selbst öffnet und das Formular verlässt.

`ReportForm` rendert je nach `MediaQuery` genau eine der beiden Anordnungen; die Blöcke sind
Snippets und stehen so nur einmal im Code. Eine reine CSS-Umordnung hätte die DOM-Reihenfolge
(und damit die Tab-Reihenfolge) von der sichtbaren Reihenfolge entkoppelt, weil Profil und
Aktionen auf Mobile im Fluss, auf Desktop in der Zusammenfassung stehen. Der Preis: Beim Wechsel
über den Breakpoint (z. B. Tablet drehen) werden die Vorfälle neu gemountet. Verloren geht der
lokale Zustand der Komponenten: aufgeklappte Abschnitte, der Aufdeckungszustand der Fehler je
Feld (`visited`, `errorRevealed`; ein vor dem Absende-Versuch angezeigtes „erforderlich“ verschwindet
bis zur nächsten Berührung, nach einem Versuch erscheint es sofort wieder, weil der
Versuchsstand in `ReportForm` liegt), offene Dialoge in `VehicleBlock` und der
Lightbox sowie der Fokus. Erhalten bleiben Formulardaten und `collapsedVehicles`, weil beide in
`ReportForm` liegen.

Beim serverseitigen Rendern ist die Fensterbreite unbekannt; `MediaQuery` liefert dort den
Fallback `false`, SSR rendert also die Mobil-Anordnung. Auf Desktop schaltet das Formular beim
Hydrieren auf die Zwei-Spalten-Anordnung um. Der Sprung bleibt unsichtbar: Vor `formReady` steht
in „Deine Angaben“ ein Skelett, und die Vorfälle entstehen erst aus Fotos im Browser, sodass SSR
und Hydrierung nur Kopf, Meldungs-Auswahl und Skelett umsortieren. Gemessen (Stand 2026-12-16,
Playwright mit `PerformanceObserver` auf `layout-shift` gegen `npm run build` und
`npm run preview`, Erstbesuch ohne Profil): CLS 0,0000 bei 1440×900 und 390×844, auch mit
4-fach gedrosselter CPU (einzige Verschiebung 0,000007, ein Button). Das Skelett vor `formReady`
verdeckt den Wechsel also; geprüft ist nur der Erstbesuch, nicht ein Besuch mit gespeichertem Profil
oder Entwurf.

Die Zusammenfassung scrollt nur in sich, wenn sie höher als der sichtbare Bereich wird (viele
Vorfälle, niedriges Fenster); im Normalfall passt sie ganz hinein. Die Aktionen kleben dabei an
ihrem unteren Rand, damit „Absenden“ sichtbar bleibt; `scroll-padding-bottom` in deren Höhe hält
fokussierte Zeilen darüber frei (SC 2.4.11). Auf Mobile ist die
Aktionsleiste fixiert und meldet ihre Höhe über `--bar-height` an die Seite, auf Desktop ist
`--bar-height` 0.

Der Installationshinweis (`InstallBanner.svelte`, `IosInstallBanner.svelte`) liegt fixiert ganz
unten und meldet seine Höhe über `--install-banner-height` (`src/lib/pwa/installBannerSpace.ts`).
Die mobile Aktionsleiste steht dann direkt darüber, die Desktop-Zusammenfassung wird um diese
Höhe kürzer, und Seiten-Padding sowie `scroll-padding-bottom` rechnen sie mit ein. Solange der
Hinweis steht, hält er den Home-Indikator frei; die Aktionsleiste verzichtet dann auf ihren
Safe-Area-Abstand. Wird der Hinweis geschlossen, fällt die Variable mit Beginn der
Ausblend-Animation weg, und die Leiste gleitet mit ihm an den unteren Rand. Stehen beim Wechsel
kurz beide Hinweise im DOM, gilt die Höhe des neueren.

Hover-Zustände brauchen keine eigene Abfrage: Tailwind 4 setzt `hover:` nur unter
`@media (hover: hover)` um, Touch-Geräte behalten so keinen hängenden Hover-Zustand. Die
Feldbreiten begrenzen die Raster der Arbeitsspalte: Schmale Angaben wie PLZ oder Hausnummer
haben feste Spalten statt der vollen Breite.

### Versionsnummer: einzige Quelle der Wahrheit ist `package.json`

Die in der App angezeigte Versionsnummer (site-weiter Footer, `src/lib/components/
Footer.svelte`) wird nicht hartcodiert, sondern zur Build-Zeit aus `package.json`s
`version`-Feld injiziert — per `define: { __APP_VERSION__: ... }` in `vite.config.ts`, global
typisiert in `src/app.d.ts`. So gibt es nur eine Stelle, an der die Version gepflegt wird; ein
manuelles Nachziehen der UI-Anzeige entfällt.

Die Version wird manuell per `npm version patch|minor|major --no-git-tag-version` gepflegt.
Zuvor zählte ein Husky-Pre-Commit-Hook die Patch-Version bei jedem Commit automatisch hoch; das
erzeugte eine Versionsnummer, die die Anzahl der Commits statt den Auslieferungsstand abbildete,
und ließ jeden Commit `package.json` berühren. Der Hook führt jetzt nur noch `lint-staged` aus.

## Ordnerstruktur

| Pfad                                                 | Zweck                                                                                                                                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/routes/+page.svelte`                            | Formular-Seite (bindet `ReportForm.svelte` ein)                                                                                                                                                                |
| `src/routes/historie/+page.svelte`                   | Liste bereits versendeter Anzeigen aus IndexedDB                                                                                                                                                               |
| `src/routes/api/send/+server.ts`                     | Serverseitiger E-Mail-Versand über Brevo                                                                                                                                                                       |
| `src/routes/api/geocode/+server.ts`                  | Reverse-Geocoding-Proxy (Geoapify, Throttling)                                                                                                                                                                 |
| `src/routes/api/geocode/autocomplete/+server.ts`     | Adress-Autocomplete-Proxy (Geoapify, non-blocking Throttling)                                                                                                                                                  |
| `src/lib/components/`                                | Svelte-Komponenten (`ReportForm.svelte`, `VehicleBlock.svelte`, `AddressAutocomplete.svelte`, `Footer.svelte`, `IosInstallBanner.svelte`) — dünn, primär Markup                                                |
| `src/lib/components/ProfileCard.svelte`              | Melderprofil („Deine Angaben“) mit Lese- und Bearbeitungsmodus                                                                                                                                                 |
| `src/lib/components/VehicleOverview.svelte`          | Vorfall-Übersicht der Desktop-Zusammenfassung mit Stand je Vorfall, s. ADR "Desktop-Layout"                                                                                                                    |
| `src/lib/components/FieldError.svelte`               | Fehlermeldung am Feld; bei leerer Pflichtangabe sichtbar nur „erforderlich“                                                                                                                                    |
| `src/lib/components/RequiredMark.svelte`             | Pflichtstern an Überschriften und Beschriftungen, Screenreader hören „Pflichtfeld“                                                                                                                             |
| `src/lib/components/IncidentLocationFieldset.svelte` | Tatort-Block einer Fahrzeug-Karte: Art der Zeitangabe, Zeitpunkt/Zeitraum, Adresse                                                                                                                             |
| `src/lib/components/VehicleDetailsFieldset.svelte`   | Fahrzeugangaben einer Fahrzeug-Karte: Kennzeichen, Fahrzeugart, Marke, Farbe                                                                                                                                   |
| `src/lib/components/VehiclePreviewDialog.svelte`     | Vorschau der E-Mail zu einem Fahrzeug vor dem Absenden                                                                                                                                                         |
| `src/lib/components/SubmitConfirmDialog.svelte`      | Rückfrage vor dem Absenden: Zusammenfassung je Fahrzeug, Empfänger und Betriebsmodus                                                                                                                           |
| `src/lib/report/submitVehicleReports.ts`             | Reine Funktion: Versand-Schleife über alle Fahrzeuge plus Historie, Seiteneffekte injiziert                                                                                                                    |
| `src/lib/report/vehicleMailNumbering.ts`             | Reine Funktion: Nummer „Fahrzeug i/n“ der Mail je Bußgeldstelle; Versand, Historie und Vorschau nutzen dieselbe Zuordnung, Fahrzeuge ohne Stadt oder Empfänger zählen nicht mit; bei n = 1 entfällt der Zusatz |
| `src/lib/report/reportRecipients.ts`                 | Fasst die Empfänger der Fahrzeuge für den Bestätigungsdialog zusammen, je Adresse mit Städten                                                                                                                  |
| `src/lib/report/resolveVehicleRecipient.ts`          | Stadt und Empfänger eines Fahrzeugs an einer Stelle bestimmen                                                                                                                                                  |
| `src/lib/report/sendResults.ts`                      | Ergebnis je Fahrzeug (`ok`, `skipReason`) und Text der Gründe für übersprungene Fahrzeuge                                                                                                                      |
| `src/lib/report/locationOrigin.ts`                   | Reine Funktion: ob Tatort und Tatzeit eines Vorfalls aus dem Foto stammen (Kompaktzeile „aus Foto“), und `decideLocationAutoCollapse`: ob der Tatort-Block nach der Foto-Übernahme einmalig zuklappt           |
| `src/lib/server/fixedWindowRateLimiter.ts`           | Rate-Limit pro Schlüssel (IP) im Speicher, drosselt `/api/send`                                                                                                                                                |
| `src/lib/server/applySecurityHeaders.ts`             | Sicherheits-Header für jede Response, aufgerufen aus `src/hooks.server.ts`                                                                                                                                     |
| `src/lib/image/hasJpegSignature.ts`                  | Prüft die JPEG-Signatur der Anhänge in `/api/send`                                                                                                                                                             |
| `src/lib/components/branding/`                       | Logo-/Wortmarken-Komponenten (`BrandIcon.svelte`, `LogoLockup.svelte`, `Wordmark.svelte`), s. ADR "Branding-Assets" oben                                                                                       |
| `src/lib/config/cities.ts`                           | Client-sicherer Städte-Katalog (`CITIES` mit PLZ, Suchrechteck, Belehrung) und gemeinsame `INCIDENT_TYPES` (auswählbar) und `LEGACY_INCIDENT_TYPES` (veraltet, nur auflösbar), **kein** Env-Import             |
| `src/lib/config/cities.server.ts`                    | Serverseitige, modusabhängige Empfänger-Zuordnung (`$app/env/private`), getrennt von `cities.ts`                                                                                                               |
| `src/lib/config/resolveCity.ts`                      | Stadt eines Fahrzeugs aus PLZ oder manueller Auswahl, benötigte Belehrungen und ob eine Bestätigung weiter gilt                                                                                                |
| `src/lib/config/citySelection.ts`                    | Wahl ≠ PLZ-Stadt: Wechsel bei PLZ-Änderung (`applyPostcodeChange`, `CitySwitchState`) und die Hinweistexte dazu                                                                                                |
| `src/lib/ui/citySelectDescription.ts`                | DOM-ids und `aria-describedby` der Meldungen unter dem Auswahlfeld „Bußgeldstelle“                                                                                                                             |
| `src/lib/components/CityStatusNotice.svelte`         | Statushinweis zur Bußgeldstelle als dauerhafte Live-Region (`role="status"`), nur der Inhalt wechselt                                                                                                          |
| `src/lib/config/recipientEmails.ts`                  | Empfänger aller Städte je Modus als Tabelle für die Seite (`findRecipientEmail`)                                                                                                                               |
| `src/lib/config/findOwnValue.ts`                     | Schlägt einen eigenen Schlüssel in einer Tabelle nach (ohne geerbte Schlüssel), gemeinsam für Städte und Empfänger                                                                                             |
| `src/lib/appMode.svelte.ts`                          | Client-Runen-Modul für die Demo-/Live-Modus-Wahl, s. ADR "Live-Modus als Standard" oben                                                                                                                        |
| `src/lib/components/AppModeDialog.svelte`            | Live-/Demo-Auswahldialog, öffnet sich über das Header-Badge, global in `+layout.svelte`                                                                                                                        |
| `src/lib/config/vehicleMakes.ts`                     | Kuratierte Marken (alphabetisch), häufige Marken (KBA) und „Unbekannt“ für die Marke-Combobox                                                                                                                  |
| `src/lib/vehicle/filterVehicleMakes.ts`              | Filtert Marken akzent- und groß-/kleinschreibungsunabhängig, Präfix-Treffer zuerst                                                                                                                             |
| `src/lib/components/MakeCombobox.svelte`             | Marke-Feld: Chips plus ARIA-Combobox mit Vorschlagsliste, Freitext erlaubt                                                                                                                                     |
| `src/lib/config/vehicleTypes.ts`                     | Feste Fahrzeugart-Liste (`VEHICLE_TYPES`), geschlossene Auswahl statt Freitext                                                                                                                                 |
| `src/lib/config/licensePlateCountries.ts`            | Muster für das Unterscheidungszeichen eines Kennzeichens (1 bis 3 Großbuchstaben)                                                                                                                              |
| `src/lib/email/buildEmailBody.ts`                    | Reine Funktion: Formulardaten → E-Mail-Betreff/-Text                                                                                                                                                           |
| `src/lib/email/attachmentSpacing.ts`                 | Hängt Leerzeilen an den E-Mail-Text, damit inline angezeigte Foto-Anhänge nicht an der Grußformel kleben                                                                                                       |
| `src/lib/fines/estimateFine.ts`                      | Reine Funktionen: Bußgeldspanne aus Verstößen, Halte-/Parkverstoß, Behinderung und Gefährdung samt Formatierung                                                                                                |
| `src/lib/fines/estimateVehicleFine.ts`               | Schätzt das Bußgeld aus den Angaben eines Fahrzeugs (`VehicleEntry`)                                                                                                                                           |
| `src/lib/fines/estimateFees.ts`                      | Ergänzt eine Bußgeldspanne um Gebühren und Auslagen (in Cent), s. Abschnitt zur Bußgeldschätzung                                                                                                               |
| `src/lib/fines/fineHints.ts`                         | Bußgeld-Hinweise je Verstoß, Behinderung und gefährdeter Personengruppe für die Checkbox-Gruppen                                                                                                               |
| `src/lib/fines/obstructionFallback.ts`               | Sperrt den Auffangtatbestand „Halten/Parken, das andere behindert“, sobald ein gewählter Verstoß die Behinderung abdeckt                                                                                       |
| `src/lib/components/FineBreakdown.svelte`            | Grobe Rechnung einer Bußgeld-Schätzung als Definitionsliste: Bußgeld, Gebühren, Gesamtbetrag                                                                                                                   |
| `src/lib/components/FineEstimateNote.svelte`         | Geschätztes Bußgeld eines Fahrzeugs samt Gebühren und Unverbindlichkeitshinweis                                                                                                                                |
| `src/lib/exif/parseExif.ts`                          | Wrapper um `exifreader`, robust gegen fehlende/korrupte EXIF-Tags                                                                                                                                              |
| `src/lib/image/embedExif.ts`                         | Bettet Datum/GPS (`piexifjs`) nach Konvertierung/Kompression zurück ins JPEG                                                                                                                                   |
| `src/lib/image/pixelBuffers.ts`                      | Liest einen Pixelbereich als RGBA (begrenzt auf das Bild), kodiert Graustufen verlustfrei als PNG                                                                                                              |
| `src/lib/image/rasterImages.ts`                      | Typen `RgbaImage`, `GrayImage`, `PixelRectangle` und die Helligkeitsformel                                                                                                                                     |
| `src/lib/image/pixelateRegion.ts`                    | Reine Funktion: Mosaik über einem Rechteck, Blockgröße relativ zur Bildgröße                                                                                                                                   |
| `src/lib/image/selectionToImageRectangle.ts`         | Reine Funktion: gezogene Auswahl (Bildschirm, Zoom, Verschiebung) → Rechteck in Bildpunkten                                                                                                                    |
| `src/lib/image/lightboxZoom.ts`                      | Reine Funktionen und Konstanten für Zoomstufen, Doppeltipp und Verschiebung der Lightbox                                                                                                                       |
| `src/lib/photo/pickImageFiles.ts`                    | Wählt aus abgelegten Dateien die Fotos aus (wie `accept="image/*"`, HEIC/HEIF auch ohne MIME-Typ)                                                                                                              |
| `src/lib/photo/pixelatePhoto.ts`                     | Verpixelt einen Bereich eines Fotos und kodiert es mit Datum/GPS neu als JPEG                                                                                                                                  |
| `src/lib/photo/photoOriginal.ts`                     | Reine Funktionen: Original beim Verpixeln merken, wiederherstellen, nach dem Versand verwerfen                                                                                                                 |
| `src/lib/photo/pixelateSteps.ts`                     | Reine Funktionen: Verpixelungsschritte anhängen, den Schritt des gezeigten Fotos finden und entfernen                                                                                                          |
| `src/lib/image/resizeGrayImage.ts`                   | Reine Funktion: bikubische Skalierung von Graustufen, browserunabhängig                                                                                                                                        |
| `src/lib/image/binarizeSauvola.ts`                   | Reine Funktion: lokal adaptive Binarisierung nach Sauvola (gegen ungleichmäßige Beleuchtung)                                                                                                                   |
| `src/lib/image/otsuThreshold.ts`                     | Reine Funktion: Histogramm und globale Schwelle nach Otsu                                                                                                                                                      |
| `src/lib/ocr/plateRecognizer.ts`                     | Kapselt den `tesseract.js`-Worker (lazy, selbst gehostet, Timeout), s. ADR "Kennzeichen lokal per OCR"                                                                                                         |
| `src/lib/ocr/readPlateFromPhoto.ts`                  | Sucht Kennzeichenflächen im sichtbaren Ausschnitt, liest die freigestellten Zeichen in drei Aufbereitungen per Mehrheit                                                                                        |
| `src/lib/ocr/findPlateRectangles.ts`                 | Reine Funktion: helle Flächen mit Kennzeichen-Seitenverhältnis, vollständige und mittige zuerst                                                                                                                |
| `src/lib/ocr/isolatePlateCharacters.ts`              | Reine Funktion: vergrößert, binarisiert, behält nur die Zeichen (ohne Rahmen, Plaketten, Euro-Streifen)                                                                                                        |
| `src/lib/ocr/connectedComponents.ts`                 | Reine Funktion: zusammenhängende Flächen einer Maske mit Rahmen und Größe                                                                                                                                      |
| `src/lib/ocr/decideByMajority.ts`                    | Reine Funktion: Mehrheitsentscheidung über Lesungen mit vorzeitigem Abbruch                                                                                                                                    |
| `src/lib/ocr/visibleImageRegion.ts`                  | Reine Funktion: Zoom/Verschiebung → sichtbarer Pixelbereich des Fotos                                                                                                                                          |
| `src/lib/ocr/joinSymbolsByGap.ts`                    | Setzt Leerzeichen anhand von Symbol-Abständen (trennt den Euro-Streifen vom Kennzeichen)                                                                                                                       |
| `src/lib/ocr/parsePlateFromOcr.ts`                   | Strenger Parser: OCR-Rohtext → Kennzeichen oder `null`, mit positionsabhängiger Verwechslungskorrektur                                                                                                         |
| `src/lib/ocr/ocrAssets.ts`                           | Liste der selbst gehosteten OCR-Dateien unter `/ocr`, geteilt von Kopier-Skript, Build-Guard und Laufzeit                                                                                                      |
| `src/lib/components/LicensePlateInput.svelte`        | Kennzeichenfeld (Großschreibung live, Normalisierung beim Verlassen), im Formular und in der Lightbox                                                                                                          |
| `src/lib/components/PlateLightboxFooter.svelte`      | Untere Leiste der Kennzeichen-Lightbox: Kennzeichenfeld und „Aus Foto lesen“ mit Statusmeldung                                                                                                                 |
| `scripts/copy-ocr-assets.mjs`                        | Kopiert die OCR-Dateien nach `static/ocr` (`predev`/`prebuild`), s. ADR "Kennzeichen lokal per OCR"                                                                                                            |
| `scripts/generate-plate-fixture.mjs`                 | Erzeugt die synthetischen Testfotos (Tageslicht, Nachtaufnahme mit Plaketten) mit erfundenen Kennzeichen                                                                                                       |
| `e2e/plate-ocr.e2e.ts`                               | Echte OCR im Production-Build: Zoom-Button, Mausrad, ohne Zoom, Nachtaufnahme, Korrektur; prüft CSP-Verletzungen                                                                                               |
| `src/lib/geocode/reverseGeocode.ts`                  | Geoapify-Provider und providerbasierte Abfrage, unabhängig von SvelteKit testbar                                                                                                                               |
| `src/lib/geocode/geocodeAddress.ts`                  | `GeocodeAddress`-Interface (Straße/Hausnr./PLZ/Ort), von Server und Client geteilt                                                                                                                             |
| `src/lib/geocode/formatAddress.ts`                   | Reine Funktion: `GeocodeAddress`-Felder → ein Adress-String (E-Mail-Text, Historie)                                                                                                                            |
| `src/lib/geocode/client.ts`                          | Ruft `/api/geocode` vom Client aus auf                                                                                                                                                                         |
| `src/lib/geocode/autocomplete.ts`                    | Geoapify-Autocomplete-Provider                                                                                                                                                                                 |
| `src/lib/geocode/autocompleteClient.ts`              | Ruft `/api/geocode/autocomplete` vom Client aus auf, fail-quiet                                                                                                                                                |
| `src/lib/geocode/findPreferredCityId.ts`             | Stadt, deren Adressen die Vorschlagsliste zuerst nennt                                                                                                                                                         |
| `src/lib/geocode/httpErrors.ts`                      | Gemeinsame HTTP-Fehlertext-Logik für Reverse-Geocode und Autocomplete                                                                                                                                          |
| `src/lib/geocode/rateLimiter.ts`                     | Gemeinsames Throttle-Modul (blocking + non-blocking) für beide Geocode-Proxys                                                                                                                                  |
| `src/lib/history/db.ts`                              | `idb`-Wrapper für Historie, Profil und Entwurf (Stores `entries`, `profile`, `draft`, `draftPhotos`)                                                                                                           |
| `src/lib/history/findPreviousReports.ts`             | Findet frühere Meldungen zum Fahrzeug in der Historie; Zeitpunkt aus Vorfall, EXIF oder Versandtag (Wiederholungshinweis)                                                                                      |
| `src/lib/history/previousReport.ts`                  | Typ `PreviousReport`, Sortierung, Anzeigezeile, `sanitizePreviousReports` für die Server-Grenze                                                                                                                |
| `src/lib/history/plateIdentity.ts`                   | Vergleichsschlüssel eines Fahrzeugs aus Kennzeichen und Land (leeres Land = D, ausländische Kennzeichen ohne Trennzeichen)                                                                                     |
| `src/lib/history/historyFine.ts`                     | Geschätztes Bußgeld eines Historien-Eintrags, rekonstruiert aus den gespeicherten Labels, falls keine Schätzung vorliegt                                                                                       |
| `src/lib/email/previousReportsSection.ts`            | Absatz „Dieses Fahrzeug habe ich bereits …“ für den Mailtext                                                                                                                                                   |
| `src/lib/backup/backupSchema.ts`                     | Sicherungsdatei: `serializeBackup`, `parseBackup` (Type-Guard-Validierung, Ergebnis-Union), s. ADR „Abgleich per Datei“                                                                                        |
| `src/lib/backup/blobBase64.ts`                       | Blob ↔ Base64-Data-URL für die Vorschaubilder in der Sicherung                                                                                                                                                 |
| `src/lib/backup/mergeHistory.ts`                     | Gleicht importierte Einträge per id mit der lokalen Historie ab: neu, vorhanden, abweichend, mögliche Dublette                                                                                                 |
| `src/lib/backup/compareHistoryEntries.ts`            | Normalisierter Inhaltsvergleich zweier Historie-Einträge, liefert die abweichenden Felder zur Anzeige                                                                                                          |
| `src/lib/backup/applyHistoryMerge.ts`                | Schreibplan aus Abgleich und Entscheidungen des Nutzers, Ergebnismeldung                                                                                                                                       |
| `src/lib/backup/historyEntryFixture.ts`              | Test-Fixtures für Historie-Einträge und Vorfälle im Sicherungs-Abgleich                                                                                                                                        |
| `src/lib/backup/isSameProfile.ts`                    | Vergleicht zwei Melderprofile (Entscheidung, ob nachgefragt wird)                                                                                                                                              |
| `src/lib/backup/shareBackup.ts`                      | Teilen-Menü (`navigator.share`) mit Download-Fallback                                                                                                                                                          |
| `src/lib/components/BackupSection.svelte`            | Abschnitt „Sicherung & Abgleich“ auf der Historie-Seite                                                                                                                                                        |
| `src/lib/components/BackupConflictDialog.svelte`     | Rückfrage beim Wiederherstellen: abweichende Meldungen und mögliche Dubletten mit Entscheidung pro Meldung                                                                                                     |
| `src/lib/components/DraftResumeBanner.svelte`        | Hinweis „Entwurf fortsetzen?“ beim Öffnen, s. ADR „Entwurf“ oben                                                                                                                                               |
| `src/lib/components/CheckboxGroupFieldset.svelte`    | Mehrfachauswahl als Checkbox-Gruppe (Ausmaß der Behinderung, gefährdete Personen)                                                                                                                              |
| `src/lib/components/Checkbox.svelte`                 | Eigen gestaltete Checkbox auf Basis eines nativen `<input type="checkbox">`                                                                                                                                    |
| `src/lib/components/CollapsibleFieldset.svelte`      | Auf- und zuklappbarer Formularabschnitt mit schreibgeschützter Zusammenfassung im zugeklappten Zustand                                                                                                         |
| `src/lib/components/FreeTextDisclosure.svelte`       | Optionales Freitextfeld, auf Mobile auf- und zuklappbar                                                                                                                                                        |
| `src/lib/components/FieldStatusIcon.svelte`          | Dekorativer Haken für ein gültig ausgefülltes Eingabefeld                                                                                                                                                      |
| `src/lib/config/impactOptions.ts`                    | Auswahllisten für „Ausmaß der Behinderung“ und „Gefährdete Personen“ samt E-Mail-Formulierung                                                                                                                  |
| `src/lib/config/impactOptionIcons.ts`                | Icons für „Ausmaß der Behinderung“ und „Gefährdete Personen“                                                                                                                                                   |
| `src/lib/config/incidentTypeIcons.ts`                | Icons der Verstoßarten (Verkehrszeichen, Emoji, Lucide)                                                                                                                                                        |
| `src/lib/config/optionIcon.ts`                       | Typ `OptionIcon`: Verkehrszeichen, Emoji oder Lucide-Icon                                                                                                                                                      |
| `src/lib/components/OptionIcon.svelte`               | Dekoratives Icon vor einer Checkbox-Option                                                                                                                                                                     |
| `src/lib/email/timeModeWording.ts`                   | Ersetzt `{verb}`/`{noun}` in Verstoßbeschreibungen je nach Halte- oder Parkverstoß                                                                                                                             |
| `src/lib/format/joinGermanList.ts`                   | Verbindet Aufzählungen mit Komma und „und“                                                                                                                                                                     |
| `src/lib/format/germanDate.ts`                       | Datums- und Zeitformatierung (`formatIsoDateDMY`, `formatTimeRange`, `formatTimestampDE`)                                                                                                                      |
| `src/lib/validation/toggleId.ts`                     | Setzt oder entfernt eine id in einer Mehrfachauswahl                                                                                                                                                           |
| `src/lib/photo/processPhotoQueue.ts`                 | Verarbeitet ausgewählte Fotos nacheinander mit Fortschritt, sammelt gescheiterte                                                                                                                               |
| `src/lib/photo/blobSrc.ts`                           | Svelte-Attachment: `blob:`-URL für ein Bild, wird beim Entfernen freigegeben                                                                                                                                   |
| `src/lib/components/PhotoViewer.svelte`              | Einfache Bildansicht (Dialog, X rechts oben, FLIP-Transition), s. ADR „Zwei Bildansichten“ oben                                                                                                                |
| `src/lib/motion/flipTransform.ts`                    | Reine Funktionen: Ursprungs- und Zielrechteck → translate/scale/Beschnitt für die FLIP-Transition                                                                                                              |
| `src/lib/motion/reducedMotion.ts`                    | `prefersReducedMotion`, `transitionDuration` und `scrollBehavior`: Übergangsdauer und Scrollverhalten bei reduzierter Bewegung                                                                                 |
| `src/lib/history/draftSchema.ts`                     | Validierung und Zusammenführung des gespeicherten Entwurfs (Metadaten + Foto-Blobs, Höchstalter)                                                                                                               |
| `src/lib/history/draftResume.ts`                     | Bereitet die Fahrzeuge eines Entwurfs beim Fortsetzen auf und liefert Hinweise zu entfernten Angaben                                                                                                           |
| `src/lib/history/draftAutosave.ts`                   | Entprelltes Speichern des Entwurfs mit sofortigem `flush`, Schreibvorgänge nacheinander                                                                                                                        |
| `src/lib/profile/profileStore.svelte.ts`             | Runen-Store für das Melderprofil, persistiert in der IndexedDB (Store `profile`)                                                                                                                               |
| `src/lib/image/compress.ts`                          | Canvas-basierte Bildkompression                                                                                                                                                                                |
| `src/lib/pwa/installBannerSpace.ts`                  | Meldet die Höhe des Installationshinweises an die fixierten Bedienelemente                                                                                                                                     |
| `src/lib/pwa/isIosSafari.ts`                         | Reine, testbare UA-Erkennung für den iOS-Install-Hinweis                                                                                                                                                       |
| `src/lib/validation/formSchema.ts`                   | Handgeschriebene Formular-Validierung                                                                                                                                                                          |
| `src/lib/validation/dateTimePatterns.ts`             | Gemeinsame Muster für ISO-Datum und Uhrzeit (Formular, Sicherung, frühere Meldungen)                                                                                                                           |
| `src/lib/validation/missingFields.ts`                | Reine Funktionen: fehlende Angaben des Formulars mit Sprungziel, Zähltext, Stand je Vorfall                                                                                                                    |
| `src/lib/validation/fieldStatus.ts`                  | Reine Funktionen: sichtbarer Feldzustand (neutral, gültig, Fehler) und angezeigte Fehlermeldung                                                                                                                |
| `src/lib/validation/fieldVisit.ts`                   | Reine Funktionen: wann ein Feld als abgeschlossen gilt und ein Fehler aufgedeckt wird                                                                                                                          |
| `src/lib/validation/errorReveal.ts`                  | Context, über den `ReportForm` zugeklappte Abschnitte bei einem Sprung zu einem Fehler aufklappt                                                                                                               |
| `src/lib/validation/submitAttempt.ts`                | Context, über den `ReportForm` und `VehicleBlock` melden, ob ihre Felder schon einen Absende-Versuch hinter sich haben                                                                                         |
| `src/routes/datenschutz/+page.svelte`                | Datenschutzerklärung, aus `Footer.svelte` verlinkt                                                                                                                                                             |
| `src/routes/sitemap.xml/+server.ts`                  | Vorgerenderte Sitemap der öffentlichen Seiten (`src/lib/seo/sitemap.ts`)                                                                                                                                       |
| `src/routes/impressum/+server.ts`                    | 301-Weiterleitung auf `https://appool.de/impressum`                                                                                                                                                            |
| `src/lib/site.ts`                                    | Feste Origin `SITE_ORIGIN`, Impressum-URL, Betreiberdaten für die Datenschutzerklärung                                                                                                                         |
| `static/app-icon.svg`                                | Icon-Quelle für `@vite-pwa/assets-generator`, s. ADR "Branding-Assets" oben                                                                                                                                    |
| `pwa-assets.config.ts`                               | Bild und Preset der PWA-Icons, gelesen vom Script `prebuild` und von `withPwa`, s. ADR "Branding-Assets" oben                                                                                                  |
| `src/lib/pwa/listGeneratedPwaAssets.ts`              | Reine Funktion: Dateinamen der erzeugten PWA-Icons zu einem Preset (Build-Guard in `vite.config.ts`)                                                                                                           |
| `e2e/`                                               | Playwright-Tests + `fixtures/photo-with-gps.jpg` bzw. `.heic` (EXIF-Testbilder)                                                                                                                                |
| `scripts/generate-e2e-fixture.mjs`                   | Einmaliges Setup-Skript für das EXIF-Testbild — nicht Teil der App                                                                                                                                             |
| `src/lib/ui/onPhotoStyles.ts`                        | Klassenfolgen für Flächen, Plaketten und Bedienelemente über einem Foto (`onPhotoSurface`, `onPhotoBadge`, `onPhotoControl`)                                                                                   |
| `docs/design/prototyp.html`                          | Klickbarer Prototyp des Design-Systems, Referenz für Tokens und Zustände                                                                                                                                       |
| `scripts/generate-screenshots.mjs`                   | Erzeugt die README-Screenshots aus dem Production-Build (`npm run screenshots`)                                                                                                                                |
| `scripts/generate-og-image.mjs`                      | Erzeugt das Link-Vorschaubild `static/og-image.png` (`npm run og-image`), s. ADR "Link-Vorschau" oben                                                                                                          |

## Kommandos

```bash
npm run dev        # Dev-Server
npm run build      # Production-Build
npm run preview    # Production-Build lokal ansehen
npm run check      # svelte-check (Typprüfung)
npm run lint       # Prettier --check + ESLint
npm run format     # Prettier --write
npm run test:unit  # Vitest (Unit- + Komponententests, Node- und Browser-Projekt)
npm run test:e2e   # Playwright (installiert Browser, baut + startet die App)
npm run test       # test:unit + test:e2e
npm run screenshots # README-Screenshots aus dem Production-Build
npm run og-image    # Link-Vorschaubild static/og-image.png neu erzeugen
```

## Coding-Konventionen

- Business-Logik (E-Mail-Template, EXIF-Parsing, Geocoding-Fallback, Validierung,
  Bildkompression) liegt als reine, framework-unabhängige Funktion in `src/lib/` und wird ohne
  Rendering-Overhead per Vitest getestet. `.svelte`-Dateien bleiben dünn: Markup, Bindings,
  Aufruf der `src/lib/`-Funktionen.
- Svelte 5 Runes (`$state`, `$derived`) statt `svelte/store` für reaktiven State — kein
  externes State-Management nötig.
- `interface` für Objektformen, `type` nur für Union/Intersection; `import type` für reine
  Typ-Importe.
- **Kommentare in zwei klar getrennten Rollen.** Ein JSDoc-Block (`/** … */`) über einer Funktion,
  Konstante, Komponente oder Prop beschreibt in ein bis zwei Sätzen, **was** sie tut — VS Code
  zeigt das beim Hover und in der Autocomplete an. Ein Inline-Kommentar (`//`) steht direkt an der
  betroffenen Zeile und erklärt das **Warum**: Workarounds, Browser-Eigenheiten, Svelte-Runes-
  Besonderheiten, bewusste Abweichungen. Keine Typ-Tags (`@param {string}`, `@returns {boolean}`) —
  die Typen liefert TypeScript bereits, redundante Tags veralten still. `@param` nur, wenn es
  Semantik ergänzt, die der Parametername nicht hergibt. Kommentare, die den Code lediglich
  paraphrasieren, gehören nicht in die Codebase. Kommentare beschreiben den aktuellen Stand, keine
  Vorgeschichte („früher …“, „nicht mehr …“) — die gehört in die Commit-Message.
- Kein Mocking-Framework (kein MSW): Netzwerkaufrufe in Vitest über `vi.fn()`/`vi.mock()`,
  in Playwright über `page.route()`.
- Jede zusätzliche Dependency muss begründet werden — vor dem Hinzufügen prüfen, ob
  Web-Standard-APIs (Canvas, Fetch, IndexedDB) ausreichen.
- Jeder externe Aufruf (Geocoding, E-Mail-Versand) braucht sichtbares Nutzer-Feedback bei
  Fehlern; Formulardaten dürfen bei einem Fehlschlag nicht verloren gehen (siehe
  `ReportForm.svelte`: Fehlerpfad behält den State, kein Reset).
- Farben ausschließlich als `oklch()` — kein `#hex`, `rgb()`/`rgba()`, `hsl()`/`hsla()` oder
  benannte CSS-Farben (`white`, `red`, …) mehr. Neue Design-Tokens gehören in den
  `@theme`-Block in `src/routes/layout.css`; Komponenten referenzieren ausschließlich diese
  Tokens über Tailwind-Utility-Klassen, nie rohe Farbwerte im Markup. Ausgenommen sind Eingaben
  für die Bildverarbeitung: `pwa-assets.config.ts` und `scripts/generate-plate-fixture.mjs`.
- **Mobile Schriftskala.** `src/routes/layout.css` überschreibt unterhalb des `sm`-Breakpoints die
  Tailwind-Größen (`text-lg` 17 px = iOS Body, `text-base` 15 px = Subheadline, `text-sm` 13 px,
  Überschriften proportional kleiner); ab `sm` gelten die Tailwind-Standardwerte. Komponenten
  nutzen weiter nur die `text-*`-Klassen. Eingaben bleiben mit `text-lg` bei mindestens 16 px
  (Safari-Autozoom). Eingabefelder sind mindestens 48 px hoch (`min-h-12`), Kapsel-Buttons 50 px
  (`min-h-12.5`), Listenzeilen 48 px (`group-row`).
- **Gruppen statt Karten.** Inhalte liegen in `group-inset`-Gruppen mit `section-header` darüber;
  Zeilen einer Gruppe sind direkte Geschwister mit `group-row`, damit die Haarlinie entsteht.
  Keine eigenen Schatten, Ränder oder Radien für Karten.

## Städte

Die App meldet an die Bußgeldstellen von Köln, Bonn, Siegburg, Oldenburg und Stuttgart. Jede Stadt ist ein Eintrag in
`CITIES` (`src/lib/config/cities.ts`) mit `id`, `label`, Postleitzahlen (`postcodes`),
Suchrechteck (`autocompleteRectangle`), `buildEmailBody` und optional `legalDeclaration` und `notesHint`.

- **Stadt pro Fahrzeug, aus der PLZ mit manueller Überschreibung.** `resolveVehicleCity`
  (`src/lib/config/resolveCity.ts`) nimmt `VehicleEntry.cityId`, falls gesetzt, sonst die Stadt
  der Tatort-PLZ. Die PLZ-Listen sind explizit, weil 50xxx auch Hürth, Frechen, Brühl, Pulheim
  und Wesseling enthält. Köln ohne 51373 (Leverkusen) und 51467 (Bergisch Gladbach), obwohl je
  ein bis zwei Kölner Straßen dort liegen; dafür gibt es die Auswahl „Bußgeldstelle“ im
  Tatort-Block (Automatisch und alle Städte). Eine manuelle Wahl bleibt bestehen, solange
  sich die PLZ nicht ändert; passt sie nicht zur PLZ, zeigt die App einen Hinweis, blockiert aber
  nicht. Ändert sich die PLZ (Eingabe, Adressvorschlag, Foto-Standort) auf eine vollständige PLZ
  einer anderen Stadt als die manuelle Wahl, verwirft die App die Wahl, springt auf „Automatisch“
  und meldet den Wechsel („Bußgeldstelle wegen der PLZ auf Siegburg gewechselt.“, per
  `aria-describedby` am Feld; zugeklappt steht er in der Kompaktzeile des Tatort-Blocks und der
  Fahrzeug-Karte). Der Wechsel läuft in `VehicleBlock.svelte`, nicht im Tatort-Block: Die PLZ
  wechselt auch bei zugeklappter Karte (verspätete Foto-Adresse), und der Hinweis übersteht das
  Zuklappen. Den Zustand (`CitySwitchState`: letzte PLZ und Hinweis) hält `ReportForm.svelte` je
  Fahrzeug-id (`citySwitches`, wie `collapsedVehicles`) und reicht ihn per `bind:citySwitch` an
  die Karte; so übersteht er den Neuaufbau beim Wechsel zwischen Mobil- und Desktopansicht, und
  ein PLZ-Wechsel geht dabei nicht verloren. Der Hinweis endet mit der nächsten PLZ-Änderung oder
  wenn der Melder die Bußgeldstelle selbst wählt. Eine unvollständige oder unbekannte PLZ ändert
  nichts. Die Regeln sind reine Funktionen in `src/lib/config/citySelection.ts`; die Komponenten
  rufen sie nur. Die Stadt-Hinweise stehen in `CityStatusNotice.svelte`: Die Live-Region
  (`role="status"`) steht dauerhaft im DOM und nur der Inhalt wechselt, weil Screenreader eine
  Region, die erst mit ihrem Inhalt entsteht, nicht ansagen (WCAG 4.1.3). Nur die jeweils sichtbare
  Ansicht (Rumpf, Zusammenfassung des Tatort-Blocks oder zugeklappte Karte) trägt eine Region, damit
  nichts doppelt angesagt wird und keine ids doppelt vorkommen.
- **Bußgeldstelle ohne Empfänger** meldet der Tatort-Block schon an der Auswahl („Für die Bußgeldstelle Köln ist kein
  Empfänger hinterlegt. Diese Anzeige kann nicht gesendet werden.“, `describeMissingRecipient`,
  per `aria-describedby` am Feld), nicht erst in Vorschau und Bestätigungsdialog. Auch die
  zugeklappte Karte zeigt den Hinweis (eigene Live-Region, nur eine Ansicht gleichzeitig). Der Satz
  „Für die Bußgeldstelle X ist kein Empfänger hinterlegt.“ kommt überall aus
  `describeCitiesWithoutRecipient` (Tatort-Block, Vorschau, Bestätigungsdialog,
  `submitVehicleReports`, `api/send`); Zusätze wie „Diese Anzeige kann nicht gesendet werden.“
  hängt der jeweilige Kontext getrennt an.
- **Empfänger und Stadt je Fahrzeug** bestimmt `resolveVehicleRecipient`
  (`src/lib/report/resolveVehicleRecipient.ts`) an einer Stelle; Vorschau, Bestätigungsdialog und
  Versand nutzen sie. Ein Fahrzeug ohne Stadt oder Empfänger sendet `submitVehicleReports` nicht;
  das Ergebnis trägt dann einen `skipReason`. Das Formular nennt ihn unter „Nicht gesendet“ und
  bittet nur für Fahrzeuge mit gescheitertem Versand um einen neuen Versuch (`describePartialSend`);
  wurden alle Fahrzeuge übersprungen, steht der Grund statt einer Wiederholungsaufforderung
  (`describeNothingSent`). Antwortet `api/send` mit 503 und einem Grund, reicht `sendClient.ts`
  ihn als `blockedReason` weiter (Antwort-Body als `unknown` geprüft); `submitVehicleReports`
  macht daraus einen `skipReason`, sodass kein „erneut versuchen“ erscheint. Den Modus hält
  `sendReports` beim Start des Versands fest und bindet den Empfänger daran, damit ein
  Moduswechsel mitten im Versand Empfänger und Modus nicht auseinanderlaufen lässt.
- **Entwurf mit entfernten Angaben:** Beim Fortsetzen entfernt `prepareVehiclesForResume`
  (`src/lib/history/draftResume.ts`) veraltete Verstoßart-ids, einen abgedeckten
  Auffangtatbestand und eine unbekannte manuelle Bußgeldstelle und meldet jede entfernte Angabe als Hinweis über dem Formular (dauerhafte Live-Region
  `role="status"`, nur der Inhalt wechselt).
  Unbekannte ids nennt der Hinweis ohne Label. Die Hinweise tragen keine Fahrzeugnummer; `describeResumeNotice` setzt „Fahrzeug N:“ bei mehreren Fahrzeugen aus der aktuellen Position ein, sie bleibt also nach dem Entfernen eines Fahrzeugs richtig. `findPendingResumeNotices` nimmt einen Hinweis zurück,
  sobald der Melder die Angabe neu gesetzt (eine Verstoßart gewählt, die nicht zum übrig gebliebenen
  Rest des Entwurfs gehörte; Bußgeldstelle) oder das Fahrzeug entfernt hat; bloßes Abwählen einer
  übrig gebliebenen Verstoßart erledigt den Hinweis nicht; das Formular ersetzt seine Liste durch das Ergebnis, ein erledigter Hinweis kehrt
  also nicht wieder (etwa nach Rücksetzen auf „Automatisch“). Den Bußgeldstellen-Hinweis erledigt
  außerdem das Wählen in der Auswahl (`dismissResumeNotices`, `change`-Ereignis). Der bloße Fokus
  lässt ihn stehen: Er hängt per `aria-describedby` an der Auswahl und wird erst beim Fokus
  vorgelesen. Wählt der Melder denselben Wert erneut, feuert kein `change`; dann bleibt der
  Hinweis, bis er einen anderen Wert wählt.
- **Verstoßart-ids behalten ihre Bedeutung:** Wird eine Verstoßart enger gefasst, bekommt die
  präzise Fassung eine neue id; die alte steht in `LEGACY_INCIDENT_TYPES` (nicht auswählbar, aber
  über `KNOWN_INCIDENT_TYPES` auflösbar). So zeigen Entwurf und Historie den Text von damals.
  Betroffen sind `kreuzung` (→ `kreuzung-davor`), `fussgaengerueberweg` (→
  `fussgaengerueberweg-auf`) und `radweg` (→ `radweg-beschildert`).
- **Tatort außerhalb aller Städte** ohne Auswahl ist ein Validierungsfehler an der PLZ.
- **Server vertraut dem Client nicht:** `api/send` löst die Stadt selbst auf; eine unbekannte
  `cityId`, eine PLZ außerhalb aller Städte oder eine nicht auswählbare Verstoßart (auch eine
  veraltete id) ergibt 400; die Prüfung der Verstoßart steckt in `validateVehicleFields`, gilt also
  auch im Formular.
- **Empfänger:** Die Seite bekommt alle Empfänger je Stadt und Modus (`+page.server.ts`,
  `RecipientEmails`). Vorschau und Bestätigungsdialog zeigen je Fahrzeug den Empfänger seiner
  Stadt; bei mehreren Städten listet der Dialog alle Bußgeldstellen.
- **Leere Empfänger-Variable sperrt nur ihre Stadt:** `src/env.ts` verlangt die Variablen
  (der Build bricht ohne sie ab), erlaubt aber leere Werte. Zur Laufzeit liefert
  `getRecipientEmail` dann `null`; `+page.server.ts` loggt Stadt und Modus per `console.error`
  (ohne Adressen) und reicht `null` an die Seite weiter. Vorschau und Bestätigungsdialog
  (`listCitiesWithoutRecipient`) nennen vor dem Absenden, dass kein Empfänger hinterlegt ist; hat kein Fahrzeug einen Empfänger,
  zeigt der Dialog statt der Empfängerliste nur diese Meldung und sperrt „Jetzt senden“ (der Button
  verweist per `aria-describedby` auf den Grund);
  `submitVehicleReports` sendet diese Fahrzeuge nicht (`skipReason`), und `api/send` antwortet
  mit 503 statt zu senden. Köln und die übrigen Städte bleiben nutzbar.
- **Belehrung:** Verlangt eine Stadt eine Belehrung (`legalDeclaration`, aktuell nur Siegburg),
  erscheint unter den Vorfällen eine Pflicht-Checkbox mit dem vollen Text, sobald ein Fahrzeug an
  diese Stadt geht. Die Bestätigung wird nicht im Entwurf gespeichert und entfällt, sobald kein Fahrzeug mehr an eine
  Stadt mit Belehrung geht (`keepLegalDeclarationConfirmation`) oder eine neue Meldung beginnt. Solange
  die Stadt eines Fahrzeugs offen ist (PLZ beim Tippen unvollständig), bleibt sie bestehen; der Server prüft sie
  erneut (`legalDeclarationConfirmed`), und die Belehrung steht vor der Grußformel in der E-Mail.

- **Tests erreichen keine Behörde:** E2E-Tests und Screenshots übergeben Platzhalter-Empfänger
  (`*@example.org`) und einen Dummy-Key aus `e2e/testEnvironment.ts` per `--var`, was die lokale
  `.env` überstimmt. Der Brevo-Mock lehnt jede andere Empfänger-Domain mit 403 ab
  (`e2e/brevo-mock-guard.e2e.ts`), und im Vitest-Server-Projekt wirft ungestubbtes `fetch`
  (`src/vitest-server-setup.ts`).

### Vorgaben aus dem Siegburger Formular

Stand 2026-12-16, Quelle: Formular „Fremdanzeige“ der Stadt Siegburg (`Fremdanzeige-F.pdf`),
Annahme per E-Mail an `fremdanzeigen@siegburg.de`. Das Formular verlangt:

- die Belehrung nach § 105 Abs. 1 OWiG i. V. m. § 469 StPO über die Kostentragung bei
  vorsätzlich oder leichtfertig unwahrer Anzeige und die ausdrückliche Bestätigung, dass die
  Angaben wahr sind, auch für eine Hauptverhandlung;
- je Verstoß die Tatbestandsnummer (für alle Städte umgesetzt, s. „Bußgeld-Schätzung“);
- einige Verstoßarten, die das Formular nennt (Bewohnerparken, Parkscheibe, Parkflächenmarkierung,
  Behinderung durch mangelnde Sorgfalt); sie gelten für alle Städte.

Eine Unterschrift verlangt die App nicht. Ob die E-Mail ohne Unterschrift reicht, ist mit dem
Ordnungsamt Siegburg noch nicht geklärt.

### Oldenburg und Stuttgart

Stand 2026-12-25. Stuttgart nennt öffentlich eine eigene E-Mail-Adresse für Privatanzeigen.
**Offen:** Oldenburg bestätigt nicht öffentlich, dass es formlose Anzeigen per E-Mail annimmt.

- **Oldenburg (Oldb):** `bussgeld@stadt-oldenburg.de`, laut Serviceportal der Stadt die Adresse der
  Bußgeldstelle für Stellungnahmen mit Fotos. Vorgaben für Privatanzeigen sind nicht veröffentlicht.
  Das Label trägt den Zusatz „(Oldb)“, damit niemand die Bußgeldstelle für Oldenburg in Holstein
  (PLZ 23758) wählt. Einen zweiten Zeugen, wie ihn die Stadt
  2014 laut Presse verlangte, fragt die App nicht ab: Fotos gelten als ausreichender Beleg.
- **Stuttgart:** `privatanzeigen32-12@stuttgart.de`. Laut
  [Begriffserklärungen der Bußgeldstelle](https://www.stuttgart.de/organigramm/leistungen/ordnungswidrigkeiten-und-bussgeldverfahren-begriffserklaerungen-von-a-bis-e)
  nimmt die Stadt dort Anzeigen von Privatpersonen „in Einzelfällen“ und „bei präzisen Angaben zum
  Tatgeschehen“ entgegen; anonyme Anzeigen verfolgt sie nicht. Das
  [Merkblatt](https://www.stuttgart.de/medien/ibs/32-12_info-erstattung_privatanzeigen.pdf) (Mai 2025)
  verlangt Tatzeit, Name und Anschrift, Kennzeichen, Beschreibung, Beweisfoto und den genauen Tatort
  samt Straßenseite. Die Straßenseite hat kein eigenes Feld: `City.notesHint` zeigt an „Weitere
  Angaben zum Vorfall“ einen Hinweis, sobald die Anzeige an Stuttgart geht. Er blockiert das Absenden
  nicht.
- **PLZ 70629** (Flughafen) zählt zu Stuttgart, weil das Straßenverzeichnis der Stadt sie führt.

### Weitere Stadt hinzufügen

1. In `src/lib/config/cities.ts` einen Eintrag in `CITIES` mit PLZ-Liste (amtliche Quelle im
   Kommentar) und Suchrechteck ergänzen; `legalDeclaration` und `notesHint` nur, wenn die Stadt sie braucht.
   `CityId` (Union der Stadt-ids in `cities.ts`; `CITIES` muss genau diese Schlüssel führen) zwingt dazu, die Stadt in den Empfänger-Tabellen von
   `cities.server.ts` zu ergänzen: Sonst scheitert die Typprüfung.
2. In `src/env.ts` eine Variable `RECIPIENT_EMAIL_LIVE_<STADT>` deklarieren und in
   `src/lib/config/cities.server.ts` eintragen; außerdem in `.env.example`, `.github/workflows/ci.yml`,
   `e2e/testEnvironment.ts` (Platzhalter `*@example.org`) und als Platzhalter in Workers Builds.
3. Texte anpassen: Claim in `src/lib/seo/claim.ts` (danach `npm run og-image`), `AppModeDialog.svelte`,
   FAQ, Datenschutzerklärung, README und `description` in `package.json`.

## Umgebungsvariablen

| Variable                         | Zweck                                                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `BREVO_API_KEY`                  | API-Key für den E-Mail-Versand über Brevo.                                                                           |
| `EMAIL_FROM`                     | Feste Absenderadresse (bei Brevo verifizierter Einzel-Sender oder Domain). Produktion: `blitz-knoellchen@appool.de`. |
| `RECIPIENT_EMAIL_DEMO`           | Empfänger im Demo-Modus (interne Test-Adresse), s. ADR "Live-Modus als Standard" oben.                               |
| `RECIPIENT_EMAIL_LIVE_KOELN`     | Empfänger im Live-Modus für Köln (`bussgeldstelle@stadt-koeln.de`).                                                  |
| `RECIPIENT_EMAIL_LIVE_BONN`      | Empfänger im Live-Modus für Bonn (`stvo@bonn.de`).                                                                   |
| `RECIPIENT_EMAIL_LIVE_SIEGBURG`  | Empfänger im Live-Modus für Siegburg (`fremdanzeigen@siegburg.de`).                                                  |
| `RECIPIENT_EMAIL_LIVE_OLDENBURG` | Empfänger im Live-Modus für Oldenburg (`bussgeld@stadt-oldenburg.de`).                                               |
| `RECIPIENT_EMAIL_LIVE_STUTTGART` | Empfänger im Live-Modus für Stuttgart (`privatanzeigen32-12@stuttgart.de`).                                          |
| `GEOAPIFY_API_KEY`               | API-Key für Geoapify (Reverse-Geocoding und Adress-Autocomplete).                                                    |
| `BREVO_API_URL`                  | Optional, nur für E2E-Tests: leitet den Versand auf den lokalen Brevo-Mock um. Gehört nicht nach Cloudflare.         |
| `SEND_LIMIT_PER_MINUTE`          | Optional, nur für E2E-Tests: ersetzt das Rate-Limit-Binding von `/api/send` durch einen Zähler im Speicher.          |

Alle Variablen sind in `src/env.ts` per `defineEnvVars` deklariert und werden zur Laufzeit
gelesen. In Produktion stehen sie als Secrets am Worker (`wrangler secret put`), lokal in `.env`
oder `.dev.vars`. `BREVO_API_URL` und `SEND_LIMIT_PER_MINUTE` werden geprüft (ungültige Werte
brechen den Start ab, statt still auf den Standard zurückzufallen). Ohne `schema` muss eine Variable gesetzt sein,
darf aber leer sein.

Immer über `.env.example` dokumentieren, echte Werte nie committen. Serverseitige Secrets
ausschließlich über `$app/env/private` einbinden (siehe `cities.server.ts`,
`api/send/+server.ts`, `api/geocode/+server.ts`), niemals mit `public: true` deklarieren.

## Umstieg von React/Next.js

Dieses Projekt ist technisch ein Umstieg von einem ursprünglich React/Next.js-basierten Setup
auf SvelteKit. Wichtige Entsprechungen für die Wartung ohne tiefe Svelte-Vorerfahrung:

- **Dateibasiertes Routing:** `src/routes/**/+page.svelte` entspricht Next.js'
  `app/**/page.tsx`; `src/routes/**/+server.ts` entspricht einem Next.js Route Handler
  (`app/api/.../route.ts`).
- **`load`-Funktionen** (`+page.ts`/`+page.server.ts`) übernehmen die Rolle von Server
  Components/`getServerSideProps`: Daten werden vor dem Rendern geladen und der Komponente als
  `data`-Prop übergeben. In diesem Projekt wird das aktuell nicht gebraucht — Formular und
  Historie laden clientseitig (IndexedDB ist ohnehin nur im Browser verfügbar).
- **Runes** (`$state`, `$derived`, `$effect`) ersetzen React-Hooks (`useState`, `useMemo`,
  `useEffect`) für reaktiven State in `.svelte`- bzw. `.svelte.ts`-Dateien.
- **Env-Trennung:** `$app/env/private` (nur Server, nie im Bundle) vs. `$app/env/public`
  (auch Client, nur für Variablen mit `public: true` in `src/env.ts`) — strikter als Next.js'
  `NEXT_PUBLIC_`-Konvention; ein versehentlicher Client-Import von `$app/env/private` schlägt
  beim Build fehl statt still Secrets zu leaken (Grund für die Trennung
  `cities.ts`/`cities.server.ts`).

## Bekannte Tooling-Einschränkung

Lighthouse ≥ v12 hat die eigenständige PWA-Kategorie entfernt (kein Score mehr dafür). Die
ursprünglich geforderten PWA-Anforderungen werden stattdessen manuell verifiziert: Manifest
unter `/manifest.webmanifest` (Name, Icons 192/512/maskable, `display: standalone`) und
Service-Worker-Generierung beim Build (`@vite-pwa/sveltekit`, siehe Build-Output).

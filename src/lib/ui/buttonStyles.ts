/**
 * Gemeinsame Form aller Kapsel-Buttons: mindestens 50 px hoch (Zielgröße ≥ 44 px, SC 2.5.5),
 * voll gerundet, Text zentriert. Die Display-Art legt der Aufrufer fest (`flex`, `block` …), damit
 * sich keine zwei Display-Klassen widersprechen.
 */
const capsule =
	'min-h-12.5 items-center justify-center rounded-pill px-5 text-center text-lg font-semibold';

/**
 * Klassen für die primäre Aktion eines Bildschirms. Ein Button, der noch nicht auslösen soll,
 * bekommt `aria-disabled="true"` statt `disabled`: Er bleibt fokussierbar und erklärt per Klick
 * oder `aria-describedby`, was fehlt. Dann wirkt er als Kontur ohne Füllung.
 */
// *-button-Farbtokens statt primary-600: Im Dark Mode ist die Fläche hell und trägt dunklen Text
// (on-primary), siehe layout.css.
export const buttonPrimary = `${capsule} border-2 border-transparent bg-primary-button text-on-primary not-aria-disabled:hover:bg-primary-button-hover disabled:opacity-50 aria-disabled:border-border aria-disabled:bg-transparent aria-disabled:text-ink-muted`;

/** Klassen für nachgeordnete Aktionen — gleiche Größe wie buttonPrimary, nur als Kontur. */
export const buttonSecondary = `${capsule} border-2 border-primary-500 text-primary-600 hover:bg-pressed`;

/** Klassen für die endgültige Bestätigung einer destruktiven Aktion. */
export const buttonDestructive = `${capsule} border-2 border-transparent bg-destructive-button text-on-primary`;

/** Klassen für Buttons, die einen Bestätigungsdialog für eine destruktive Aktion öffnen. */
// Kontur ohne Füllfarbe: signalisiert „Vorsicht", ohne bereits wie die finale Bestätigung im
// Dialog (buttonDestructive) auszusehen.
export const buttonDestructiveSecondary = `${capsule} border-2 border-error-fg text-error-fg hover:bg-pressed`;

/**
 * Klassen für eine Aktion als ganze Zeile einer Gruppe („Bearbeiten“, „Vorschau“, „Fertig“ …):
 * Akzentfarbe statt Kapsel, wie ein Link in einer Liste. Gesperrt tritt sie grau zurück.
 */
export const rowAction =
	'group-row w-full text-left text-lg font-semibold text-primary-600 not-disabled:hover:bg-pressed not-disabled:active:bg-pressed disabled:cursor-not-allowed disabled:text-ink-muted';

/**
 * Klassen für eine destruktive Aktion als reiner Text-Button (z. B. „Zurücksetzen“ neben dem
 * primären Button): gleiche Höhe, aber ohne Kontur, damit er optisch zurücktritt.
 */
export const buttonTextDestructive =
	'min-h-12.5 items-center justify-center rounded-pill px-3 text-center text-lg font-medium text-error-fg hover:bg-pressed';

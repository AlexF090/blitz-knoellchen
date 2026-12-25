<script lang="ts">
	/**
	 * FAQ-Seite: häufige Fragen als Accordion, getrennt nach Allgemeinem und Datenschutz.
	 * Die Antworten stehen als Snippets am Ende der Datei.
	 */
	import { resolve } from '$app/paths';
	import type { AccordionItem } from '#lib/components/Accordion.svelte';
	import Accordion from '#lib/components/Accordion.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { FINE_CATALOG_DATE } from '#lib/fines/fineCatalog.ts';

	const generalItems: AccordionItem[] = [
		{
			id: 'was-macht-die-app',
			question: 'Was macht diese App, und muss ich dafür bezahlen?',
			answer: appSnippet
		},
		{
			id: 'mehrere-fahrzeuge',
			question: 'Kann ich mehrere Falschparker oder Fahrzeuge in einem Durchgang melden?',
			answer: mehrereFahrzeugeSnippet
		},
		{
			id: 'nach-dem-absenden',
			question: 'Was passiert, nachdem ich die Anzeige abgeschickt habe?',
			answer: nachDemAbsendenSnippet
		},
		{
			id: 'bussgeld',
			question: 'Woher kommen die Bußgeldbeträge, und sind sie verbindlich?',
			answer: bussgeldSnippet
		},
		{
			id: 'staedte',
			question: 'Für welche Städte funktioniert die App, und wohin geht meine Anzeige?',
			answer: staedteSnippet
		},
		{
			id: 'belehrung-siegburg',
			question: 'Warum muss ich bei Anzeigen in Siegburg eine Belehrung bestätigen?',
			answer: belehrungSiegburgSnippet
		},
		{
			id: 'strassenseite-stuttgart',
			question: 'Was muss ich bei Anzeigen in Stuttgart beachten?',
			answer: stuttgartSnippet
		},
		{
			id: 'eingangsbestaetigung',
			question: 'Bekomme ich eine Eingangsbestätigung der Bußgeldstelle?',
			answer: eingangsbestaetigungSnippet
		}
	];

	const privacyItems: AccordionItem[] = [
		{
			id: 'verantwortlich-und-daten',
			question: 'Wer ist verantwortlich, und welche Daten verarbeitet die App überhaupt?',
			answer: verantwortlichUndDatenSnippet
		},
		{
			id: 'uebersicht-dienste',
			question: 'Wer bekommt welche Daten, wo werden sie gespeichert und wie lange?',
			answer: uebersichtSnippet
		},
		{
			id: 'foto-und-standort',
			question: 'Verlässt mein Foto mein Gerät, und woher weiß die App, wo der Verstoß war?',
			answer: fotoUndStandortSnippet
		},
		{
			id: 'personen-unkenntlich',
			question: 'Wie mache ich unbeteiligte Personen auf dem Foto unkenntlich?',
			answer: personenUnkenntlichSnippet
		},
		{
			id: 'versand-und-speicherung',
			question: 'Was passiert mit meinen Daten beim Versand, und speichert die App etwas lokal?',
			answer: versandUndSpeicherungSnippet
		}
	];
</script>

<svelte:head>
	<title>FAQ – Blitz-Knöllchen</title>
</svelte:head>

<PageHeader linkHref={resolve('/')} linkLabel="Zurück" linkIcon="back" contentWidth="reading" />
<main
	id="main"
	tabindex="-1"
	class="reading-container flex min-h-screen flex-col gap-4 pt-4 pb-8 text-lg text-ink outline-none"
>
	<h1 class="pt-2 text-large-title font-bold text-ink">FAQ</h1>

	<div class="flex flex-col gap-6">
		<section class="flex flex-col gap-2">
			<h2 class="section-header">Allgemein</h2>
			<Accordion items={generalItems} />
		</section>

		<section class="flex flex-col gap-2">
			<h2 class="section-header">Datenschutz</h2>
			<Accordion items={privacyItems} />
		</section>
	</div>
</main>

{#snippet appSnippet()}
	<p>
		Blitz-Knöllchen ist der schnellste Weg, einen Falschparker in Köln, Bonn, Siegburg, Oldenburg
		oder Stuttgart formlos bei der Bußgeldstelle der Stadt anzuzeigen: Foto machen – Datum, Uhrzeit
		und Adresse werden automatisch ausgelesen und vorausgefüllt –, kurz prüfen, absenden. Erkennt
		die App die Adresse einmal nicht, trägst du Straße, Hausnummer, PLZ und Ort einfach manuell ein;
		beim Tippen schlägt sie dir passende Adressen vor. Die App wird privat und nicht-gewerblich
		betrieben, für dich entstehen keine Kosten.
	</p>
{/snippet}

{#snippet mehrereFahrzeugeSnippet()}
	<p>
		Ja. Füge im selben Formular beliebig viele Fahrzeuge hinzu – je mit eigenem Foto, Verstoßart und
		Anmerkungen. Deine eigenen Angaben trägst du nur einmal ein; beim Absenden verschickt die App
		für jedes Fahrzeug automatisch eine eigene, vollständige Anzeige.
	</p>
{/snippet}

{#snippet nachDemAbsendenSnippet()}
	<p>
		Deine E-Mail-Adresse wird als Antwort- und Kopie-Empfänger (Bcc) hinterlegt, du bekommst also
		automatisch eine Kopie der Anzeige. Zusätzlich findest du sie in der Historie der App wieder,
		mit Vorschaubild und Eckdaten – gespeichert lokal auf deinem Gerät, nicht auf einem Server.
	</p>
{/snippet}

{#snippet bussgeldSnippet()}
	<p>
		Die Beträge sind unverbindliche Schätzungen ohne Gewähr. Sie beruhen auf den Regelsätzen des
		bundeseinheitlichen Bußgeldkatalogs (Stand {FINE_CATALOG_DATE}). Ob und in welcher Höhe ein
		Bußgeld verhängt wird, entscheidet allein die zuständige Behörde.
	</p>
	<p class="mt-2">
		Mehrere Verstöße eines Fahrzeugs zur selben Zeit werden nicht addiert: Es gilt der höchste
		Einzelbetrag (Tateinheit, § 19 OWiG). Angaben zu Behinderung oder gefährdeten Personen können
		den Betrag erhöhen, wenn die Behörde sie anerkennt; darum zeigt die App eine Spanne. Jede
		Anzeige ist ein eigenes Verfahren; die Summen über mehrere Anzeigen sind nur eine grobe
		Orientierung.
	</p>
	<h4 class="mt-4 font-semibold">Gebühren und Auslagen</h4>
	<p class="mt-2">
		Erlässt die Behörde einen Bußgeldbescheid, kommen zum Bußgeld Gebühren und Auslagen hinzu (§ 107
		OWiG): Die Gebühr beträgt 5 % der Geldbuße, mindestens 25 € und höchstens 7.500 €. Für die
		Zustellung des Bescheids kommen pauschal 3,50 € Auslagen dazu. Bei Parkverstößen sind das
		praktisch immer 25 € + 3,50 € = 28,50 €, weil 5 % erst ab 500 € Bußgeld mehr als 25 € ergeben.
	</p>
	<p class="mt-2">
		Beispiel: 70 € Bußgeld + 25 € Gebühr + 3,50 € Auslagen = 98,50 €. Bis einschließlich 55 €
		(Verwarnungsgeld, § 56 OWiG) fallen keine Gebühren an. Zeigt die App „0–28,50 €“, liegt die
		untere Grenze der Schätzung in diesem gebührenfreien Bereich, die obere darüber.
	</p>
	<p class="mt-2">Nicht in der Rechnung enthalten, aber möglich:</p>
	<ul class="mt-2 list-disc ps-6">
		<li>
			Bleibt der Fahrer unbekannt, kann statt eines Bußgelds ein Kostenbescheid an den Halter
			ergehen (§ 25a StVG): Gebühr 20 € zuzüglich Auslagen.
		</li>
		<li>
			Ein nicht bezahltes Verwarnungsgeld kann in einen Bußgeldbescheid mit Gebühren übergehen.
		</li>
		<li>Endet das Verfahren vor Gericht, fallen stattdessen Gerichtskosten an.</li>
	</ul>
	<p class="mt-2">
		Alle Angaben ohne Gewähr. Quelle:
		<a href="https://lxgesetze.de/owig/107" class="underline" rel="noopener noreferrer">
			§ 107 OWiG
		</a>.
	</p>
{/snippet}

{#snippet staedteSnippet()}
	<p>
		Die App meldet Verstöße in Köln, Bonn, Siegburg, Oldenburg und Stuttgart. Jede Anzeige geht an
		die Bußgeldstelle der Stadt, in der der Verstoß war; die App erkennt sie an der Postleitzahl des
		Tatorts. Bei mehreren Fahrzeugen kann so jedes an eine andere Stadt gehen. Am Stadtrand gehört
		eine Straße mitunter zu einer anderen Stadt als ihre Postleitzahl; dann wählst du unter
		„Bußgeldstelle“ im Tatort die richtige Stadt selbst aus. Vor dem Absenden zeigt die App, an
		welche Adresse die Anzeige geht.
	</p>
{/snippet}

{#snippet belehrungSiegburgSnippet()}
	<p>
		Die Stadt Siegburg verlangt in ihrem Formular für Fremdanzeigen eine Belehrung: Wer vorsätzlich
		oder leichtfertig eine unwahre Anzeige erstattet, dem können nach § 105 Abs. 1 OWiG in
		Verbindung mit § 469 StPO die Kosten des Verfahrens und die notwendigen Auslagen der Betroffenen
		auferlegt werden. Mit dem Haken bestätigst du, dass du die Belehrung gelesen hast, dass deine
		Angaben wahr sind und dass du sie im Fall einer Hauptverhandlung als Zeugin oder Zeuge
		bestätigen würdest. Die Belehrung steht dann auch in der E-Mail an die Stadt. Für die anderen
		Städte ist sie nicht nötig.
	</p>
{/snippet}

{#snippet stuttgartSnippet()}
	<p>
		Die Stadt Stuttgart möchte zum Tatort auch die Straßenseite wissen. Nenne sie unter „Weitere
		Angaben zum Vorfall“, z. B. „vor Hausnummer 12, stadteinwärts rechts“. Laut Merkblatt der Stadt
		erfährt die beschuldigte Person deinen Namen und über eine Akteneinsicht auch deine Anschrift.
	</p>
{/snippet}

{#snippet eingangsbestaetigungSnippet()}
	<p>
		Nein, nicht direkt. Bußgeldstellen wie die in Köln verschicken eine automatische
		Eingangsbestätigung an die Absenderadresse der E-Mail – das ist die Adresse dieser App, nicht
		deine. Dein Beleg ist die Kopie (Bcc), die du beim Versand automatisch bekommst. Antwortet dir
		ein Sachbearbeiter, landet die Antwort direkt bei dir, weil deine Adresse als Antwortadresse
		hinterlegt ist.
	</p>
	<p class="mt-2">
		Die Kölner Eingangsbestätigung weist darauf hin, dass Einsprüche gegen einen Bescheid per
		einfacher E-Mail unzulässig sind. Das betrifft nur Betroffene eines Bußgeldbescheids, nicht
		deine Anzeige.
	</p>
	<p class="mt-2">
		Der Betreiber bewahrt die Antworten der Bußgeldstelle 6 Monate auf und löscht sie danach. So
		lange dauert es bei Parkverstößen höchstens, bis ein Fall verjährt ist: 3 Monate, solange kein
		Bußgeldbescheid ergangen ist, nach einem Bescheid 6 Monate (§ 26 Abs. 3 StVG).
	</p>
{/snippet}

{#snippet verantwortlichUndDatenSnippet()}
	<p>
		Der Betreiber dieser App (Kontakt siehe
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung, Abschnitt 1</a>)
		verarbeitet vor allem drei Arten von Daten: die Foto-Metadaten deines Beweisfotos, die daraus
		ermittelte Adresse sowie deine Angaben beim Versand der Anzeige. Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung (Abschnitt 2)</a>.
	</p>
{/snippet}

{#snippet uebersichtSnippet()}
	<p>
		Der Betreiber dieser App hat keinen eigenen Server und keine Datenbank – die App „kennt" deine
		Anzeige also nicht automatisch. Überblick, wer was bekommt, wo es liegt und wie lange:
	</p>
	<div class="-mx-3 mt-2 overflow-x-auto px-3">
		<table class="w-full min-w-160 border-collapse text-sm">
			<thead>
				<tr class="border-b border-separator text-left">
					<th scope="col" class="py-2 pr-3 font-semibold">Stelle</th>
					<th scope="col" class="py-2 pr-3 font-semibold">Welche Daten</th>
					<th scope="col" class="py-2 pr-3 font-semibold">Speicherort</th>
					<th scope="col" class="py-2 pr-3 font-semibold">Speicherdauer</th>
					<th scope="col" class="py-2 font-semibold">Zugriff</th>
				</tr>
			</thead>
			<tbody>
				<tr class="border-b-hairline border-separator align-top">
					<td class="py-2 pr-3">Dein Gerät</td>
					<td class="py-2 pr-3">
						Profil (Name, Anschrift, E-Mail, ggf. Telefon), Historie, Formularentwurf
					</td>
					<td class="py-2 pr-3">IndexedDB deines Browsers</td>
					<td class="py-2 pr-3">Bis du sie selbst löschst (Entwurf: max. 7 Tage)</td>
					<td class="py-2">Nur du</td>
				</tr>
				<tr class="border-b-hairline border-separator align-top">
					<td class="py-2 pr-3">Geoapify</td>
					<td class="py-2 pr-3">GPS-Koordinaten bzw. eingetippter Adresstext</td>
					<td class="py-2 pr-3">Beim Anbieter, in der EU</td>
					<td class="py-2 pr-3">Nur zur Beantwortung der Anfrage</td>
					<td class="py-2">Geoapify als Dienstleister</td>
				</tr>
				<tr class="border-b-hairline border-separator align-top">
					<td class="py-2 pr-3">Brevo</td>
					<td class="py-2 pr-3">
						Vollständige Anzeige: Name, Anschrift, E-Mail, Kennzeichen, Tatort, Tatzeit, Verstoßart,
						Anmerkungen, Foto
					</td>
					<td class="py-2 pr-3">Bei Brevo (EU-Anbieter), zum Versand</td>
					<td class="py-2 pr-3">
						Logs: max. 1 Monat, dann automatisch gelöscht (vom Betreiber so eingestellt)
					</td>
					<td class="py-2">Brevo als Versanddienstleister</td>
				</tr>
				<tr class="border-b-hairline border-separator align-top">
					<td class="py-2 pr-3">
						Bußgeldstelle Köln, Bonn, Siegburg, Oldenburg oder Stuttgart (Stadt des Tatorts)
					</td>
					<td class="py-2 pr-3">Vollständige Anzeige inkl. Foto</td>
					<td class="py-2 pr-3">Bei der Bußgeldstelle</td>
					<td class="py-2 pr-3">Nach deren gesetzlichen Aufbewahrungspflichten</td>
					<td class="py-2">Die jeweilige Bußgeldstelle</td>
				</tr>
				<tr class="border-b-hairline border-separator align-top">
					<td class="py-2 pr-3">Postfach des Betreibers</td>
					<td class="py-2 pr-3">
						Antworten der Bußgeldstelle an die Absenderadresse der App, v. a. automatische
						Eingangsbestätigungen (Betreff ggf. mit Kennzeichen und Datum)
					</td>
					<td class="py-2 pr-3">E-Mail-Postfach bei Hetzner (Deutschland)</td>
					<td class="py-2 pr-3">6 Monate, so lange wie die Verjährung bei Parkverstößen</td>
					<td class="py-2">Betreiber</td>
				</tr>
				<tr class="align-top">
					<td class="py-2 pr-3">Cloudflare (Hosting)</td>
					<td class="py-2 pr-3">
						Technische Zugriffsdaten (z. B. IP-Adresse, Zeitpunkt); Formulardaten nur auf dem Weg zu
						Brevo
					</td>
					<td class="py-2 pr-3">Weltweites Netz von Cloudflare</td>
					<td class="py-2 pr-3">Protokolle 3 Tage, Zähler für den Missbrauchsschutz 1 Minute</td>
					<td class="py-2">Cloudflare</td>
				</tr>
			</tbody>
		</table>
	</div>
	<p class="mt-2">
		Du bekommst beim Versand automatisch eine Kopie, der Betreiber nicht – er sieht den Inhalt
		einzelner Anzeigen also nicht, nur die Antworten der Bußgeldstelle an die Absenderadresse (mehr
		zur empfangenden Bußgeldstelle in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung, Abschnitt 8</a>).
		Neben deinen eigenen Angaben werden zwangsläufig auch Daten der gemeldeten Person verarbeitet –
		Kennzeichen, Tatort, Tatzeit und das Beweisfoto, das ggf. auch die Person zeigt – ausschließlich
		zur Bearbeitung der Anzeige (<a href={resolve('/datenschutz')} class="underline">
			Datenschutzerklärung, Abschnitt 9
		</a>). Wie lange die Daten jeweils aufbewahrt werden, steht in der Tabelle oben; Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung (Abschnitt 11)</a>.
	</p>
{/snippet}

{#snippet fotoUndStandortSnippet()}
	<p>
		Nein, dein Foto verlässt dein Gerät nicht von selbst: Datum, Uhrzeit und GPS werden rein lokal
		aus den EXIF-Daten ausgelesen und vorausgefüllt, auch die Verkleinerung vor dem Versand läuft
		auf deinem Gerät (Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung, Abschnitt 3</a>). Für
		eine lesbare Adresse schickt die App nur die GPS-Koordinaten – bzw. beim manuellen Tippen den
		eingetippten Text – über einen eigenen Endpunkt an Geoapify, einen Anbieter mit Sitz und
		Verarbeitung in der EU (siehe Tabelle oben). Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung (Abschnitt 4)</a>.
	</p>
{/snippet}

{#snippet personenUnkenntlichSnippet()}
	<p>
		Tippe im Vorfall auf ein Foto und in der Leiste unten auf dem Foto auf „Verpixeln“. Zieh dann
		mit dem Finger oder der Maus ein Rechteck über das Gesicht oder die Person; der Bereich wird
		grob verpixelt. Zum genauen Treffen kannst du vorher heranzoomen. „Rückgängig“ nimmt den letzten
		Schritt zurück, solange die Ansicht offen ist. Das verpixelte Foto ersetzt das Original überall,
		in der Vorschau und in der Anzeige. Bis zum Absenden kannst du die Verpixelung mit „Verpixelung
		entfernen“ wieder aufheben, auch später oder nach einem Neuladen: Dafür bleibt das Original nur
		lokal im gespeicherten Entwurf auf deinem Gerät. Versendet wird ausschließlich die verpixelte
		Fassung; nach dem Absenden wird das Original gelöscht. Datum, Uhrzeit und Standort des Fotos
		bleiben in beiden Fassungen erhalten. Das Kennzeichen sollte natürlich sichtbar bleiben.
	</p>
{/snippet}

{#snippet versandUndSpeicherungSnippet()}
	<p>
		Beim Absenden gehen deine Formularangaben über einen eigenen Endpunkt an Brevo (EU-Anbieter),
		der die E-Mail in deinem Auftrag an die Bußgeldstelle der Stadt des Tatorts verschickt – dein
		E-Mail-Postfach oder -Passwort wird dafür nicht benötigt (Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung, Abschnitt 5</a>).
		Zusätzlich liegen dein Profil, die Historie und ein noch nicht abgesendeter Formularentwurf
		(max. 7 Tage, beim Öffnen der App kannst du ihn fortsetzen oder verwerfen) lokal in der
		IndexedDB deines Browsers, nicht auf einem Server. Wenn du Historie und Profil über „Sicherung
		&amp; Abgleich“ als Datei sicherst, liegt diese Datei bei dir (sie enthält persönliche Daten und
		Fotos) und wird nicht an uns übertragen. Details in der
		<a href={resolve('/datenschutz')} class="underline">Datenschutzerklärung (Abschnitt 6)</a>.
	</p>
{/snippet}

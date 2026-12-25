import { buildEmailBody } from '#lib/email/buildEmailBody.ts';
import type { IncidentFines } from '#lib/fines/estimateFine.ts';
import type { PreviousReport } from '#lib/history/previousReport.ts';

/**
 * Eine auswählbare Verstoßart mit Formular-Label und E-Mail-Satz.
 *
 * `emailLabel` und `description` dürfen die Platzhalter `{verb}` („hielt"/„parkte") und
 * `{noun}` („Halten"/„Parken") enthalten; sie richten sich nach dem Halte-/Parkverstoß des
 * Fahrzeugs (siehe `applyTimeModeWording`). `label` erscheint unverändert im Formular und trägt
 * keine Platzhalter.
 */
export interface IncidentType {
	id: string;
	label: string;
	/** Bezeichnung in der E-Mail, wenn sie vom Formular-Label abweicht. */
	emailLabel?: string;
	// Eigenständiger Satz, damit mehrere gewählte Verstoßarten in buildEmailBody zu einem
	// zusammenhängenden Text kombiniert werden können.
	description: string;
	/** Nur das Parken ist verboten, das Halten erlaubt: anzeigbar nur als Parkverstoß. */
	parkingOnly?: boolean;
	/**
	 * Auffangtatbestand für Behinderung: entfällt, sobald ein anderer gewählter Verstoß eine eigene
	 * Behinderungsstufe hat (siehe `findCoveredObstructionFallbackIds`).
	 */
	obstructionFallback?: boolean;
	/** Regelsätze nach Bußgeldkatalog; Grundlage der unverbindlichen Bußgeld-Schätzung. */
	fines: IncidentFines;
}

/** Eine Verstoßart, wie sie in der E-Mail erscheint. */
export interface EmailIncidentType {
	label: string;
	description: string;
	/** Tatbestandsnummer (TBNR) der Stufe, die die Umstände des Fahrzeugs erreichen. */
	catalogNumber: string;
}

/** Alle Werte, die in den E-Mail-Text einer einzelnen Fahrzeug-Anzeige einfließen. */
export interface EmailTemplateInput {
	firstName: string;
	lastName: string;
	addressStreet: string;
	addressPostcode: string;
	addressCity: string;
	email: string;
	phone?: string;
	date: string;
	time: string;
	endTime?: string;
	locationStreet: string;
	locationHouseNumber?: string;
	locationPostcode: string;
	locationCity: string;
	incidentTypes: EmailIncidentType[];
	licensePlate?: string;
	licensePlateCountry?: string;
	vehicleType?: string;
	make?: string;
	color?: string;
	notes?: string;
	/** Sätze zum Ausmaß der Behinderung, je Eintrag ein vollständiger Satz. */
	impairments?: string[];
	/** Nominalphrasen der gefährdeten Personengruppen für eine Aufzählung. */
	endangeredPersons?: string[];
	endangeredPersonsNote?: string;
	/** Frühere Meldungen gegen dasselbe Fahrzeug; nur gesetzt, wenn der Melder sie nennen will. */
	previousReports?: PreviousReport[];
	photoCount: number;
	vehicleIndex?: number;
	vehicleTotal?: number;
	/** Belehrung der zuständigen Stadt, die der Melder bestätigt hat (s. `City.legalDeclaration`). */
	legalDeclaration?: string;
}

/** Rechteck in WGS84-Koordinaten (Grad). */
export interface GeoRectangle {
	west: number;
	south: number;
	east: number;
	north: number;
}

/** Die id einer unterstützten Stadt; `CITIES` muss genau diese Schlüssel führen. */
export type CityId = 'koeln' | 'bonn' | 'siegburg' | 'oldenburg' | 'stuttgart';

/** Stadtspezifische Konfiguration: Zuständigkeitsgebiet, E-Mail-Vorlage und Belehrung. */
export interface City {
	id: CityId;
	label: string;
	/** Postleitzahlen des Stadtgebiets; eine Tatort-PLZ daraus ordnet das Fahrzeug der Stadt zu. */
	postcodes: ReadonlySet<string>;
	/** Umriss des Stadtgebiets für die Adresssuche. */
	autocompleteRectangle: GeoRectangle;
	buildEmailBody: (input: EmailTemplateInput) => { subject: string; body: string };
	/**
	 * Belehrung, die der Melder vor dem Absenden ausdrücklich bestätigt und die in der E-Mail
	 * steht; fehlt bei Städten, die keine verlangen.
	 */
	legalDeclaration?: string;
	/** Hinweis am Feld „Weitere Angaben zum Vorfall“ auf Angaben, die nur diese Stadt erwartet. */
	notesHint?: string;
}

// Regelsätze und TBNR: bundeseinheitlicher Tatbestandskatalog, geprüft über weg.li/charges
// (bkat_owi, 15. Auflage vom 22.08.2024), Stand FINE_CATALOG_DATE. Werte ohne Gewähr; die Behörde
// legt das Bußgeld fest. Zeitstufen („länger als 1 Stunde“ usw.) bildet die App nicht ab: Die
// Dauer steht in der Anzeige, die Behörde ordnet die Stufe selbst zu.
// Wo der Katalog für denselben Ort zwei Tatbestandsfamilien kennt (beschilderter oder
// unbeschilderter Radweg, auf oder vor dem Fußgängerüberweg), gibt es je Familie eine eigene
// Verstoßart, damit die TBNR in der Anzeige stimmt. Eine id behält ihre Bedeutung, weil Entwürfe
// und Historie sie speichern; eine präzisere Fassung bekommt eine neue id.
/**
 * Die auswählbaren Verstoßarten, für alle Städte gleich: StVO und Bußgeldkatalog gelten
 * bundesweit.
 */
export const INCIDENT_TYPES: IncidentType[] = [
	{
		id: 'halteverbot',
		label: 'Halten/Parken im Halteverbot',
		emailLabel: '{noun} im Halteverbot',
		description: 'Das Fahrzeug {verb} in einem durch Verkehrszeichen ausgewiesenen Halteverbot.',
		// Absolutes Halteverbot, Zeichen 283.
		fines: {
			stopping: {
				base: 20,
				obstruction: 35,
				catalogNumbers: { base: '141310', obstruction: '141311' }
			},
			parking: {
				base: 25,
				obstruction: 40,
				catalogNumbers: { base: '141312', obstruction: '141313' }
			}
		}
	},
	{
		id: 'parkverbot',
		label: 'Parken im Parkverbot',
		parkingOnly: true,
		description: 'Das Fahrzeug parkte in einem durch Verkehrszeichen ausgewiesenen Parkverbot.',
		// Eingeschränktes Halteverbot, Zeichen 286.
		fines: {
			parking: {
				base: 25,
				obstruction: 40,
				catalogNumbers: { base: '141322', obstruction: '141323' }
			}
		}
	},
	{
		id: 'gehweg',
		label: 'Halten/Parken auf dem Gehweg',
		emailLabel: '{noun} auf dem Gehweg',
		description: 'Das Fahrzeug {verb} auf dem Gehweg.',
		fines: {
			stopping: {
				base: 50,
				obstruction: 55,
				endangerment: 70,
				catalogNumbers: { base: '112050', obstruction: '112051', endangerment: '112552' }
			},
			parking: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '112454', obstruction: '112655', endangerment: '112658' }
			}
		}
	},
	{
		id: 'entgegen-fahrtrichtung',
		label: 'Halten/Parken entgegen der Fahrtrichtung',
		emailLabel: '{noun} entgegen der Fahrtrichtung',
		description: 'Das Fahrzeug {verb} entgegen der Fahrtrichtung am linken Fahrbahnrand.',
		// Kein eigener BKat-Tatbestand: Regelsätze für „linke Fahrbahnseite“.
		fines: {
			stopping: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '112040', obstruction: '112041' }
			},
			parking: {
				base: 15,
				obstruction: 25,
				catalogNumbers: { base: '112042', obstruction: '112043' }
			}
		}
	},
	{
		id: 'zweite-reihe',
		label: 'Halten/Parken in zweiter Reihe',
		emailLabel: '{noun} in zweiter Reihe',
		description: 'Das Fahrzeug {verb} in zweiter Reihe und behinderte den fließenden Verkehr.',
		fines: {
			stopping: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '112460', obstruction: '112661', endangerment: '112662' }
			},
			parking: {
				base: 55,
				obstruction: 80,
				endangerment: 90,
				catalogNumbers: { base: '112464', obstruction: '112665', endangerment: '112668' }
			}
		}
	},
	{
		id: 'schwerbehindert',
		label: 'Parken auf Schwerbehinderten-Parkplatz',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte auf einem gekennzeichneten Schwerbehinderten-Parkplatz, ohne dass ein gültiger Schwerbehindertenausweis sichtbar war.',
		fines: { parking: { base: 55, catalogNumbers: { base: '142278' } } }
	},
	{
		id: 'feuerwehrzufahrt',
		label: 'Halten/Parken auf der Feuerwehrzufahrt',
		emailLabel: '{noun} auf der Feuerwehrzufahrt',
		description: 'Das Fahrzeug {verb} auf der Feuerwehrzufahrt und blockierte diese.',
		// Amtlich gekennzeichnete Feuerwehrzufahrt. Die erhöhte Stufe gilt, wenn ein
		// Rettungsfahrzeug im Einsatz behindert wird (BKat 53.1).
		fines: {
			stopping: {
				base: 20,
				obstruction: 35,
				catalogNumbers: { base: '112210', obstruction: '112211' }
			},
			parking: {
				base: 55,
				obstruction: 100,
				catalogNumbers: { base: '112216', obstruction: '112612' }
			}
		}
	},
	{
		id: 'feuerwehrzufahrt-halteverbot',
		label: 'Halten/Parken im Halteverbot „Feuerwehranfahrtszone“',
		emailLabel: '{noun} im Halteverbot mit Zusatzzeichen „Feuerwehranfahrtszone“',
		description:
			'Das Fahrzeug {verb} in einem Halteverbot mit Zusatzzeichen „Feuerwehranfahrtszone“ bzw. „Rettungsweg“.',
		// Zeichen 283 mit Zusatzzeichen; erhöhte Stufe wie bei der Feuerwehrzufahrt.
		fines: {
			stopping: {
				base: 20,
				obstruction: 35,
				catalogNumbers: { base: '141050', obstruction: '141051' }
			},
			parking: {
				base: 55,
				obstruction: 100,
				catalogNumbers: { base: '141056', obstruction: '141518' }
			}
		}
	},
	{
		id: 'radweg-beschildert',
		label: 'Halten/Parken auf dem Radweg (beschildert)',
		emailLabel: '{noun} auf dem Radweg',
		description: 'Das Fahrzeug {verb} auf dem Radweg und behinderte den Radverkehr.',
		// Radweg mit Zeichen 237.
		fines: {
			stopping: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '141070', obstruction: '141071', endangerment: '141572' }
			},
			parking: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '141174', obstruction: '141775', endangerment: '141778' }
			}
		}
	},
	{
		id: 'radweg-unbeschildert',
		label: 'Halten/Parken auf dem Radweg (ohne Schild)',
		emailLabel: '{noun} auf dem Radweg',
		description:
			'Das Fahrzeug {verb} auf einem baulich angelegten Radweg ohne Radweg-Schild und behinderte den Radverkehr.',
		fines: {
			stopping: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '112070', obstruction: '112071', endangerment: '112572' }
			},
			parking: {
				base: 55,
				obstruction: 70,
				endangerment: 80,
				catalogNumbers: { base: '112474', obstruction: '112675', endangerment: '112678' }
			}
		}
	},
	{
		id: 'fussgaengerueberweg-auf',
		label: 'Halten/Parken auf einem Fußgängerüberweg',
		emailLabel: '{noun} auf einem Fußgängerüberweg',
		description: 'Das Fahrzeug {verb} auf einem Fußgängerüberweg.',
		fines: {
			stopping: {
				base: 20,
				obstruction: 35,
				catalogNumbers: { base: '141290', obstruction: '141291' }
			},
			parking: {
				base: 25,
				obstruction: 40,
				catalogNumbers: { base: '141292', obstruction: '141293' }
			}
		}
	},
	{
		id: 'fussgaengerueberweg-davor',
		label: 'Halten/Parken bis 5 m vor einem Fußgängerüberweg',
		emailLabel: '{noun} weniger als 5 m vor einem Fußgängerüberweg',
		description: 'Das Fahrzeug {verb} weniger als 5 m vor einem Fußgängerüberweg.',
		fines: {
			stopping: {
				base: 20,
				obstruction: 35,
				catalogNumbers: { base: '141300', obstruction: '141301' }
			},
			parking: {
				base: 25,
				obstruction: 40,
				catalogNumbers: { base: '141302', obstruction: '141303' }
			}
		}
	},
	{
		id: 'kreuzung-davor',
		label: 'Parken bis 5 m vor einer Kreuzung oder Einmündung',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte weniger als 5 m vor dem Schnittpunkt der Fahrbahnkanten einer Kreuzung oder Einmündung und beeinträchtigte die Sicht bzw. den Verkehrsfluss.',
		fines: {
			parking: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '112262', obstruction: '112263' }
			}
		}
	},
	{
		id: 'kreuzung-hinter',
		label: 'Parken bis 5 m hinter einer Kreuzung oder Einmündung',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte weniger als 5 m hinter dem Schnittpunkt der Fahrbahnkanten einer Kreuzung oder Einmündung und beeinträchtigte die Sicht bzw. den Verkehrsfluss.',
		fines: {
			parking: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '112272', obstruction: '112273' }
			}
		}
	},
	{
		id: 'einfahrt',
		label: 'Parken vor einer Grundstücksein- oder -ausfahrt',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte vor einer Grundstücksein- oder -ausfahrt und versperrte deren Nutzung.',
		fines: {
			parking: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '112292', obstruction: '112293' }
			}
		}
	},
	{
		id: 'bewohnerparken',
		label: 'Parken auf Bewohnerparkplatz ohne Bewohnerparkausweis',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte auf einem Parkplatz für Bewohner mit besonderem Parkausweis, ohne dass ein solcher Ausweis gut lesbar auslag.',
		// Sonderparkplatz Zeichen 314/315 mit Zusatzzeichen „Bewohner mit Parkausweis“.
		fines: {
			parking: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '142252', obstruction: '142253' }
			}
		}
	},
	{
		id: 'parkscheibe',
		label: 'Parken ohne vorgeschriebene Parkscheibe',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte an einer Stelle mit Parkscheibenpflicht, ohne dass eine Parkscheibe ausgelegt war.',
		// Zeichen 314/315 mit Parkscheibe; Grundtatbestand ohne Zeitstufe.
		fines: { parking: { base: 20, catalogNumbers: { base: '113300' } } }
	},
	{
		id: 'parkflaechenmarkierung',
		label: 'Parken entgegen der Parkflächenmarkierung',
		parkingOnly: true,
		description: 'Das Fahrzeug parkte nicht innerhalb der markierten Parkfläche.',
		fines: {
			parking: {
				base: 10,
				obstruction: 15,
				catalogNumbers: { base: '141015', obstruction: '141018' }
			}
		}
	},
	{
		id: 'sorgfalt-behinderung',
		label: 'Halten/Parken, das andere behindert',
		emailLabel: '{noun} unter Behinderung anderer Verkehrsteilnehmer',
		obstructionFallback: true,
		description:
			'Das Fahrzeug {verb} so, dass andere Verkehrsteilnehmer mehr als nach den Umständen unvermeidbar behindert wurden.',
		// § 1 Abs. 2 StVO: Die Behinderung ist Teil des Tatbestands, darum keine eigene Stufe. Der
		// Tatbestand gilt für Halten und Parken gleich, deshalb tragen beide denselben Satz.
		fines: {
			stopping: { base: 20, catalogNumbers: { base: '101106' } },
			parking: { base: 20, catalogNumbers: { base: '101106' } }
		}
	}
];

const parsePostcodes = (list: string): ReadonlySet<string> => new Set(list.trim().split(/\s+/));

// PLZ-Listen: OpenPLZ API (openplzapi.org, Ortsname der PLZ), Stand Dezember 2026. Bewusst
// einzeln statt als Bereich, weil die 50xxx- und 53xxx-Bereiche auch Nachbarorte wie Hürth,
// Frechen, Brühl oder Sankt Augustin enthalten. Nicht aufgenommen sind 51373 (Leverkusen) und
// 51467 (Bergisch Gladbach), die nur ein bis zwei Kölner Straßen umfassen: Für diese Ränder gibt
// es die manuelle Auswahl der Bußgeldstelle. Rechtecke: Verwaltungsgrenzen laut Nominatim.
// Bewusst ohne recipientEmail: diese Datei wird auch clientseitig importiert (das Formular
// braucht das label), $app/env/private ist dort verboten — der Empfänger lebt darum in
// cities.server.ts.
/** Alle unterstützten Städte, nachschlagbar per `city.id`. */
export const CITIES = {
	koeln: {
		id: 'koeln',
		label: 'Köln',
		postcodes: parsePostcodes(`
			50667 50668 50670 50672 50674 50676 50677 50678 50679 50733 50735 50737
			50739 50765 50767 50769 50823 50825 50827 50829 50858 50859 50931 50933
			50935 50937 50939 50968 50969 50996 50997 50999 51061 51063 51065 51067
			51069 51103 51105 51107 51109 51143 51145 51147 51149
		`),
		autocompleteRectangle: { west: 6.7725, south: 50.8304, east: 7.162, north: 51.085 },
		buildEmailBody
	},
	bonn: {
		id: 'bonn',
		label: 'Bonn',
		postcodes: parsePostcodes(`
			53111 53113 53115 53117 53119 53121 53123 53125 53127 53129 53173 53175
			53177 53179 53225 53227 53229
		`),
		autocompleteRectangle: { west: 7.0225, south: 50.6327, east: 7.2107, north: 50.7744 },
		buildEmailBody
	},
	siegburg: {
		id: 'siegburg',
		label: 'Siegburg',
		postcodes: parsePostcodes('53721'),
		autocompleteRectangle: { west: 7.1742, south: 50.7798, east: 7.3105, north: 50.828 },
		buildEmailBody,
		// Sinngemäß nach dem Formular „Fremdanzeige“ der Stadt Siegburg (Stand 2026-12-16), das eine
		// Belehrung über die Kostenfolge und die Bestätigung der Angaben verlangt.
		legalDeclaration:
			'Ich wurde darüber belehrt, dass mir nach § 105 Abs. 1 OWiG in Verbindung mit § 469 StPO die Kosten des Verfahrens und die notwendigen Auslagen der Betroffenen auferlegt werden können, wenn ich vorsätzlich oder leichtfertig eine unwahre Anzeige erstatte. Ich bestätige ausdrücklich, dass meine Angaben wahr sind, und bin bereit, sie im Fall einer Hauptverhandlung als Zeugin oder Zeuge zu bestätigen.'
	},
	// Oldenburg in Niedersachsen. Der Zusatz im label verhindert, dass jemand mit einem Tatort in
	// Oldenburg in Holstein (PLZ 23758) diese Bußgeldstelle von Hand wählt.
	oldenburg: {
		id: 'oldenburg',
		label: 'Oldenburg (Oldb)',
		postcodes: parsePostcodes('26121 26122 26123 26125 26127 26129 26131 26133 26135'),
		// Umriss der Stadtgrenze laut OpenStreetMap (Relation 62409).
		autocompleteRectangle: { west: 8.1291, south: 53.0832, east: 8.3123, north: 53.2048 },
		buildEmailBody
	},
	stuttgart: {
		id: 'stuttgart',
		label: 'Stuttgart',
		// PLZ laut Straßenverzeichnis der Landeshauptstadt Stuttgart (Stand Juni 2023).
		postcodes: parsePostcodes(`
			70173 70174 70176 70178 70180 70182 70184 70186 70188 70190 70191 70192
			70193 70195 70197 70199 70327 70329 70372 70374 70376 70378 70435 70437
			70439 70469 70499 70563 70565 70567 70569 70597 70599 70619 70629
		`),
		// Umriss der Stadtgrenze laut OpenStreetMap (Relation 62375).
		autocompleteRectangle: { west: 9.0386, south: 48.692, east: 9.3161, north: 48.8664 },
		buildEmailBody,
		// Das Merkblatt „Erstattung von Privatanzeigen“ der Stadt Stuttgart (Stand Mai 2025) verlangt
		// zum Tatort auch die Straßenseite.
		notesHint:
			'Stuttgart möchte die Straßenseite wissen, z. B. „vor Hausnummer 12, stadteinwärts rechts“.'
	}
} satisfies Record<CityId, City>;

/**
 * Stadt, die Historie-Einträge und Sicherungsdateien ohne gespeicherte Stadt erhalten, damit
 * jeder Vorfall im Speicher eine Stadt hat.
 */
export const CITY_ID_OF_ENTRIES_WITHOUT_CITY: CityId = 'koeln';

const findIncidentType = (id: string): IncidentType => {
	const type = INCIDENT_TYPES.find((candidate) => candidate.id === id);
	if (!type) throw new Error(`Unbekannte Verstoßart ${id}`);
	return type;
};

/**
 * Verstoßarten mit gröberer Bedeutung, die nicht auswählbar sind. Entwürfe und Historie
 * speichern ihre ids weiter und zeigen Label, Beschreibung und Bußgeld-Schätzung unverändert an.
 * Die Regelsätze samt TBNR stammen vom nächstliegenden Nachfolger, damit der Typ vollständig
 * ist; eine Anzeige mit einer veralteten id geht nicht hinaus, weil sie keiner einzelnen
 * Tatbestandsfamilie zuzuordnen ist.
 */
export const LEGACY_INCIDENT_TYPES: IncidentType[] = [
	{
		id: 'fussgaengerueberweg',
		label: 'Halten/Parken auf oder vor einem Fußgängerüberweg (Mindestabstand 5 m)',
		emailLabel: '{noun} auf oder vor einem Fußgängerüberweg',
		description: 'Das Fahrzeug {verb} auf einem Fußgängerüberweg oder weniger als 5 m davor.',
		fines: findIncidentType('fussgaengerueberweg-auf').fines
	},
	{
		id: 'radweg',
		label: 'Halten/Parken auf dem Radweg',
		emailLabel: '{noun} auf dem Radweg',
		description: 'Das Fahrzeug {verb} auf dem Radweg und behinderte den Radverkehr.',
		fines: findIncidentType('radweg-beschildert').fines
	},
	{
		id: 'kreuzung',
		label: 'Parken im Kreuzungsbereich',
		parkingOnly: true,
		description:
			'Das Fahrzeug parkte im Kreuzungsbereich und beeinträchtigte die Sicht bzw. den Verkehrsfluss.',
		fines: findIncidentType('kreuzung-davor').fines
	}
];

/** Alle Verstoßarten, die Entwürfe und Historie auflösen können: auswählbare und veraltete. */
export const KNOWN_INCIDENT_TYPES: IncidentType[] = [...INCIDENT_TYPES, ...LEGACY_INCIDENT_TYPES];

/** Liefert die gewählten Verstoßarten, bei denen nur das Parken verboten ist. */
export const findParkingOnlyIncidentTypes = (incidentTypeIds: string[]): IncidentType[] =>
	INCIDENT_TYPES.filter((type) => type.parkingOnly && incidentTypeIds.includes(type.id));

/** Platzhalter für Fahrzeuge, deren Marke nicht erkennbar war. Gilt als gültige Angabe. */
export const UNKNOWN_VEHICLE_MAKE = 'Unbekannt';

/**
 * Die häufigsten Marken im deutschen Fahrzeugbestand, absteigend nach Bestand.
 * Quelle: KBA Fahrzeugbestand (Kraftfahrt-Bundesamt), Reihenfolge gerundet.
 */
export const POPULAR_VEHICLE_MAKES: readonly string[] = [
	'Volkswagen',
	'Mercedes-Benz',
	'BMW',
	'Opel',
	'Audi',
	'Ford',
	'Skoda',
	'Seat'
];

/**
 * Kuratierte Marken für die Vorschlagsliste im Formular, alphabetisch nach deutscher Sortierung
 * (Volkswagen vor Volvo). Freitext bleibt trotzdem möglich, nicht gelistete Marken sind also
 * ebenfalls eingebbar.
 */
export const VEHICLE_MAKES: readonly string[] = [
	'Alfa Romeo',
	'Audi',
	'BMW',
	'BYD',
	'Chevrolet',
	'Citroën',
	'Cupra',
	'Dacia',
	'DS',
	'Fiat',
	'Ford',
	'Honda',
	'Hyundai',
	'Jaguar',
	'Jeep',
	'Kia',
	'Land Rover',
	'Lexus',
	'Mazda',
	'Mercedes-Benz',
	'MG',
	'Mini',
	'Mitsubishi',
	'Nissan',
	'Opel',
	'Peugeot',
	'Polestar',
	'Porsche',
	'Renault',
	'Seat',
	'Skoda',
	'Smart',
	'Subaru',
	'Suzuki',
	'Tesla',
	'Toyota',
	'Volkswagen',
	'Volvo',
	// Zweiräder
	'Aprilia',
	'Ducati',
	'Harley-Davidson',
	'Kawasaki',
	'KTM',
	'Piaggio',
	'Royal Enfield',
	'Triumph',
	'Vespa',
	'Yamaha'
].sort((first, second) => first.localeCompare(second, 'de'));

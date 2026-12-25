import { describe, expect, it } from 'vitest';
import {
	effectiveEndangeredPersonsNote,
	HOUSE_NUMBER_SUFFIX_PATTERN,
	isFormValid,
	isRequiredMessage,
	MAX_FREE_TEXT_LENGTH,
	normalizeLicensePlate,
	REQUIRED_MESSAGES,
	validateProfileFields,
	validateReportForm,
	validateVehicle,
	validateVehicleFields,
	type PhotoEntry,
	type ProfileFields,
	type ReportFormData,
	type VehicleEntry,
	UNSUPPORTED_LOCATION_MESSAGE
} from './formSchema';

const makePhoto = (): PhotoEntry => ({
	id: crypto.randomUUID(),
	blob: new Blob(['x'], { type: 'image/jpeg' }),
	fileName: 'beweisfoto.jpg',
	gps: null,
	date: null,
	time: null
});

const makeVehicle = (overrides: Partial<VehicleEntry> = {}, photoIds: string[]): VehicleEntry => ({
	id: crypto.randomUUID(),
	photoIds,
	licensePlate: 'K-AB 1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'Unbekannt',
	color: 'Rot',
	incidentTypeIds: ['gehweg'],
	notes: '',
	impairmentIds: [],
	endangeredPersonIds: [],
	date: '2026-03-01',
	time: '14:30',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

const makeValidData = (): ReportFormData => {
	const photo = makePhoto();
	return {
		firstName: 'Max',
		lastName: 'Mustermann',
		addressStreet: 'Musterstraße 1',
		addressPostcode: '50667',
		addressCity: 'Köln',
		email: 'max@example.com',
		photos: [photo],
		vehicles: [makeVehicle({}, [photo.id])],
		legalDeclarationConfirmed: false
	};
};

describe('validateVehicleFields: zuständige Stadt', () => {
	const fieldsOf = (overrides: Partial<VehicleEntry>) =>
		validateVehicleFields(makeVehicle(overrides, []));

	it.each(['50667', '53111', '53721'])('akzeptiert die PLZ %s ohne Auswahl', (postcode) => {
		expect(fieldsOf({ locationPostcode: postcode })).not.toHaveProperty('locationPostcode');
	});

	it('meldet einen Tatort außerhalb aller Städte an der PLZ', () => {
		expect(fieldsOf({ locationPostcode: '50354', locationCity: 'Hürth' }).locationPostcode).toBe(
			UNSUPPORTED_LOCATION_MESSAGE
		);
	});

	it('nennt alle Städte in der Meldung', () => {
		expect(UNSUPPORTED_LOCATION_MESSAGE).toContain(
			'Köln, Bonn, Siegburg, Oldenburg (Oldb) und Stuttgart'
		);
	});

	it('akzeptiert eine fremde PLZ, wenn die Bußgeldstelle ausgewählt ist', () => {
		const errors = fieldsOf({ locationPostcode: '51467', cityId: 'koeln' });
		expect(errors).not.toHaveProperty('locationPostcode');
		expect(errors).not.toHaveProperty('cityId');
	});

	it('meldet eine unbekannte Bußgeldstelle an der Auswahl', () => {
		expect(fieldsOf({ cityId: 'muenchen' }).cityId).toBe('Diese Bußgeldstelle gibt es nicht.');
	});

	it('behält bei falsch formatierter PLZ die Formatmeldung', () => {
		expect(fieldsOf({ locationPostcode: '123' }).locationPostcode).toBe(
			'Postleitzahl muss aus 5 Ziffern bestehen.'
		);
	});
});

describe('validateReportForm: Belehrung', () => {
	const withPostcodes = (...postcodes: string[]): ReportFormData => {
		const data = makeValidData();
		data.vehicles = postcodes.map((postcode) =>
			makeVehicle({ locationPostcode: postcode }, [data.photos[0].id])
		);
		return data;
	};

	it('verlangt keine Bestätigung für Köln und Bonn', () => {
		expect(isFormValid(validateReportForm(withPostcodes('50667', '53111')))).toBe(true);
	});

	it('verlangt die Bestätigung, sobald ein Fahrzeug nach Siegburg geht', () => {
		const errors = validateReportForm(withPostcodes('50667', '53721'));
		expect(errors.legalDeclarationConfirmed).toBe(REQUIRED_MESSAGES.legalDeclarationConfirmed);
	});

	it('verlangt die Bestätigung auch bei manuell gewählter Stadt Siegburg', () => {
		const data = withPostcodes('50667');
		data.vehicles[0].cityId = 'siegburg';
		expect(validateReportForm(data).legalDeclarationConfirmed).toBeDefined();
	});

	it('akzeptiert Siegburg mit erteilter Bestätigung', () => {
		const data = { ...withPostcodes('53721'), legalDeclarationConfirmed: true };
		expect(isFormValid(validateReportForm(data))).toBe(true);
	});

	it('zählt die fehlende Bestätigung als leere Pflichtangabe', () => {
		expect(isRequiredMessage(REQUIRED_MESSAGES.legalDeclarationConfirmed)).toBe(true);
	});
});

describe('validateReportForm', () => {
	it('akzeptiert gültige Eingaben', () => {
		const errors = validateReportForm(makeValidData());
		expect(isFormValid(errors)).toBe(true);
	});

	it('akzeptiert mehrere ausgewählte Verstoßarten', () => {
		const data = makeValidData();
		data.vehicles[0].incidentTypeIds = ['gehweg', 'halteverbot'];
		const errors = validateReportForm(data);
		expect(isFormValid(errors)).toBe(true);
	});

	it('meldet fehlende Pflichtfelder', () => {
		const data = makeValidData();
		data.vehicles[0].locationStreet = '';
		data.vehicles[0].locationPostcode = '';
		data.vehicles[0].locationCity = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].locationStreet).toBeDefined();
		expect(errors.vehicles?.[0].locationPostcode).toBeDefined();
		expect(errors.vehicles?.[0].locationCity).toBeDefined();
		expect(isFormValid(errors)).toBe(false);
	});

	it('meldet ungültige E-Mail-Adresse', () => {
		const errors = validateReportForm({ ...makeValidData(), email: 'keine-email' });
		expect(errors.email).toBeDefined();
	});

	it('meldet fehlendes Foto im Pool', () => {
		const data = makeValidData();
		const errors = validateReportForm({ ...data, photos: [] });
		expect(errors.photos).toBeDefined();
		expect(isFormValid(errors)).toBe(false);
	});

	it('akzeptiert einen großen Pool, solange jedes Fahrzeug höchstens drei Fotos nutzt', () => {
		const photos = Array.from({ length: 20 }, () => makePhoto());
		const data = makeValidData();
		const errors = validateReportForm({
			...data,
			photos,
			vehicles: [makeVehicle({}, [photos[0].id, photos[1].id, photos[2].id])]
		});
		expect(isFormValid(errors)).toBe(true);
	});

	it('meldet mehr als drei Fotos für ein einzelnes Fahrzeug', () => {
		const photos = [makePhoto(), makePhoto(), makePhoto(), makePhoto()];
		const data = makeValidData();
		const errors = validateReportForm({
			...data,
			photos,
			vehicles: [
				makeVehicle(
					{},
					photos.map((p) => p.id)
				)
			]
		});
		expect(errors.vehicles?.[0].photoIds).toBeDefined();
	});

	it('meldet fehlendes Kennzeichen pro Fahrzeug', () => {
		const data = makeValidData();
		data.vehicles[0].licensePlate = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].licensePlate).toBeDefined();
		expect(isFormValid(errors)).toBe(false);
	});

	it('meldet fehlende Verstoßart pro Fahrzeug', () => {
		const data = makeValidData();
		data.vehicles[0].incidentTypeIds = [];
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].incidentTypeIds).toBeDefined();
	});

	it('akzeptiert bekannte Behinderungs- und Personen-ids sowie eine Notiz', () => {
		const data = makeValidData();
		data.vehicles[0].impairmentIds = ['gehweg-blockiert', 'sicht-verdeckt'];
		data.vehicles[0].endangeredPersonIds = ['radfahrende'];
		data.vehicles[0].endangeredPersonsNote = 'Schule in der Nähe';
		expect(isFormValid(validateReportForm(data))).toBe(true);
	});

	it('meldet unbekannte Behinderungs-id', () => {
		const data = makeValidData();
		data.vehicles[0].impairmentIds = ['gehweg-blockiert', 'gibt-es-nicht'];
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].impairmentIds).toBe('Unbekannte Angabe zur Behinderung.');
	});

	it('meldet unbekannte Personengruppe', () => {
		const data = makeValidData();
		data.vehicles[0].endangeredPersonIds = ['gibt-es-nicht'];
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].endangeredPersonIds).toBe('Unbekannte Personengruppe.');
	});

	it('meldet fehlende Foto-Zuordnung pro Fahrzeug', () => {
		const data = makeValidData();
		data.vehicles[0].photoIds = [];
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].photoIds).toBeDefined();
	});

	it('meldet ungültige Foto-Zuordnung pro Fahrzeug', () => {
		const data = makeValidData();
		data.vehicles[0].photoIds = ['unbekannte-id'];
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].photoIds).toBeDefined();
	});

	it('erlaubt dasselbe Foto für mehrere Fahrzeuge (zwei Kennzeichen auf einem Foto)', () => {
		const photo = makePhoto();
		const data: ReportFormData = {
			...makeValidData(),
			photos: [photo],
			vehicles: [
				makeVehicle({ licensePlate: 'K-AA 1' }, [photo.id]),
				makeVehicle({ licensePlate: 'K-BB 2' }, [photo.id])
			]
		};
		const errors = validateReportForm(data);
		expect(isFormValid(errors)).toBe(true);
	});

	it('validiert jedes Fahrzeug unabhängig (Index-parallel zu vehicles)', () => {
		const data = makeValidData();
		data.vehicles.push(makeVehicle({ licensePlate: '' }, data.vehicles[0].photoIds));
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].licensePlate).toBeUndefined();
		expect(errors.vehicles?.[1].licensePlate).toBeDefined();
	});

	it('meldet ungültiges Kennzeichenformat', () => {
		const data = makeValidData();
		data.vehicles[0].licensePlate = 'nur text';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].licensePlate).toBeDefined();
	});

	it('erzwingt kein deutsches Kennzeichenformat bei ausländischem Länderkennzeichen', () => {
		const data = makeValidData();
		data.vehicles[0].licensePlate = 'XX-99-ZZ';
		data.vehicles[0].licensePlateCountry = 'NL';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].licensePlate).toBeUndefined();
	});

	it.each(['K-AB 1234', 'K AB 1234', 'KAB1234', 'M-XY 1', 'K-E 123E', 'HH-AB 12H'])(
		'akzeptiert gültiges Kennzeichenformat "%s"',
		(licensePlate) => {
			const data = makeValidData();
			data.vehicles[0].licensePlate = licensePlate;
			const errors = validateReportForm(data);
			expect(errors.vehicles?.[0].licensePlate).toBeUndefined();
		}
	);

	it('meldet ungültige Postleitzahl', () => {
		const data = makeValidData();
		data.vehicles[0].locationPostcode = 'abcde';
		const errors = validateReportForm({
			...data,
			addressPostcode: '123'
		});
		expect(errors.addressPostcode).toBeDefined();
		expect(errors.vehicles?.[0].locationPostcode).toBeDefined();
	});

	it('meldet fehlendes Datum', () => {
		const data = makeValidData();
		data.vehicles[0].date = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].date).toBe('Datum ist erforderlich.');
	});

	it('meldet ungültiges Datum', () => {
		const data = makeValidData();
		data.vehicles[0].date = '2026-02-30';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].date).toBeDefined();
	});

	it('meldet ein Datum in falschem Format (kein ISO-Muster)', () => {
		const data = makeValidData();
		data.vehicles[0].date = '01-01-2026';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].date).toBe('Datum ist ungültig.');
	});

	it('meldet Datum in der Zukunft', () => {
		const data = makeValidData();
		data.vehicles[0].date = '2999-01-01';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].date).toBeDefined();
	});

	it('meldet fehlende Uhrzeit', () => {
		const data = makeValidData();
		data.vehicles[0].time = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].time).toBe('Uhrzeit ist erforderlich.');
	});

	it('meldet ungültige Uhrzeit', () => {
		const data = makeValidData();
		data.vehicles[0].time = '25:99';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].time).toBeDefined();
	});

	it('meldet fehlende Marke', () => {
		const data = makeValidData();
		data.vehicles[0].make = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].make).toBe('Bitte Marke wählen (oder „Unbekannt“).');
	});

	it('akzeptiert "Unbekannt" als Marke', () => {
		const data = makeValidData();
		data.vehicles[0].make = 'Unbekannt';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].make).toBeUndefined();
	});

	it('meldet fehlende Farbe', () => {
		const data = makeValidData();
		data.vehicles[0].color = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].color).toBeDefined();
	});

	it('meldet fehlende Fahrzeugart', () => {
		const data = makeValidData();
		data.vehicles[0].vehicleType = '';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].vehicleType).toBeDefined();
	});

	it('meldet ungültige Fahrzeugart', () => {
		const data = makeValidData();
		data.vehicles[0].vehicleType = 'Fahrrad';
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].vehicleType).toBeDefined();
	});

	it.each([
		'PKW',
		'LKW',
		'LKW mit Anhänger',
		'Motorrad',
		'Bus',
		'Anhänger ohne Zugfahrzeug',
		'Sonstiges'
	])('akzeptiert gültige Fahrzeugart "%s"', (vehicleType) => {
		const data = makeValidData();
		data.vehicles[0].vehicleType = vehicleType;
		const errors = validateReportForm(data);
		expect(errors.vehicles?.[0].vehicleType).toBeUndefined();
	});
});

describe('validateVehicleFields', () => {
	it('meldet die Foto-Zuordnung nicht, validateVehicle ergänzt sie', () => {
		const vehicle = makeVehicle({}, []);

		expect(validateVehicleFields(vehicle).photoIds).toBeUndefined();
		expect(validateVehicle(vehicle, []).photoIds).toBe(
			'Bitte mindestens ein Foto für dieses Fahrzeug auswählen.'
		);
	});

	it('prüft das Kennzeichen bei leerem Land nach deutschem Schema', () => {
		const vehicle = makeVehicle({ licensePlate: 'XYZ', licensePlateCountry: '' }, []);

		expect(validateVehicleFields(vehicle).licensePlate).toBeDefined();
		expect(validateVehicleFields(vehicle).licensePlateCountry).toBeUndefined();
	});

	it('liefert dieselben Feldfehler wie validateVehicle ohne Foto-Fehler', () => {
		const vehicle = makeVehicle({ licensePlate: 'XYZ', locationPostcode: '12' }, []);
		const errorsWithoutPhotos = { ...validateVehicle(vehicle, []), photoIds: undefined };

		expect({ ...validateVehicleFields(vehicle), photoIds: undefined }).toEqual(errorsWithoutPhotos);
	});

	it('prüft eine ungültige Foto-Zuordnung gegen den Foto-Pool', () => {
		const vehicle = makeVehicle({ photoIds: ['unbekannt'] }, []);

		expect(validateVehicle(vehicle, []).photoIds).toBe('Ungültige Foto-Zuordnung.');
	});
});

describe('validateVehicle: timeMode', () => {
	it('Halteverstoß ist auch ohne endTime gültig', () => {
		const vehicle = makeVehicle({ timeMode: 'halteverstoss' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeUndefined();
	});

	it('Parkverstoß ohne endTime meldet einen Fehler', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeDefined();
	});

	it('Parkverstoß mit Zeitraum >= 4 Minuten ist gültig', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss', time: '14:00', endTime: '14:04' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeUndefined();
	});

	it('Parkverstoß mit Zeitraum < 4 Minuten meldet einen Fehler', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss', time: '14:00', endTime: '14:03' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeDefined();
	});

	it('Bis-Uhrzeit vor oder gleich Von-Uhrzeit meldet einen Fehler', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss', time: '14:00', endTime: '14:00' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeDefined();
	});

	it('ungültiges Bis-Format meldet einen Fehler', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss', time: '14:00', endTime: '99:99' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.endTime).toBeDefined();
	});

	it('prüft den Bis-Zeitraum nicht mehr, wenn die Von-Uhrzeit selbst schon ungültig ist', () => {
		const vehicle = makeVehicle({ timeMode: 'parkverstoss', time: '99:99', endTime: '14:04' }, []);
		const errors = validateVehicle(vehicle, []);
		expect(errors.time).toBe('Uhrzeit ist ungültig.');
		expect(errors.endTime).toBeUndefined();
	});

	it.each(['parkverbot', 'schwerbehindert', 'kreuzung-davor'])(
		'verlangt bei „%s“ einen Parkverstoß statt eines Halteverstoßes',
		(incidentTypeId) => {
			const vehicle = makeVehicle({ incidentTypeIds: ['gehweg', incidentTypeId] }, []);
			expect(validateVehicle(vehicle, []).timeMode).toContain('Bitte „Parkverstoß“');
		}
	);

	it('nennt alle gewählten reinen Parkverstöße in der Meldung', () => {
		const vehicle = makeVehicle({ incidentTypeIds: ['parkverbot', 'kreuzung-davor'] }, []);
		expect(validateVehicle(vehicle, []).timeMode).toBe(
			'„Parken im Parkverbot“ und „Parken bis 5 m vor einer Kreuzung oder Einmündung“ sind nur als Parkverstoß anzeigbar: Bitte „Parkverstoß“ mit Zeitraum wählen.'
		);
	});

	it('akzeptiert reine Parkverstöße mit Zeitraum', () => {
		const vehicle = makeVehicle(
			{
				incidentTypeIds: ['parkverbot'],
				timeMode: 'parkverstoss',
				time: '14:00',
				endTime: '14:10'
			},
			[]
		);
		expect(validateVehicle(vehicle, []).timeMode).toBeUndefined();
	});

	it('akzeptiert Halteverstöße bei Verstoßarten mit Halteverbot', () => {
		const vehicle = makeVehicle({ incidentTypeIds: ['gehweg', 'halteverbot'] }, []);
		expect(validateVehicle(vehicle, []).timeMode).toBeUndefined();
	});
});

describe('validateVehicle: Freitexte', () => {
	it.each(['notes', 'endangeredPersonsNote'] as const)(
		'akzeptiert %s bis zur Höchstlänge und meldet längere Texte',
		(field) => {
			// Die Beschreibung gefährdeter Personen zählt nur mit gewählter Personengruppe.
			const persons = { endangeredPersonIds: ['fussgaenger'] };
			const atLimit = makeVehicle({ ...persons, [field]: 'a'.repeat(MAX_FREE_TEXT_LENGTH) }, []);
			expect(validateVehicle(atLimit, [])[field]).toBeUndefined();

			const tooLong = makeVehicle(
				{ ...persons, [field]: 'a'.repeat(MAX_FREE_TEXT_LENGTH + 1) },
				[]
			);
			expect(validateVehicle(tooLong, [])[field]).toBe('Höchstens 2000 Zeichen.');
		}
	);
});

describe('validateVehicle: Gefährdete Personen', () => {
	it('verlangt eine Beschreibung, sobald eine Personengruppe gewählt ist', () => {
		const vehicle = makeVehicle({ endangeredPersonIds: ['fussgaenger'] }, []);
		expect(validateVehicle(vehicle, []).endangeredPersonsNote).toBe(
			'Bitte beschreibe kurz, wer gefährdet wurde.'
		);
	});

	it('zählt eine Beschreibung nur aus Leerzeichen als fehlend', () => {
		const vehicle = makeVehicle(
			{ endangeredPersonIds: ['fussgaenger'], endangeredPersonsNote: '   ' },
			[]
		);
		expect(validateVehicle(vehicle, []).endangeredPersonsNote).toBeDefined();
	});

	it('prüft eine stehengebliebene Beschreibung ohne Personengruppe nicht', () => {
		const vehicle = makeVehicle(
			{ endangeredPersonIds: [], endangeredPersonsNote: 'a'.repeat(MAX_FREE_TEXT_LENGTH + 1) },
			[]
		);
		expect(validateVehicle(vehicle, []).endangeredPersonsNote).toBeUndefined();
	});
});

describe('effectiveEndangeredPersonsNote', () => {
	it('liefert die Beschreibung nur mit gewählter Personengruppe', () => {
		expect(
			effectiveEndangeredPersonsNote({
				endangeredPersonIds: ['fussgaenger'],
				endangeredPersonsNote: 'Kita'
			})
		).toBe('Kita');
		expect(
			effectiveEndangeredPersonsNote({ endangeredPersonIds: [], endangeredPersonsNote: 'Kita' })
		).toBeUndefined();
	});
});

describe('validateVehicle: Länderkennzeichen', () => {
	it.each(['D', 'NL', 'CH', 'GBM', 'de', ''])('akzeptiert „%s“', (country) => {
		const vehicle = makeVehicle({ licensePlateCountry: country }, []);
		expect(validateVehicle(vehicle, []).licensePlateCountry).toBeUndefined();
	});

	it.each(['ABCD', 'D1', 'N-L', 'Ö'])('lehnt „%s“ ab', (country) => {
		const vehicle = makeVehicle({ licensePlateCountry: country, licensePlate: 'AB 123' }, []);
		expect(validateVehicle(vehicle, []).licensePlateCountry).toBe(
			'Länderkennzeichen: 1 bis 3 Buchstaben (z. B. D, NL, CH).'
		);
	});
});

describe('normalizeLicensePlate', () => {
	it.each([
		['K-AB 1234', 'K-AB1234'],
		['K AB 1234', 'K-AB1234'],
		['KAB1234', 'K-AB1234'],
		['k-ab 1234', 'K-AB1234'],
		['H-VA1234', 'H-VA1234'],
		['HH-AB 12H', 'HH-AB12H']
	])('normalisiert deutsches Kennzeichen "%s" zu "%s"', (input, expected) => {
		expect(normalizeLicensePlate(input, 'D')).toBe(expected);
	});

	it('behandelt ein leeres Land als Deutschland', () => {
		expect(normalizeLicensePlate('k-ab 1234', '')).toBe('K-AB1234');
	});

	it.each(['D', 'DE'])(
		'gibt nicht-parsbare deutsche Eingaben getrimmt und großgeschrieben zurück (Land "%s")',
		(country) => {
			expect(normalizeLicensePlate('  nur text  ', country)).toBe('NUR TEXT');
		}
	);

	it.each([
		['NL', ' xx-99-zz ', 'XX-99-ZZ'],
		['GB', 'ab12 cde', 'AB12 CDE']
	])(
		'formt ausländische Kennzeichen nur um (kein deutsches Schema): Land "%s"',
		(country, input, expected) => {
			expect(normalizeLicensePlate(input, country)).toBe(expected);
		}
	);
});

describe('validateProfileFields', () => {
	const makeValidProfile = (): ProfileFields => ({
		firstName: 'Max',
		lastName: 'Mustermann',
		addressStreet: 'Musterstraße 12',
		addressPostcode: '50667',
		addressCity: 'Köln',
		email: 'max@example.com'
	});

	it('akzeptiert vollständig ausgefüllte Profildaten', () => {
		expect(validateProfileFields(makeValidProfile())).toEqual({});
	});

	it('meldet fehlende Profil-Pflichtfelder, ohne Tatort-/Fahrzeugfelder zu prüfen', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), firstName: '', email: '' });
		expect(errors.firstName).toBeDefined();
		expect(errors.email).toBeDefined();
		expect(Object.keys(errors)).toEqual(['firstName', 'email']);
	});

	it('meldet fehlenden Nachnamen', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), lastName: '' });
		expect(errors.lastName).toBe('Nachname ist erforderlich.');
	});

	it('meldet fehlenden Ort', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), addressCity: '' });
		expect(errors.addressCity).toBe('Ort ist erforderlich.');
	});

	it('meldet fehlende Postleitzahl im Profil', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), addressPostcode: '' });
		expect(errors.addressPostcode).toBe('Postleitzahl ist erforderlich.');
	});

	it('meldet ungültige Postleitzahl im Profil', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), addressPostcode: '123' });
		expect(errors.addressPostcode).toBeDefined();
	});

	it('meldet eine fehlende Straße im Profil', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), addressStreet: '' });
		expect(errors.addressStreet).toBe('Straße ist erforderlich.');
	});

	it('meldet eine Straße ohne Hausnummer als ungültig', () => {
		const errors = validateProfileFields({ ...makeValidProfile(), addressStreet: 'Musterstraße' });
		expect(errors.addressStreet).toBeDefined();
	});

	it.each(['Musterstraße 12', 'Musterstraße 12a'])(
		'akzeptiert gültige Straße-mit-Hausnummer "%s"',
		(addressStreet) => {
			const errors = validateProfileFields({ ...makeValidProfile(), addressStreet });
			expect(errors.addressStreet).toBeUndefined();
		}
	);

	it.each(['Musterstraße', ''])(
		'lehnt ungültige Straße-ohne-Hausnummer "%s" ab',
		(addressStreet) => {
			expect(HOUSE_NUMBER_SUFFIX_PATTERN.test(addressStreet)).toBe(false);
		}
	);
});

describe('isRequiredMessage', () => {
	it('erkennt Meldungen für leere Pflichtangaben', () => {
		expect(isRequiredMessage(REQUIRED_MESSAGES.firstName)).toBe(true);
		expect(isRequiredMessage(REQUIRED_MESSAGES.make)).toBe(true);
	});

	it('erkennt Meldungen zu ungültigen Werten nicht als Pflichtmeldung', () => {
		expect(isRequiredMessage('Postleitzahl muss aus 5 Ziffern bestehen.')).toBe(false);
	});
});

describe('validateReportForm: Verstoßarten', () => {
	it.each(['unbekannte-art', 'kreuzung'])('lehnt die nicht auswählbare Verstoßart %s ab', (id) => {
		const data = makeValidData();
		data.vehicles[0].incidentTypeIds = ['halteverbot', id];
		expect(validateReportForm(data).vehicles?.[0].incidentTypeIds).toBe('Unbekannte Verstoßart.');
	});
});

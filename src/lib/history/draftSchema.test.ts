import { describe, expect, it } from 'vitest';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';
import { joinPhotoBlobs, parseStoredDraft } from './draftSchema';

const MAX_AGE = 1000;
const NOW = 10_000;

const makeVehicle = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
	id: 'v1',
	photoIds: ['p1'],
	licensePlate: 'K-AB1234',
	make: 'VW',
	color: 'rot',
	incidentTypeIds: ['a'],
	date: '2026-01-01',
	time: '12:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Straße 1',
	locationPostcode: '50667',
	locationCity: 'Köln',
	...overrides
});

const makePhoto = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
	id: 'p1',
	blob: new Blob(['x']),
	fileName: 'foto.jpg',
	...overrides
});

const makeDraft = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
	id: 'draft',
	savedAt: NOW,
	vehicles: [makeVehicle()],
	photos: [makePhoto()],
	...overrides
});

describe('parseStoredDraft', () => {
	it('ergänzt bei alten Entwürfen die Angaben zu Behinderung und Personen mit Defaults', () => {
		const vehicle = parseStoredDraft(makeDraft(), NOW, MAX_AGE)?.vehicles[0];
		expect(vehicle?.impairmentIds).toEqual([]);
		expect(vehicle?.endangeredPersonIds).toEqual([]);
		expect(vehicle?.endangeredPersonsNote).toBe('');
	});

	it('behandelt ein fehlendes Feld zu früheren Meldungen in alten Entwürfen als false', () => {
		const vehicle = parseStoredDraft(makeDraft(), NOW, MAX_AGE)?.vehicles[0];
		expect(vehicle?.mentionPreviousReports).toBe(false);
	});

	it('behält ein gesetztes mentionPreviousReports und verwirft Nicht-Booleans', () => {
		const parse = (value: unknown) =>
			parseStoredDraft(
				makeDraft({ vehicles: [makeVehicle({ mentionPreviousReports: value })] }),
				NOW,
				MAX_AGE
			)?.vehicles[0].mentionPreviousReports;
		expect(parse(true)).toBe(true);
		expect(parse('ja')).toBe(false);
	});

	it('behält die Stadt-Auswahl als Text, auch wenn die Stadt unbekannt ist', () => {
		const parse = (cityId: unknown) =>
			parseStoredDraft(makeDraft({ vehicles: [makeVehicle({ cityId })] }), NOW, MAX_AGE);
		expect(parse('bonn')?.vehicles[0].cityId).toBe('bonn');
		expect(parse('muenchen')?.vehicles[0].cityId).toBe('muenchen');
		expect(parse(undefined)?.vehicles[0].cityId).toBeUndefined();
	});

	it('verwirft einen Entwurf mit nicht-textueller Stadt-Auswahl', () => {
		const raw = makeDraft({ vehicles: [makeVehicle({ cityId: 42 })] });
		expect(parseStoredDraft(raw, NOW, MAX_AGE)).toBeUndefined();
	});

	it('übernimmt bekannte ids und die Notiz, verwirft unbekannte und doppelte ids', () => {
		const raw = makeDraft({
			vehicles: [
				makeVehicle({
					impairmentIds: ['gehweg-blockiert', 'gibt-es-nicht', 'gehweg-blockiert', 3],
					endangeredPersonIds: ['radfahrende', 'x'],
					endangeredPersonsNote: 'Schule'
				})
			]
		});
		const vehicle = parseStoredDraft(raw, NOW, MAX_AGE)?.vehicles[0];
		expect(vehicle?.impairmentIds).toEqual(['gehweg-blockiert']);
		expect(vehicle?.endangeredPersonIds).toEqual(['radfahrende']);
		expect(vehicle?.endangeredPersonsNote).toBe('Schule');
	});

	it('liefert Fahrzeuge und Fotos eines gültigen Entwurfs', () => {
		const raw = makeDraft({
			vehicles: [
				makeVehicle({
					impairmentIds: [],
					endangeredPersonIds: [],
					endangeredPersonsNote: '',
					mentionPreviousReports: false
				})
			]
		});
		const draft = parseStoredDraft(raw, NOW, MAX_AGE);
		expect(draft?.vehicles).toEqual(raw.vehicles as VehicleEntry[]);
		expect(draft?.photos).toEqual(raw.photos as PhotoEntry[]);
	});

	it('gibt die internen Felder des Stores nicht weiter', () => {
		expect(Object.keys(parseStoredDraft(makeDraft(), NOW, MAX_AGE) ?? {}).sort()).toEqual([
			'photos',
			'savedAt',
			'ui',
			'vehicles'
		]);
	});

	it.each([null, undefined, 'text', 42, []])('lehnt den Rohwert %j ab', (raw) => {
		expect(parseStoredDraft(raw, NOW, MAX_AGE)).toBeUndefined();
	});

	it.each([
		['savedAt fehlt', { savedAt: undefined }],
		['savedAt ist keine endliche Zahl', { savedAt: Number.NaN }],
		['vehicles ist kein Array', { vehicles: 'x' }],
		['photos ist kein Array', { photos: {} }],
		['Fahrzeug ist kein Objekt', { vehicles: [null] }],
		['Fahrzeug ohne id', { vehicles: [makeVehicle({ id: 1 })] }],
		['photoIds enthält Nicht-Strings', { vehicles: [makeVehicle({ photoIds: [1] })] }],
		['licensePlate fehlt', { vehicles: [makeVehicle({ licensePlate: undefined })] }],
		['make fehlt', { vehicles: [makeVehicle({ make: undefined })] }],
		['color fehlt', { vehicles: [makeVehicle({ color: undefined })] }],
		['incidentTypeIds ist kein Array', { vehicles: [makeVehicle({ incidentTypeIds: 'a' })] }],
		['date fehlt', { vehicles: [makeVehicle({ date: undefined })] }],
		['time fehlt', { vehicles: [makeVehicle({ time: undefined })] }],
		['timeMode unbekannt', { vehicles: [makeVehicle({ timeMode: 'x' })] }],
		['locationStreet fehlt', { vehicles: [makeVehicle({ locationStreet: undefined })] }],
		['locationPostcode fehlt', { vehicles: [makeVehicle({ locationPostcode: undefined })] }],
		['locationCity fehlt', { vehicles: [makeVehicle({ locationCity: undefined })] }],
		['Foto ist kein Objekt', { photos: [null] }],
		['Foto ohne id', { photos: [makePhoto({ id: undefined })] }],
		['Foto-Blob ist kein Blob', { photos: [makePhoto({ blob: 'x' })] }],
		['Foto ohne fileName', { photos: [makePhoto({ fileName: undefined })] }]
	])('lehnt einen Entwurf ab, wenn %s', (_name, overrides) => {
		expect(parseStoredDraft(makeDraft(overrides), NOW, MAX_AGE)).toBeUndefined();
	});

	it('akzeptiert einen Entwurf genau am Altersgrenzwert', () => {
		expect(parseStoredDraft(makeDraft({ savedAt: NOW - MAX_AGE }), NOW, MAX_AGE)).toBeDefined();
	});

	it('lehnt einen Entwurf ab, der älter als der Grenzwert ist', () => {
		expect(
			parseStoredDraft(makeDraft({ savedAt: NOW - MAX_AGE - 1 }), NOW, MAX_AGE)
		).toBeUndefined();
	});
});

describe('parseStoredDraft: ui', () => {
	const emptyUi = { collapsedVehicleIds: [], scrollY: 0, geocodeWarnings: {} };
	const parseUi = (ui: unknown) => parseStoredDraft(makeDraft({ ui }), NOW, MAX_AGE)?.ui;

	it('nutzt Standardwerte für einen Entwurf ohne ui', () => {
		expect(parseStoredDraft(makeDraft(), NOW, MAX_AGE)?.ui).toEqual(emptyUi);
	});

	it.each([null, 'text', 42, []])('nutzt Standardwerte für das ungültige ui %j', (ui) => {
		expect(parseUi(ui)).toEqual(emptyUi);
	});

	it('übernimmt gültigen Oberflächen-Zustand und gibt den Speicherzeitpunkt weiter', () => {
		const ui = {
			collapsedVehicleIds: ['v1'],
			scrollY: 350.5,
			geocodeWarnings: { v1: 'Kein GPS' }
		};
		const draft = parseStoredDraft(makeDraft({ ui }), NOW, MAX_AGE);
		expect(draft?.ui).toEqual(ui);
		expect(draft?.savedAt).toBe(NOW);
	});

	it('filtert zugeklappte ids auf vorhandene Fahrzeuge und entfernt Doppelte und Nicht-Strings', () => {
		expect(parseUi({ collapsedVehicleIds: ['v1', 'v1', 'weg', 7] })?.collapsedVehicleIds).toEqual([
			'v1'
		]);
	});

	it('ignoriert collapsedVehicleIds, wenn es kein Array ist', () => {
		expect(parseUi({ collapsedVehicleIds: 'v1' })?.collapsedVehicleIds).toEqual([]);
	});

	it.each([-5, Number.NaN, Number.POSITIVE_INFINITY, '100', null])(
		'setzt den ungültigen scrollY %j auf 0',
		(scrollY) => {
			expect(parseUi({ scrollY })?.scrollY).toBe(0);
		}
	);

	it('behält nur Hinweise zu vorhandenen Fahrzeugen mit Text', () => {
		expect(
			parseUi({ geocodeWarnings: { v1: 'Hinweis', weg: 'Hinweis', v2: 5 } })?.geocodeWarnings
		).toEqual({ v1: 'Hinweis' });
	});

	it('ignoriert geocodeWarnings, wenn es kein Objekt ist', () => {
		expect(parseUi({ geocodeWarnings: 'x' })?.geocodeWarnings).toEqual({});
	});
});

describe('parseStoredDraft: Altersgrenze von sieben Tagen', () => {
	const day = 24 * 60 * 60 * 1000;
	const sevenDays = 7 * day;

	it('lädt einen sechs Tage alten Entwurf', () => {
		expect(parseStoredDraft(makeDraft({ savedAt: NOW - 6 * day }), NOW, sevenDays)).toBeDefined();
	});

	it('verwirft einen acht Tage alten Entwurf', () => {
		expect(parseStoredDraft(makeDraft({ savedAt: NOW - 8 * day }), NOW, sevenDays)).toBeUndefined();
	});
});

describe('joinPhotoBlobs', () => {
	const blob = new Blob(['aus-dem-store']);

	it('setzt den Blob aus dem Store an ein Foto ohne Blob', () => {
		const raw = makeDraft({ photos: [makePhoto({ blob: undefined })] });
		const joined = joinPhotoBlobs(raw, new Map([['p1', blob]]));
		expect(parseStoredDraft(joined, NOW, MAX_AGE)?.photos[0].blob).toBe(blob);
	});

	it('behält den eingebetteten Blob eines Fotos im alten Format', () => {
		const raw = makeDraft();
		const joined = joinPhotoBlobs(raw, new Map([['p1', blob]]));
		expect(parseStoredDraft(joined, NOW, MAX_AGE)?.photos[0].blob).not.toBe(blob);
	});

	it('lässt ein Foto ohne Blob im Store unverändert, sodass der Entwurf ungültig wird', () => {
		const raw = makeDraft({ photos: [makePhoto({ blob: undefined })] });
		expect(parseStoredDraft(joinPhotoBlobs(raw, new Map()), NOW, MAX_AGE)).toBeUndefined();
	});

	it.each([
		['kein Objekt', 'text'],
		['photos ist kein Array', { photos: 'x' }],
		['Foto ist kein Objekt', { photos: [null] }],
		['Foto ohne id', { photos: [{ fileName: 'a' }] }]
	])('reicht den Rohwert durch, wenn %s', (_name, raw) => {
		expect(
			parseStoredDraft(joinPhotoBlobs(raw, new Map([['p1', blob]])), NOW, MAX_AGE)
		).toBeUndefined();
	});
});

describe('Original eines verpixelten Fotos', () => {
	const pixelated = new Blob(['verpixelt']);
	const original = new Blob(['original']);

	it('setzt das Original aus dem Store über originalId an das Foto', () => {
		const raw = makeDraft({ photos: [makePhoto({ blob: undefined, originalId: 'p0' })] });
		const joined = joinPhotoBlobs(
			raw,
			new Map([
				['p1', pixelated],
				['p0', original]
			])
		);
		const photo = parseStoredDraft(joined, NOW, MAX_AGE)?.photos[0];
		expect(photo?.blob).toBe(pixelated);
		expect(photo?.original).toEqual({ id: 'p0', blob: original });
		expect(photo).not.toHaveProperty('originalId');
	});

	it('behält das verpixelte Foto ohne Original, wenn dessen Blob im Store fehlt', () => {
		const raw = makeDraft({ photos: [makePhoto({ blob: undefined, originalId: 'p0' })] });
		const photo = parseStoredDraft(joinPhotoBlobs(raw, new Map([['p1', pixelated]])), NOW, MAX_AGE)
			?.photos[0];
		expect(photo?.blob).toBe(pixelated);
		expect(photo).not.toHaveProperty('original');
		expect(photo).not.toHaveProperty('originalId');
	});

	it('lädt alte Entwürfe ohne Original unverändert', () => {
		const photo = parseStoredDraft(makeDraft(), NOW, MAX_AGE)?.photos[0];
		expect(photo).not.toHaveProperty('original');
	});

	it.each([
		['kein Objekt', 'kaputt'],
		['ohne Blob', { id: 'p0' }],
		['ohne id', { blob: original }],
		['mit der id des Fotos selbst', { id: 'p1', blob: original }]
	])('verwirft ein ungültiges Original (%s) und behält das Foto', (_name, value) => {
		const photo = parseStoredDraft(
			makeDraft({ photos: [makePhoto({ original: value })] }),
			NOW,
			MAX_AGE
		)?.photos[0];
		expect(photo?.id).toBe('p1');
		expect(photo).not.toHaveProperty('original');
	});
});

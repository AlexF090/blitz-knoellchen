import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB, openDB } from 'idb';
import {
	addEntry,
	getEntry,
	listEntries,
	deleteEntry,
	clearEntries,
	getProfile,
	saveProfile,
	getDraft,
	saveDraft,
	clearDraft,
	DRAFT_MAX_AGE_MS,
	type DraftUiState,
	type HistoryEntry,
	type HistoryIncident,
	type UserProfile
} from './db';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';

// Schreibt einen rohen, ggf. schema-inkompatiblen Draft-Datensatz direkt in die bestehende
// IndexedDB — simuliert einen Entwurf aus einer Vorgängerversion, der über getDraft()/saveDraft()
// (mit aktuellem TypeScript-Typ) nicht mehr abbildbar wäre.
const writeRawDraft = async (value: unknown): Promise<void> => {
	const db = await openDB('blitz-knoellchen');
	await db.put('draft', { id: 'default', ...(value as object) });
	db.close();
};

const emptyUi: DraftUiState = { collapsedVehicleIds: [], scrollY: 0, geocodeWarnings: {} };

const saveDraftOf = (
	vehicles: VehicleEntry[],
	photos: PhotoEntry[],
	ui: DraftUiState = emptyUi
): Promise<void> => saveDraft({ vehicles, photos, ui });

const makeVehicle = (overrides: Partial<VehicleEntry> = {}): VehicleEntry => ({
	id: crypto.randomUUID(),
	photoIds: [],
	licensePlate: 'K-AB 1234',
	licensePlateCountry: 'D',
	vehicleType: 'PKW',
	make: 'Unbekannt',
	color: 'Rot',
	incidentTypeIds: ['gehweg'],
	notes: '',
	impairmentIds: [],
	endangeredPersonIds: [],
	endangeredPersonsNote: '',
	date: '2026-09-11',
	time: '12:00',
	timeMode: 'halteverstoss',
	locationStreet: 'Domkloster',
	locationHouseNumber: '4',
	locationPostcode: '50667',
	locationCity: 'Köln',
	mentionPreviousReports: false,
	...overrides
});

const makePhoto = (overrides: Partial<PhotoEntry> = {}): PhotoEntry => ({
	id: crypto.randomUUID(),
	blob: new Blob(['x'], { type: 'image/jpeg' }),
	fileName: 'foto.jpg',
	gps: null,
	date: null,
	time: null,
	...overrides
});

const makeIncident = (): HistoryIncident => ({
	cityId: 'bonn',
	timeMode: 'halteverstoss',
	date: '2026-12-01',
	time: '18:15',
	location: { street: 'Domkloster', postcode: '50667', city: 'Köln' },
	licensePlateCountry: 'D',
	licensePlate: 'K-AB1234',
	vehicleType: 'PKW',
	make: 'VW',
	color: 'Rot',
	incidentTypeIds: [],
	incidentTypeLabels: [],
	impairmentIds: [],
	impairmentLabels: [],
	endangeredPersonIds: [],
	endangeredPersonLabels: [],
	mentionPreviousReports: false,
	email: { recipient: 'demo@example.org', mode: 'demo', subject: 'S', body: 'B' }
});

const makeEntry = (overrides: Partial<HistoryEntry> = {}): HistoryEntry => {
	return {
		id: crypto.randomUUID(),
		timestamp: Date.now(),
		firstName: 'Max',
		lastName: 'Mustermann',
		locationAddress: 'Domkloster 4, 50667 Köln',
		incidentTypeLabels: ['Parken auf dem Gehweg'],
		thumbnails: [new Blob(['x'], { type: 'image/jpeg' })],
		...overrides
	};
};

// Diese Datei ist der einzige Test, der die echte IndexedDB anspricht; alle anderen mocken
// #lib/history/db.ts. Sonst hinge das Ergebnis davon ab, welche Datei zuerst läuft.
const LEGACY_ENTRY_ID = 'eintrag-aus-version-2';
let entriesAfterMigration: HistoryEntry[] = [];
let profileAfterMigration: UserProfile | undefined;

beforeAll(async () => {
	// Legt die Datenbank im Stand von Version 2 an (Historie und Profil, noch ohne Entwurf), bevor
	// db.ts sie zum ersten Mal öffnet. Der erste Zugriff unten läuft damit über den echten
	// Migrationspfad; das Neuanlegen im Test „gibt die Verbindung frei“ deckt den Pfad ab Version 0 ab.
	await deleteDB('blitz-knoellchen');
	const legacyDb = await openDB('blitz-knoellchen', 2, {
		upgrade(db) {
			const store = db.createObjectStore('entries', { keyPath: 'id' });
			store.createIndex('by-timestamp', 'timestamp');
			db.createObjectStore('profile', { keyPath: 'id' });
		}
	});
	await legacyDb.put('entries', makeEntry({ id: LEGACY_ENTRY_ID }));
	legacyDb.close();

	entriesAfterMigration = await listEntries();
	profileAfterMigration = await getProfile();
});

beforeEach(async () => {
	await clearEntries();
	await clearDraft();
	const db = await openDB('blitz-knoellchen');
	await db.clear('profile');
	db.close();
});

describe('Migration', () => {
	it('übernimmt beim Upgrade von Version 2 die Einträge und legt den Entwurfs-Store an', async () => {
		expect(entriesAfterMigration.map((entry) => entry.id)).toEqual([LEGACY_ENTRY_ID]);
		expect(profileAfterMigration).toBeUndefined();
		expect(await getDraft()).toBeUndefined();
	});

	it('gibt die Verbindung frei, wenn eine andere Verbindung die Datenbank löschen will', async () => {
		await listEntries();

		// Ohne Freigabe bliebe deleteDB hängen und der Test liefe in den Timeout.
		await deleteDB('blitz-knoellchen');

		// Der nächste Zugriff legt die Datenbank frisch an.
		const entry = makeEntry();
		await addEntry(entry);
		expect(await listEntries()).toEqual([expect.objectContaining({ id: entry.id })]);
	});
});

describe('Migration von Version 3', () => {
	it('liest einen Entwurf im alten Format mit eingebetteten Blobs', async () => {
		await deleteDB('blitz-knoellchen');
		const legacyDb = await openDB('blitz-knoellchen', 3, {
			upgrade(db) {
				const store = db.createObjectStore('entries', { keyPath: 'id' });
				store.createIndex('by-timestamp', 'timestamp');
				db.createObjectStore('profile', { keyPath: 'id' });
				db.createObjectStore('draft', { keyPath: 'id' });
			}
		});
		const vehicle = makeVehicle();
		const photo = makePhoto();
		await legacyDb.put('draft', {
			id: 'default',
			vehicles: [vehicle],
			photos: [photo],
			savedAt: Date.now()
		});
		legacyDb.close();

		const draft = await getDraft();

		expect(draft?.vehicles).toEqual([vehicle]);
		expect(draft?.photos.map((p) => [p.id, p.blob.size])).toEqual([[photo.id, 1]]);
	});
});

describe('Migration von Version 4', () => {
	it('ordnet Einträge ohne Stadt der Bußgeldstelle Köln zu und lässt Einträge ohne Vorfall unverändert', async () => {
		await deleteDB('blitz-knoellchen');
		const legacyDb = await openDB('blitz-knoellchen', 4, {
			upgrade(db) {
				const store = db.createObjectStore('entries', { keyPath: 'id' });
				store.createIndex('by-timestamp', 'timestamp');
				db.createObjectStore('profile', { keyPath: 'id' });
				db.createObjectStore('draft', { keyPath: 'id' });
				db.createObjectStore('draftPhotos', { keyPath: 'id' });
			}
		});
		const incidentWithoutCity: Partial<HistoryIncident> = makeIncident();
		delete incidentWithoutCity.cityId;
		await legacyDb.put('entries', {
			...makeEntry({ id: 'mit-vorfall', timestamp: 2 }),
			incident: incidentWithoutCity
		});
		await legacyDb.put('entries', makeEntry({ id: 'ohne-vorfall', timestamp: 1 }));
		legacyDb.close();

		const entries = await listEntries();

		expect(entries.map((entry) => [entry.id, entry.incident?.cityId])).toEqual([
			['mit-vorfall', 'koeln'],
			['ohne-vorfall', undefined]
		]);
		expect(entries[1]).not.toHaveProperty('incident');
	});
});

describe('fehlgeschlagene Migration von Version 4', () => {
	const createLegacyDatabaseWithEntryWithoutCity = async () => {
		await deleteDB('blitz-knoellchen');
		const legacyDb = await openDB('blitz-knoellchen', 4, {
			upgrade(db) {
				const store = db.createObjectStore('entries', { keyPath: 'id' });
				store.createIndex('by-timestamp', 'timestamp');
				db.createObjectStore('profile', { keyPath: 'id' });
				db.createObjectStore('draft', { keyPath: 'id' });
				db.createObjectStore('draftPhotos', { keyPath: 'id' });
			}
		});
		const incidentWithoutCity: Partial<HistoryIncident> = makeIncident();
		delete incidentWithoutCity.cityId;
		await legacyDb.put('entries', {
			...makeEntry({ id: 'mit-vorfall' }),
			incident: incidentWithoutCity
		});
		legacyDb.close();
	};

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('meldet den Fehler an den Aufrufer und öffnet die Datenbank beim nächsten Zugriff erneut', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		await createLegacyDatabaseWithEntryWithoutCity();
		const update = vi.spyOn(IDBCursor.prototype, 'update').mockImplementation(() => {
			throw new DOMException('Schreiben nicht möglich', 'DataError');
		});

		await expect(listEntries()).rejects.toThrow();
		expect(consoleError).toHaveBeenCalledWith(
			'Historie-Einträge ließen sich keiner Stadt zuordnen',
			expect.any(DOMException)
		);
		expect(consoleError).toHaveBeenCalledWith(
			'Upgrade der Historie-Datenbank abgebrochen',
			expect.objectContaining({ name: 'AbortError' })
		);

		update.mockRestore();
		const entries = await listEntries();
		expect(entries.map((entry) => entry.incident?.cityId)).toEqual(['koeln']);
	});

	it('protokolliert einen InvalidStateError beim Abbrechen, statt ihn unbehandelt zu werfen', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		await createLegacyDatabaseWithEntryWithoutCity();
		const unhandled = vi.fn((event: PromiseRejectionEvent) => event.preventDefault());
		window.addEventListener('unhandledrejection', unhandled);
		vi.spyOn(IDBCursor.prototype, 'update').mockImplementation(() => {
			throw new DOMException('Schreiben nicht möglich', 'DataError');
		});
		const originalAbort = IDBTransaction.prototype.abort;
		vi.spyOn(IDBTransaction.prototype, 'abort').mockImplementation(function (this: IDBTransaction) {
			originalAbort.call(this);
			throw new DOMException('Transaktion bereits beendet', 'InvalidStateError');
		});

		await expect(listEntries()).rejects.toThrow();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(consoleError).toHaveBeenCalledWith(
			'Upgrade-Transaktion ließ sich nicht abbrechen',
			expect.objectContaining({ name: 'InvalidStateError' })
		);
		expect(unhandled).not.toHaveBeenCalled();
		window.removeEventListener('unhandledrejection', unhandled);
	});
});

describe('history db', () => {
	it('speichert und liest einen Eintrag', async () => {
		const entry = makeEntry();
		await addEntry(entry);
		const loaded = await getEntry(entry.id);
		expect(loaded?.id).toBe(entry.id);
		expect(loaded?.locationAddress).toBe(entry.locationAddress);
	});

	it('listet Einträge absteigend nach Zeitstempel', async () => {
		const older = makeEntry({ timestamp: 1000 });
		const newer = makeEntry({ timestamp: 2000 });
		await addEntry(older);
		await addEntry(newer);

		const entries = await listEntries();
		const olderIndex = entries.findIndex((e) => e.id === older.id);
		const newerIndex = entries.findIndex((e) => e.id === newer.id);
		expect(newerIndex).toBeLessThan(olderIndex);
	});

	it('löscht einen einzelnen Eintrag', async () => {
		const toDelete = makeEntry();
		const toKeep = makeEntry();
		await addEntry(toDelete);
		await addEntry(toKeep);

		await deleteEntry(toDelete.id);

		expect(await getEntry(toDelete.id)).toBeUndefined();
		const remainingIds = (await listEntries()).map((e) => e.id);
		expect(remainingIds).not.toContain(toDelete.id);
		expect(remainingIds).toContain(toKeep.id);
	});

	it('löscht alle Einträge', async () => {
		await addEntry(makeEntry());
		await addEntry(makeEntry());

		await clearEntries();

		expect(await listEntries()).toEqual([]);
	});
});

describe('user profile', () => {
	it('speichert und liest ein Profil', async () => {
		const profile: UserProfile = {
			firstName: 'Max',
			lastName: 'Mustermann',
			addressStreet: 'Musterstraße 1',
			addressPostcode: '50667',
			addressCity: 'Köln',
			email: 'max@example.com'
		};
		await saveProfile(profile);
		expect(await getProfile()).toEqual(profile);
	});

	it('liefert undefined, wenn noch kein Profil gespeichert ist', async () => {
		expect(await getProfile()).toBeUndefined();
	});

	it('überschreibt ein bestehendes Profil beim erneuten Speichern', async () => {
		await saveProfile({
			firstName: 'Erika',
			lastName: 'Musterfrau',
			addressStreet: 'Musterweg 2',
			addressPostcode: '50668',
			addressCity: 'Köln',
			email: 'erika@example.com'
		});
		const loaded = await getProfile();
		expect(loaded?.firstName).toBe('Erika');
	});
});

describe('draft', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('speichert und liest einen Entwurf', async () => {
		const vehicle = makeVehicle();
		const photo = makePhoto();
		await saveDraftOf([vehicle], [photo]);

		const draft = await getDraft();
		expect(draft?.vehicles).toEqual([vehicle]);
		expect(draft?.photos.map((p) => p.id)).toEqual([photo.id]);
	});

	it('räumt verwaiste Foto-Blobs auf, wenn kein Entwurfsdatensatz existiert', async () => {
		const db = await openDB('blitz-knoellchen');
		await db.put('draftPhotos', { id: 'orphan', blob: new Blob(['x']) });
		db.close();

		expect(await getDraft()).toBeUndefined();

		const checkDb = await openDB('blitz-knoellchen');
		expect(await checkDb.count('draftPhotos')).toBe(0);
		checkDb.close();
	});

	it('speichert Oberflächen-Zustand und Speicherzeitpunkt und liest sie wieder', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(1_000_000);
		const vehicle = makeVehicle();
		const ui: DraftUiState = {
			collapsedVehicleIds: [vehicle.id],
			scrollY: 420,
			geocodeWarnings: { [vehicle.id]: 'Kein GPS' }
		};
		await saveDraftOf([vehicle], [], ui);

		const draft = await getDraft();
		expect(draft?.ui).toEqual(ui);
		expect(draft?.savedAt).toBe(1_000_000);
	});

	it('liefert Standardwerte für den Oberflächen-Zustand eines Entwurfs ohne ui', async () => {
		await writeRawDraft({ vehicles: [makeVehicle()], photos: [], savedAt: Date.now() });

		expect((await getDraft())?.ui).toEqual(emptyUi);
	});

	it('hält einen Entwurf sechs Tage lang und verwirft ihn nach acht Tagen', async () => {
		const day = 24 * 60 * 60 * 1000;
		vi.useFakeTimers();
		vi.setSystemTime(0);
		await saveDraftOf([makeVehicle()], []);

		vi.setSystemTime(6 * day);
		expect(await getDraft()).toBeDefined();

		vi.setSystemTime(8 * day);
		expect(await getDraft()).toBeUndefined();
	});

	it('überschreibt einen bestehenden Entwurf beim erneuten Speichern', async () => {
		await saveDraftOf([makeVehicle({ licensePlate: 'K-AA 1' })], []);
		await saveDraftOf([makeVehicle({ licensePlate: 'K-BB 2' })], []);

		const draft = await getDraft();
		expect(draft?.vehicles).toHaveLength(1);
		expect(draft?.vehicles[0].licensePlate).toBe('K-BB 2');
	});

	it('liefert undefined, wenn kein Entwurf existiert', async () => {
		await clearDraft();
		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen abgelaufenen Entwurf und löscht ihn', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(0);
		await saveDraftOf([makeVehicle()], []);

		vi.setSystemTime(DRAFT_MAX_AGE_MS + 1);
		expect(await getDraft()).toBeUndefined();

		vi.useRealTimers();
		expect(await getDraft()).toBeUndefined();
	});

	it('löscht einen Entwurf explizit', async () => {
		await saveDraftOf([makeVehicle()], []);
		await clearDraft();
		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen strukturell inkompatiblen Alt-Entwurf (fehlendes photoIds) und löscht ihn', async () => {
		const legacyVehicle = { ...makeVehicle(), photoIds: undefined };
		await writeRawDraft({ vehicles: [legacyVehicle], photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
		// nach dem Verwerfen bleibt kein Rest-Draft zurück
		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit fehlendem savedAt statt ihn als frisch zu behandeln', async () => {
		await writeRawDraft({ vehicles: [makeVehicle()], photos: [] });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit nicht-stringwertiger Foto-ID am Fahrzeug', async () => {
		const vehicle = { ...makeVehicle(), photoIds: [123] };
		await writeRawDraft({ vehicles: [vehicle], photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit strukturell inkompatiblem Foto (fehlendes blob)', async () => {
		const legacyPhoto = { ...makePhoto(), blob: undefined };
		await writeRawDraft({
			vehicles: [makeVehicle()],
			photos: [legacyPhoto],
			savedAt: Date.now()
		});

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf, wenn vehicles kein Array ist', async () => {
		await writeRawDraft({ vehicles: 'nicht-array', photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit ungültigem timeMode', async () => {
		const legacyVehicle = { ...makeVehicle(), timeMode: 'unbekannt' };
		await writeRawDraft({ vehicles: [legacyVehicle], photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf, dessen Fahrzeugeintrag kein Objekt ist', async () => {
		await writeRawDraft({ vehicles: [null], photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit nicht-stringwertiger Fahrzeug-id', async () => {
		const legacyVehicle = { ...makeVehicle(), id: 123 };
		await writeRawDraft({ vehicles: [legacyVehicle], photos: [], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf, wenn photos kein Array ist', async () => {
		await writeRawDraft({ vehicles: [makeVehicle()], photos: 'nicht-array', savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf, dessen Foto-Eintrag kein Objekt ist', async () => {
		await writeRawDraft({ vehicles: [], photos: [null], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	it('verwirft einen Entwurf mit nicht-stringwertigem Foto-Dateinamen', async () => {
		const legacyPhoto = { ...makePhoto(), fileName: 42 };
		await writeRawDraft({ vehicles: [], photos: [legacyPhoto], savedAt: Date.now() });

		expect(await getDraft()).toBeUndefined();
	});

	describe('Foto-Store', () => {
		const readPhotoBlobs = async () => {
			const db = await openDB('blitz-knoellchen');
			const photoBlobs = await db.getAll('draftPhotos');
			db.close();
			return photoBlobs as { id: string; blob: Blob }[];
		};

		it('speichert die Blobs im Foto-Store und nicht im Entwurfsdatensatz', async () => {
			const photo = makePhoto();
			await saveDraftOf([makeVehicle()], [photo]);

			const db = await openDB('blitz-knoellchen');
			const record = await db.get('draft', 'default');
			db.close();
			expect(record.photos).toEqual([expect.not.objectContaining({ blob: expect.anything() })]);
			expect((await readPhotoBlobs()).map((entry) => entry.id)).toEqual([photo.id]);
			expect((await getDraft())?.photos[0].blob.size).toBe(1);
		});

		it('schreibt den Blob eines bereits gespeicherten Fotos nicht erneut', async () => {
			const photo = makePhoto({ blob: new Blob(['original'], { type: 'image/jpeg' }) });
			await saveDraftOf([makeVehicle()], [photo]);

			// Gleiche id, anderer Inhalt: Würde der Blob neu geschrieben, läge danach der neue vor.
			await saveDraftOf([makeVehicle()], [{ ...photo, blob: new Blob(['ersatz']) }]);

			const [stored] = await readPhotoBlobs();
			expect(await stored.blob.text()).toBe('original');
		});

		it('aktualisiert die Metadaten eines bereits gespeicherten Fotos', async () => {
			const photo = makePhoto();
			await saveDraftOf([makeVehicle()], [photo]);
			await saveDraftOf([makeVehicle()], [{ ...photo, date: '2026-09-11' }]);

			expect((await getDraft())?.photos[0].date).toBe('2026-09-11');
		});

		it('entfernt ein nicht mehr vorhandenes Foto aus dem Foto-Store', async () => {
			const kept = makePhoto();
			const removed = makePhoto();
			await saveDraftOf([makeVehicle()], [kept, removed]);
			await saveDraftOf([makeVehicle()], [kept]);

			expect((await readPhotoBlobs()).map((entry) => entry.id)).toEqual([kept.id]);
		});

		it('speichert das Original eines verpixelten Fotos und liest es wieder', async () => {
			const original = { id: 'original-id', blob: new Blob(['original']) };
			const photo = makePhoto({ blob: new Blob(['verpixelt']), original });
			await saveDraftOf([makeVehicle()], [photo]);

			const db = await openDB('blitz-knoellchen');
			const record = await db.get('draft', 'default');
			db.close();
			expect(record.photos[0]).toEqual(
				expect.objectContaining({ id: photo.id, originalId: 'original-id' })
			);
			expect(record.photos[0]).not.toHaveProperty('original');
			expect((await readPhotoBlobs()).map((entry) => entry.id).sort()).toEqual(
				[photo.id, 'original-id'].sort()
			);

			const loaded = (await getDraft())?.photos[0];
			expect(await loaded?.blob.text()).toBe('verpixelt');
			expect(loaded?.original?.id).toBe('original-id');
			expect(await loaded?.original?.blob.text()).toBe('original');
		});

		it('behält den Blob beim Wiederherstellen des Originals unter dessen alter id', async () => {
			const originalBlob = new Blob(['original']);
			const restored = makePhoto({ blob: originalBlob });
			const pixelated = makePhoto({
				blob: new Blob(['verpixelt']),
				original: { id: restored.id, blob: originalBlob }
			});
			await saveDraftOf([makeVehicle()], [pixelated]);
			await saveDraftOf([makeVehicle()], [restored]);

			const photoBlobs = await readPhotoBlobs();
			expect(photoBlobs.map((entry) => entry.id)).toEqual([restored.id]);
			expect(await photoBlobs[0].blob.text()).toBe('original');
		});

		it('löscht das Original, sobald kein Foto es mehr trägt', async () => {
			const original = { id: 'original-id', blob: new Blob(['original']) };
			const photo = makePhoto({ original });
			await saveDraftOf([makeVehicle()], [photo]);
			// Wie nach dem Absenden: Das verpixelte Foto bleibt, das Original fällt weg.
			await saveDraftOf([makeVehicle()], [{ ...photo, original: undefined }]);

			expect((await readPhotoBlobs()).map((entry) => entry.id)).toEqual([photo.id]);
			expect((await getDraft())?.photos[0]).not.toHaveProperty('original');
		});

		it('leert beim Löschen des Entwurfs beide Stores', async () => {
			await saveDraftOf([makeVehicle()], [makePhoto()]);
			await clearDraft();

			const db = await openDB('blitz-knoellchen');
			expect(await db.count('draft')).toBe(0);
			expect(await db.count('draftPhotos')).toBe(0);
			db.close();
		});

		it('verwirft einen Entwurf, dessen Foto-Blob im Store fehlt, samt Fotos', async () => {
			const photo = makePhoto();
			await saveDraftOf([makeVehicle()], [photo]);
			const db = await openDB('blitz-knoellchen');
			await db.delete('draftPhotos', photo.id);
			db.close();

			expect(await getDraft()).toBeUndefined();
			expect(await getDraft()).toBeUndefined();
		});

		it('räumt beim Verwerfen eines ungültigen Entwurfs den Foto-Store auf', async () => {
			await saveDraftOf([makeVehicle()], [makePhoto()]);
			await writeRawDraft({ vehicles: 'nicht-array', photos: [], savedAt: Date.now() });

			expect(await getDraft()).toBeUndefined();
			expect(await readPhotoBlobs()).toEqual([]);
		});
	});
});

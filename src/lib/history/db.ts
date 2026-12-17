import {
	openDB,
	type DBSchema,
	type IDBPDatabase,
	type IDBPTransaction,
	type StoreNames
} from 'idb';
import { joinPhotoBlobs, parseStoredDraft } from './draftSchema';
import { CITY_ID_OF_ENTRIES_WITHOUT_CITY } from '#lib/config/cities.ts';
import type { FineRange } from '#lib/fines/estimateFine.ts';
import type { PhotoEntry, VehicleEntry } from '#lib/validation/formSchema.ts';

/** Die gesendete E-Mail einer Anzeige, so wie sie an die Bußgeldstelle ging. */
export interface HistorySentEmail {
	recipient: string;
	mode: 'demo' | 'live';
	subject: string;
	body: string;
}

/** Der vollständige Vorfall zum Versandzeitpunkt; fehlt bei Einträgen älterer App-Versionen. */
export interface HistoryIncident {
	/** Stadt, an deren Bußgeldstelle die Anzeige ging (`City.id`). */
	cityId: string;
	timeMode: 'halteverstoss' | 'parkverstoss';
	/** Tatdatum als ISO-Datum (JJJJ-MM-TT). */
	date: string;
	time: string;
	/** Nur bei einem Parkverstoß. */
	endTime?: string;
	location: {
		street: string;
		houseNumber?: string;
		postcode: string;
		city: string;
		/** GPS-Position des ersten Fotos, falls vorhanden. */
		gps?: { lat: number; lon: number };
	};
	licensePlateCountry: string;
	/** Normalisiert (z. B. „K-AB1234“). */
	licensePlate: string;
	vehicleType: string;
	make: string;
	color: string;
	incidentTypeIds: string[];
	incidentTypeLabels: string[];
	impairmentIds: string[];
	impairmentLabels: string[];
	endangeredPersonIds: string[];
	endangeredPersonLabels: string[];
	notes?: string;
	endangeredPersonsNote?: string;
	mentionPreviousReports: boolean;
	email: HistorySentEmail;
}

/** Eine abgesendete Anzeige, wie sie in der lokalen Historie gespeichert wird. */
export interface HistoryEntry {
	id: string;
	timestamp: number;
	firstName: string;
	lastName: string;
	locationAddress: string;
	incidentTypeLabels: string[];
	licensePlate?: string;
	licensePlateCountry?: string;
	vehicleType?: string;
	make?: string;
	color?: string;
	notes?: string;
	/** Ausmaß der Behinderung; fehlt bei Einträgen aus älteren App-Versionen. */
	impairmentLabels?: string[];
	/** Gefährdete Personen; fehlt bei Einträgen aus älteren App-Versionen. */
	endangeredPersonLabels?: string[];
	endangeredPersonsNote?: string;
	/** Geschätztes Bußgeld zum Zeitpunkt des Versands; fehlt bei Einträgen älterer Versionen. */
	fineEstimate?: FineRange;
	/** Alle Angaben zum Vorfall samt Mailtext; die flachen Felder oben bleiben für alte Einträge. */
	incident?: HistoryIncident;
	thumbnails: Blob[];
}

/** Die wiederverwendeten Stammdaten des Melders. */
export interface UserProfile {
	firstName: string;
	lastName: string;
	addressStreet: string;
	addressPostcode: string;
	addressCity: string;
	email: string;
	phone?: string;
}

interface StoredUserProfile extends UserProfile {
	id: string;
}

/** Oberflächen-Zustand des Formulars, den ein fortgesetzter Entwurf wiederherstellt. */
export interface DraftUiState {
	/** Ids der zugeklappten Fahrzeug-Karten. */
	collapsedVehicleIds: string[];
	/** Vertikale Scrollposition der Seite in Pixeln. */
	scrollY: number;
	/** Hinweise zur Adressauflösung je Fahrzeug-id. */
	geocodeWarnings: Record<string, string>;
}

/** Der zwischengespeicherte, noch nicht abgesendete Formularstand. */
export interface DraftFormData {
	vehicles: VehicleEntry[];
	photos: PhotoEntry[];
	ui: DraftUiState;
}

/** Ein gelesener Entwurf samt dem Zeitpunkt (Epoch-Millisekunden), zu dem er gespeichert wurde. */
export interface LoadedDraft extends DraftFormData {
	savedAt: number;
}

/**
 * Foto-Metadaten im Entwurfsdatensatz. Die Blobs von Foto und Original liegen separat im Store
 * `draftPhotos`, das Original unter `originalId`.
 */
interface StoredDraftPhoto extends Omit<PhotoEntry, 'blob' | 'original'> {
	originalId?: string;
}

interface StoredDraft {
	id: string;
	vehicles: VehicleEntry[];
	photos: StoredDraftPhoto[];
	ui: DraftUiState;
	savedAt: number;
}

interface StoredDraftPhotoBlob {
	id: string;
	blob: Blob;
}

interface BlitzKnoellchenDB extends DBSchema {
	entries: {
		key: string;
		value: HistoryEntry;
		indexes: { 'by-timestamp': number };
	};
	profile: {
		key: string;
		value: StoredUserProfile;
	};
	draft: {
		key: string;
		value: StoredDraft;
	};
	draftPhotos: {
		key: string;
		value: StoredDraftPhotoBlob;
	};
}

const DB_NAME = 'blitz-knoellchen';
const STORE_NAME = 'entries';
const PROFILE_STORE_NAME = 'profile';
const PROFILE_KEY = 'default';
const DRAFT_STORE_NAME = 'draft';
const DRAFT_PHOTO_STORE_NAME = 'draftPhotos';
const DRAFT_KEY = 'default';

/** Höchstalter eines Entwurfs; ältere werden beim nächsten Laden verworfen. */
// Ein nie abgesendeter Entwurf soll nicht unbegrenzt als Datenschutz-Altlast in der IndexedDB
// liegen bleiben; sieben Tage reichen, um die Anzeige später in Ruhe fortzusetzen.
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let dbPromise: Promise<IDBPDatabase<BlitzKnoellchenDB>> | undefined;

/** Die Transaktion, in der `upgrade` die Datenbank auf den neuen Stand bringt. */
type UpgradeTransaction = IDBPTransaction<
	BlitzKnoellchenDB,
	StoreNames<BlitzKnoellchenDB>[],
	'versionchange'
>;

/**
 * Trägt bei jedem Eintrag mit Vorfall ohne Stadt die Stadt `CITY_ID_OF_ENTRIES_WITHOUT_CITY` ein,
 * damit jeder Vorfall in der Datenbank eine Stadt hat.
 */
const assignCityToEntriesWithoutCity = async (transaction: UpgradeTransaction) => {
	let cursor = await transaction.objectStore(STORE_NAME).openCursor();
	while (cursor) {
		const entry = cursor.value;
		if (entry.incident && !entry.incident.cityId) {
			await cursor.update({
				...entry,
				incident: { ...entry.incident, cityId: CITY_ID_OF_ENTRIES_WITHOUT_CITY }
			});
		}
		cursor = await cursor.continue();
	}
};

/**
 * Bricht die Upgrade-Transaktion ab. Hat ein fehlgeschlagener Request sie schon abgebrochen,
 * wirft `abort()` einen `InvalidStateError`; der Abbruch ist dann bereits erfolgt, der Fehler
 * wird nur protokolliert.
 */
const abortUpgrade = (transaction: UpgradeTransaction) => {
	try {
		transaction.abort();
	} catch (abortError) {
		console.error('Upgrade-Transaktion ließ sich nicht abbrechen', abortError);
	}
};

const getDb = () => {
	if (dbPromise) return dbPromise;
	const opening = openDB<BlitzKnoellchenDB>(DB_NAME, 5, {
		upgrade(db, oldVersion, _newVersion, transaction) {
			if (oldVersion < 1) {
				const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
				store.createIndex('by-timestamp', 'timestamp');
			}
			if (oldVersion < 2) {
				db.createObjectStore(PROFILE_STORE_NAME, { keyPath: 'id' });
			}
			if (oldVersion < 3) {
				db.createObjectStore(DRAFT_STORE_NAME, { keyPath: 'id' });
			}
			if (oldVersion < 4) {
				db.createObjectStore(DRAFT_PHOTO_STORE_NAME, { keyPath: 'id' });
			}
			// Bricht die Transaktion ab, lehnt `done` ab. Ohne Handler meldete der Browser das als
			// unbehandelte Ablehnung; die Aufrufer erfahren den Fehler über `openDB`.
			transaction.done.catch((error: unknown) => {
				console.error('Upgrade der Historie-Datenbank abgebrochen', error);
			});
			// `upgrade` läuft nur für Stände unterhalb der aktuellen Version, die Zuordnung also
			// immer. Ein Fehler bricht die Upgrade-Transaktion ab; `openDB` scheitert dann, die
			// Datenbank bleibt auf dem alten Stand, und der nächste Zugriff versucht es erneut.
			assignCityToEntriesWithoutCity(transaction).catch((error: unknown) => {
				console.error('Historie-Einträge ließen sich keiner Stadt zuordnen', error);
				abortUpgrade(transaction);
			});
		},
		// Eine andere Verbindung will die Datenbank upgraden oder löschen, z.B. eine neuere
		// App-Version in einem zweiten Tab. Ohne Freigabe wartet sie unbegrenzt auf diese hier.
		// Der nächste Zugriff öffnet die Datenbank neu.
		blocking() {
			const openConnection = dbPromise;
			dbPromise = undefined;
			void openConnection?.then((db) => db.close());
		}
	});
	dbPromise = opening;
	// Eine gescheiterte Öffnung bleibt nicht im Cache, sonst scheiterte jeder weitere Zugriff mit
	// demselben Fehler. Der Fehler selbst geht über `opening` an die Aufrufer. Bis die Öffnung
	// scheitert, liefert `getDb` `opening` aus dem Cache, und `blocking` setzt ihn nur bei einer
	// offenen Verbindung zurück; der Cache hält beim Scheitern also immer `opening`.
	opening.catch(() => {
		dbPromise = undefined;
	});
	return opening;
};

/** Speichert einen Historie-Eintrag; ein Eintrag mit gleicher id wird ersetzt. */
export const addEntry = async (entry: HistoryEntry): Promise<void> => {
	const db = await getDb();
	await db.put(STORE_NAME, entry);
};

/** Liefert alle Historie-Einträge, neueste zuerst. */
export const listEntries = async (): Promise<HistoryEntry[]> => {
	const db = await getDb();
	const entries = await db.getAllFromIndex(STORE_NAME, 'by-timestamp');
	// Der Index liefert aufsteigend; die Anzeige beginnt mit dem jüngsten Eintrag.
	return entries.reverse();
};

/** Liest einen einzelnen Historie-Eintrag, oder `undefined`, wenn es ihn nicht gibt. */
export const getEntry = async (id: string): Promise<HistoryEntry | undefined> => {
	const db = await getDb();
	return db.get(STORE_NAME, id);
};

/** Löscht einen einzelnen Historie-Eintrag. */
export const deleteEntry = async (id: string): Promise<void> => {
	const db = await getDb();
	await db.delete(STORE_NAME, id);
};

/** Löscht die gesamte Historie. */
export const clearEntries = async (): Promise<void> => {
	const db = await getDb();
	await db.clear(STORE_NAME);
};

/** Liest das gespeicherte Melderprofil, oder `undefined`, wenn noch keines angelegt wurde. */
export const getProfile = async (): Promise<UserProfile | undefined> => {
	const db = await getDb();
	const stored = await db.get(PROFILE_STORE_NAME, PROFILE_KEY);
	if (!stored) return undefined;
	// Felder einzeln übernehmen, damit der interne Store-Key `id` nicht nach außen dringt.
	const { firstName, lastName, addressStreet, addressPostcode, addressCity, email, phone } = stored;
	return {
		firstName,
		lastName,
		addressStreet,
		addressPostcode,
		addressCity,
		email,
		phone
	};
};

/** Speichert das Melderprofil und überschreibt dabei das bisherige. */
export const saveProfile = async (profile: UserProfile): Promise<void> => {
	const db = await getDb();
	await db.put(PROFILE_STORE_NAME, { ...profile, id: PROFILE_KEY });
};

/**
 * Liest den zwischengespeicherten Entwurf. Ein ungültiger oder zu alter Entwurf wird gelöscht
 * und als `undefined` gemeldet.
 */
export const getDraft = async (): Promise<LoadedDraft | undefined> => {
	const db = await getDb();
	const transaction = db.transaction([DRAFT_STORE_NAME, DRAFT_PHOTO_STORE_NAME], 'readwrite');
	const stored = await transaction.objectStore(DRAFT_STORE_NAME).get(DRAFT_KEY);
	if (!stored) {
		// Blobs ohne Datensatz stammen aus einem abgebrochenen Schreibvorgang und wären sonst
		// dauerhaft unerreichbar.
		await Promise.all([transaction.objectStore(DRAFT_PHOTO_STORE_NAME).clear(), transaction.done]);
		return undefined;
	}

	const photoBlobs = await transaction.objectStore(DRAFT_PHOTO_STORE_NAME).getAll();
	const blobsById = new Map(photoBlobs.map((photoBlob) => [photoBlob.id, photoBlob.blob]));
	const draft = parseStoredDraft(joinPhotoBlobs(stored, blobsById), Date.now(), DRAFT_MAX_AGE_MS);
	if (!draft) {
		await Promise.all([
			transaction.objectStore(DRAFT_STORE_NAME).delete(DRAFT_KEY),
			transaction.objectStore(DRAFT_PHOTO_STORE_NAME).clear()
		]);
	}
	await transaction.done;
	return draft;
};

/**
 * Speichert den aktuellen Formularstand als Entwurf und aktualisiert dessen Zeitstempel.
 * Fotos liegen in einem eigenen Store: Der Autosave schreibt nur Metadaten neu und legt die
 * Blobs bislang unbekannter Fotos und Originale an; nicht mehr referenzierte Blobs löscht er.
 */
export const saveDraft = async ({ vehicles, photos, ui }: DraftFormData): Promise<void> => {
	const db = await getDb();
	const transaction = db.transaction([DRAFT_STORE_NAME, DRAFT_PHOTO_STORE_NAME], 'readwrite');
	const photoStore = transaction.objectStore(DRAFT_PHOTO_STORE_NAME);

	// Alles außer den Blobs ist Metadaten, neue Felder von `PhotoEntry` werden so mitgespeichert.
	const photoMetadata: StoredDraftPhoto[] = photos.map((photo) => {
		// Der Blob wird nur zum Abtrennen aus dem Rest-Objekt benannt.
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		const { blob, original, ...metadata } = photo;
		return original ? { ...metadata, originalId: original.id } : metadata;
	});
	// Das Original eines verpixelten Fotos liegt wie ein eigenes Foto unter seiner alten id.
	const blobsToStore = photos.flatMap((photo) => [
		{ id: photo.id, blob: photo.blob },
		...(photo.original ? [{ id: photo.original.id, blob: photo.original.blob }] : [])
	]);
	const storedIds = new Set(await photoStore.getAllKeys());
	const currentIds = new Set(blobsToStore.map((photoBlob) => photoBlob.id));

	await Promise.all([
		transaction.objectStore(DRAFT_STORE_NAME).put({
			id: DRAFT_KEY,
			vehicles,
			photos: photoMetadata,
			ui,
			savedAt: Date.now()
		}),
		// Der Blob ändert sich pro id nie (`createPhotoEntry` vergibt für jede Verarbeitung eine
		// neue id, ein wiederhergestelltes Original trägt wieder seine alte), ein vorhandener
		// Eintrag muss also nicht neu geschrieben werden.
		...blobsToStore
			.filter((photoBlob) => !storedIds.has(photoBlob.id))
			.map((photoBlob) => photoStore.put(photoBlob)),
		// Damit verschwinden auch Originale, sobald ihr Foto abgesendet oder entfernt ist.
		...[...storedIds].filter((id) => !currentIds.has(id)).map((id) => photoStore.delete(id)),
		transaction.done
	]);
};

/** Verwirft den gespeicherten Entwurf samt seiner Fotos. */
export const clearDraft = async (): Promise<void> => {
	const db = await getDb();
	const transaction = db.transaction([DRAFT_STORE_NAME, DRAFT_PHOTO_STORE_NAME], 'readwrite');
	await Promise.all([
		transaction.objectStore(DRAFT_STORE_NAME).clear(),
		transaction.objectStore(DRAFT_PHOTO_STORE_NAME).clear(),
		transaction.done
	]);
};

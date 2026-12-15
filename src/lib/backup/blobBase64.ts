/** Fallback-Medientyp für Blobs ohne eigenen Typ. */
const FALLBACK_MIME_TYPE = 'application/octet-stream';

// Große Fotos lassen sich nicht in einem Aufruf in `String.fromCharCode` entpacken, ohne den
// Argument-Stack zu sprengen; in Blöcken bleibt der Aufruf sicher.
const CHUNK_SIZE = 0x8000;

const DATA_URL_PATTERN = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/;

/** Kodiert einen Blob als Data-URL (`data:<MIME>;base64,<Daten>`). */
export const blobToDataUrl = async (blob: Blob): Promise<string> => {
	const bytes = new Uint8Array(await blob.arrayBuffer());
	let binary = '';
	for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
		binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK_SIZE));
	}
	return `data:${blob.type || FALLBACK_MIME_TYPE};base64,${btoa(binary)}`;
};

/** Prüft, ob ein Wert eine Base64-Data-URL ist, die {@link dataUrlToBlob} lesen kann. */
export const isBase64DataUrl = (value: unknown): value is string => {
	if (typeof value !== 'string') return false;
	const match = DATA_URL_PATTERN.exec(value);
	// Base64 besteht aus Vierergruppen; alles andere lässt `atob` scheitern.
	return match !== null && match[2].length % 4 === 0;
};

/** Dekodiert eine Data-URL, die {@link isBase64DataUrl} akzeptiert, zurück in einen Blob. */
export const dataUrlToBlob = (dataUrl: string): Blob => {
	const match = DATA_URL_PATTERN.exec(dataUrl);
	if (!match) throw new TypeError('Keine Base64-Data-URL.');
	const binary = atob(match[2]);
	const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
	return new Blob([bytes], { type: match[1] });
};

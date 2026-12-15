/** Dateiname der Sicherung mit Datum, z.B. `blitz-knoellchen-sicherung-2026-12-15.json`. */
export const buildBackupFileName = (date: Date = new Date()): string =>
	`blitz-knoellchen-sicherung-${date.toISOString().slice(0, 10)}.json`;

/** Wie die Sicherungsdatei das Gerät verlassen hat. */
export type BackupDelivery = 'shared' | 'downloaded' | 'cancelled';

const downloadFile = (file: File): void => {
	const url = URL.createObjectURL(file);
	const link = document.createElement('a');
	link.href = url;
	link.download = file.name;
	document.body.append(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
};

/**
 * Übergibt die Sicherung an das Teilen-Menü des Betriebssystems (iOS: „In Dateien sichern“),
 * sonst als Download.
 */
export const deliverBackup = async (json: string, fileName: string): Promise<BackupDelivery> => {
	const file = new File([json], fileName, { type: 'application/json' });
	if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
		try {
			await navigator.share({ files: [file], title: 'Blitz-Knöllchen-Sicherung' });
			return 'shared';
		} catch (error) {
			// Abbruch im Teilen-Menü ist keine Störung und löst keinen Download aus.
			if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
			// Andere Fehler (z.B. fehlende Berechtigung) fallen auf den Download zurück.
			console.error('Teilen der Sicherung fehlgeschlagen, wechsle auf den Download.', error);
		}
	}
	downloadFile(file);
	return 'downloaded';
};

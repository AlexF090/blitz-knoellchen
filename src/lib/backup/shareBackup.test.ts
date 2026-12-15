import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildBackupFileName, deliverBackup } from './shareBackup.ts';

describe('buildBackupFileName', () => {
	it('enthält das Datum', () => {
		expect(buildBackupFileName(new Date('2026-12-15T10:00:00Z'))).toBe(
			'blitz-knoellchen-sicherung-2026-12-15.json'
		);
	});
});

describe('deliverBackup', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const stubNavigator = (value: Partial<Navigator>) => vi.stubGlobal('navigator', value);
	const stubDownload = () => {
		vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
		const link = { click: vi.fn(), remove: vi.fn(), href: '', download: '' };
		vi.stubGlobal('document', {
			createElement: () => link,
			body: { append: vi.fn() }
		});
		return link;
	};

	it('teilt die Datei, wenn das Betriebssystem Dateien teilen kann', async () => {
		const share = vi.fn(async () => {});
		stubNavigator({ canShare: () => true, share });

		expect(await deliverBackup('{}', 'a.json')).toBe('shared');
		expect(share).toHaveBeenCalledOnce();
	});

	it('meldet einen Abbruch im Teilen-Menü, ohne herunterzuladen', async () => {
		const link = stubDownload();
		stubNavigator({
			canShare: () => true,
			share: async () => {
				throw new DOMException('abgebrochen', 'AbortError');
			}
		});

		expect(await deliverBackup('{}', 'a.json')).toBe('cancelled');
		expect(link.click).not.toHaveBeenCalled();
	});

	it('lädt herunter, wenn Teilen scheitert, und protokolliert den Fehler', async () => {
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		const link = stubDownload();
		stubNavigator({
			canShare: () => true,
			share: async () => {
				throw new DOMException('verboten', 'NotAllowedError');
			}
		});

		expect(await deliverBackup('{}', 'a.json')).toBe('downloaded');
		expect(link.download).toBe('a.json');
		expect(link.click).toHaveBeenCalledOnce();
		expect(consoleError).toHaveBeenCalledOnce();
	});

	it('lädt herunter, wenn Dateien nicht teilbar sind oder canShare fehlt', async () => {
		const link = stubDownload();
		stubNavigator({ canShare: () => false });
		expect(await deliverBackup('{}', 'a.json')).toBe('downloaded');

		stubNavigator({});
		expect(await deliverBackup('{}', 'a.json')).toBe('downloaded');
		expect(link.click).toHaveBeenCalledTimes(2);
	});
});

import { formatIsoDateDMY } from '#lib/format/germanDate.ts';
import { joinGermanList } from '#lib/format/joinGermanList.ts';
import type { PreviousReport } from '#lib/history/previousReport.ts';

/** Höchstzahl der im Text einzeln genannten früheren Meldungen; weitere werden nur gezählt. */
export const MAX_LISTED_PREVIOUS_REPORTS = 10;

const describeReport = (report: PreviousReport): string => {
	const date = formatIsoDateDMY(report.date);
	const place = report.location;
	if (report.source === 'submission' || !report.time) {
		// Ohne bekannte Tatzeit ist nur der Tag der Anzeige bekannt.
		return `am ${date} (Datum der Anzeige${place ? `, ${place}` : ''})`;
	}
	const time = report.endTime
		? `von ${report.time} bis ${report.endTime} Uhr`
		: `um ${report.time} Uhr`;
	return `am ${date} ${time}${place ? ` (${place})` : ''}`;
};

/**
 * Der Absatz zu früheren Meldungen gegen dasselbe Fahrzeug, oder leer ohne Meldungen. Genannt
 * werden die neuesten Meldungen bis zur Obergrenze, der Rest als Anzahl.
 */
export const buildPreviousReportsParagraph = (reports: PreviousReport[] | undefined): string => {
	if (!reports?.length) return '';
	const listed = reports.slice(-MAX_LISTED_PREVIOUS_REPORTS);
	const omittedCount = reports.length - listed.length;
	const omitted = omittedCount > 0 ? ` sowie ${omittedCount} weitere Male` : '';
	return `Dieses Fahrzeug habe ich bereits ${joinGermanList(listed.map(describeReport))}${omitted} falsch geparkt festgestellt und angezeigt.`;
};

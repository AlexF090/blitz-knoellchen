import type { AppMode } from '#lib/appMode.svelte.ts';
import type { CityId } from '#lib/config/cities.ts';
import { withAttachmentSpacing } from '#lib/email/attachmentSpacing.ts';
import {
	buildEmailTemplateInput,
	resolveVehicleIncidentTypes,
	type BuildEmailTemplateInputOptions
} from '#lib/email/buildEmailTemplateInput.ts';
import { sanitizePreviousReports, type PreviousReport } from '#lib/history/previousReport.ts';
import { buildHistoryEntry } from '#lib/history/buildHistoryEntry.ts';
import type { HistoryEntry } from '#lib/history/db.ts';
import type { PhotoEntry, ReportFormData } from '#lib/validation/formSchema.ts';
import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';
import {
	describeCitiesWithoutRecipient,
	resolveVehicleRecipient
} from './resolveVehicleRecipient.ts';
import type { SendOutcome } from './sendClient.ts';
import { buildSendFormData } from './sendFormData.ts';
import type { VehicleSendResult } from './sendResults.ts';
import {
	SINGLE_VEHICLE_MAIL_NUMBERING,
	numberVehicleMailsPerRecipient,
	type VehicleMailNumbering
} from './vehicleMailNumbering.ts';

/** Die abzusendende Anzeige plus die von außen injizierten Seiteneffekte. */
export interface SubmitVehicleReportsInput {
	form: ReportFormData;
	mode: AppMode;
	// Netzwerk-, Storage- und Zufallsquellen kommen von außen — analog zu buildHistoryEntry hält
	// das die Funktion ohne Rendering und ohne Modul-Mocking testbar.
	send: (body: FormData) => Promise<SendOutcome>;
	saveHistoryEntry: (entry: HistoryEntry) => Promise<unknown>;
	createId: () => string;
	now: () => number;
	/** Empfänger einer Stadt im Modus des Versands, wie er im Historie-Eintrag stehen soll. */
	recipientEmailFor: (cityId: CityId) => string | null;
	/** Frühere Meldungen zum Fahrzeug; ohne Funktion wird nichts erwähnt. */
	findPreviousReports?: (licensePlate: string, country: string) => Promise<PreviousReport[]>;
}

// Ersatztext, wenn sich der Mailtext nach dem Versand nicht mehr aufbauen lässt: Der Eintrag
// (Fahrzeug, Ort, Fotos) bleibt so trotzdem erhalten.
const FALLBACK_EMAIL_SUBJECT = 'Anzeige versendet';
const FALLBACK_EMAIL_BODY =
	'Die Anzeige wurde versendet. Der Mailtext konnte lokal nicht rekonstruiert werden.';

/** Wie die Bausteine der E-Mail, nur mit dem ganzen Formular statt Profil und Fahrzeuganzahl. */
interface StoredEmailInput extends Omit<
	BuildEmailTemplateInputOptions,
	'profile' | 'vehicleIndex' | 'vehicleTotal' | 'previousReports'
> {
	form: ReportFormData;
	numbering: VehicleMailNumbering;
	previousReports: PreviousReport[];
}

/**
 * Baut den Mailtext für die Historie mit denselben Funktionen und denselben bereinigten früheren
 * Meldungen wie der Server, damit der gespeicherte Text dem versendeten entspricht. Scheitert der
 * Aufbau, gilt ein Ersatztext.
 */
const buildStoredEmail = ({
	city,
	form,
	vehicle,
	incidentTypes,
	photoCount,
	numbering,
	previousReports
}: StoredEmailInput): { subject: string; body: string } => {
	try {
		return city.buildEmailBody(
			buildEmailTemplateInput({
				profile: form,
				vehicle,
				incidentTypes,
				photoCount,
				vehicleIndex: numbering.index,
				vehicleTotal: numbering.total,
				previousReports: sanitizePreviousReports(previousReports),
				city
			})
		);
	} catch (error) {
		console.error('Mailtext für die Historie konnte nicht aufgebaut werden', error);
		return { subject: FALLBACK_EMAIL_SUBJECT, body: FALLBACK_EMAIL_BODY };
	}
};

/**
 * Sendet jedes Fahrzeug als eigene Anzeige und schreibt jeden Erfolg in die Historie.
 * Liefert pro Fahrzeug ein Ergebnis; weder ein fehlgeschlagener Versand noch ein Fehler beim
 * Schreiben der Historie bricht die Schleife ab.
 */
// Eine E-Mail pro Fahrzeug, weil die Bußgeldstelle pro Vorgang eine erwartet. Sequenziell statt
// parallel, und die Historie direkt nach jedem Erfolg geschrieben, damit ein Abbruch mitten in
// der Schleife keine bereits versendete Anzeige verliert.
export const submitVehicleReports = async ({
	form,
	mode,
	send,
	saveHistoryEntry,
	createId,
	now,
	recipientEmailFor,
	findPreviousReports
}: SubmitVehicleReportsInput): Promise<VehicleSendResult[]> => {
	const photoById = new Map(form.photos.map((photo) => [photo.id, photo]));
	const results: VehicleSendResult[] = [];
	// Die Nummer in Betreff und Text zählt je Bußgeldstelle, so wie dort die Mails eintreffen.
	const mailNumbering = numberVehicleMailsPerRecipient(form.vehicles, recipientEmailFor);

	for (const vehicle of form.vehicles) {
		// Die Validierung lässt kein Fahrzeug ohne zuständige Stadt durch; falls doch, wird es nicht
		// gesendet statt an eine falsche Bußgeldstelle.
		const { city, email: recipientEmail } = resolveVehicleRecipient(vehicle, recipientEmailFor);
		if (!city || !recipientEmail) {
			const skipReason = city
				? describeCitiesWithoutRecipient([city.label])
				: 'Zur Tatort-PLZ gibt es keine zuständige Bußgeldstelle.';
			console.error('Fahrzeug wird nicht gesendet', { vehicleId: vehicle.id, skipReason });
			results.push({
				vehicleId: vehicle.id,
				licensePlate: normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry),
				ok: false,
				skipReason
			});
			continue;
		}

		// Hat einen Eintrag, sobald Stadt und Empfänger feststehen, also nach dem Überspringen oben.
		const numbering = mailNumbering.get(vehicle.id) ?? SINGLE_VEHICLE_MAIL_NUMBERING;

		const vehiclePhotos = vehicle.photoIds
			.map((id) => photoById.get(id))
			.filter((photo): photo is PhotoEntry => photo !== undefined);

		// Dieselbe Quelle wie die Vorschau; nur mit Opt-in des Melders.
		const previousReports =
			vehicle.mentionPreviousReports && findPreviousReports
				? await findPreviousReports(vehicle.licensePlate, vehicle.licensePlateCountry).catch(
						(error) => {
							console.error('Frühere Meldungen konnten nicht ermittelt werden', error);
							return [];
						}
					)
				: [];

		const outcome = await send(
			buildSendFormData({
				profile: form,
				vehicle,
				vehicleIndex: numbering.index,
				vehicleTotal: numbering.total,
				mode,
				previousReports,
				legalDeclarationConfirmed: form.legalDeclarationConfirmed,
				photos: vehiclePhotos.map((photo, photoIndex) => ({
					blob: photo.blob,
					fileName: `beweisfoto-${photoIndex + 1}.jpg`
				}))
			})
		);

		results.push({
			vehicleId: vehicle.id,
			licensePlate: normalizeLicensePlate(vehicle.licensePlate, vehicle.licensePlateCountry),
			ok: outcome.ok,
			...(outcome.ok || !outcome.blockedReason ? {} : { skipReason: outcome.blockedReason })
		});

		if (!outcome.ok) continue;

		// Die E-Mail ist bereits raus: Ein Fehler beim Schreiben der Historie darf den Versand nicht
		// als gescheitert erscheinen lassen, sonst verschickt ein erneuter Klick die Anzeige doppelt.
		try {
			const incidentTypes = resolveVehicleIncidentTypes(vehicle);
			const { subject, body } = buildStoredEmail({
				city,
				form,
				vehicle,
				incidentTypes,
				photoCount: vehiclePhotos.length,
				numbering,
				previousReports
			});
			await saveHistoryEntry(
				buildHistoryEntry({
					id: createId(),
					timestamp: now(),
					firstName: form.firstName,
					lastName: form.lastName,
					vehicle,
					cityId: city.id,
					incidentTypes,
					photos: vehiclePhotos,
					sentEmail: { recipient: recipientEmail, mode, subject, body: withAttachmentSpacing(body) }
				})
			);
		} catch (error) {
			console.error('Historien-Eintrag konnte nicht gespeichert werden', error);
		}
	}

	return results;
};

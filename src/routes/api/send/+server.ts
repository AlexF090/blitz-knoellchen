import { BREVO_API_KEY, BREVO_API_URL, EMAIL_FROM } from '$app/env/private';
import { resolveVehicleCity } from '#lib/config/resolveCity.ts';
import { getRecipientEmail } from '#lib/config/cities.server.ts';
import {
	buildEmailTemplateInput,
	resolveVehicleIncidentTypes
} from '#lib/email/buildEmailTemplateInput.ts';
import { withAttachmentSpacing } from '#lib/email/attachmentSpacing.ts';
import { readBrevoErrorCode } from '#lib/email/readBrevoErrorCode.ts';
import { hasJpegSignature } from '#lib/image/hasJpegSignature.ts';
import { describeCitiesWithoutRecipient } from '#lib/report/resolveVehicleRecipient.ts';
import { parseSendFormData } from '#lib/report/sendFormData.ts';
import { getSendRateLimiter } from '#lib/server/rateLimiters.ts';
import {
	validateReportForm,
	isFormValid,
	type PhotoEntry,
	type ReportFormData,
	type VehicleEntry
} from '#lib/validation/formSchema.ts';
import type { RequestHandler } from './$types';

// Nur für E2E-Tests überschreibbar (s. .env.example, playwright.config.ts) — zeigt dort auf einen
// lokalen Mock statt der echten Brevo-API, damit dieser Endpunkt real (inkl. Validierung,
// E-Mail-Aufbau) durchlaufen wird, ohne echte E-Mails zu versenden.
const BREVO_SEND_URL = BREVO_API_URL ?? 'https://api.brevo.com/v3/smtp/email';

/**
 * Nimmt die Anzeige eines Fahrzeugs entgegen, validiert sie erneut serverseitig und verschickt
 * sie per Brevo an die Bußgeldstelle — mit dem Melder in Reply-To und bcc.
 */
export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (!(await getSendRateLimiter().tryConsume(getClientAddress()))) {
		return Response.json(
			{ error: 'Zu viele Anfragen. Bitte später erneut versuchen.' },
			{ status: 429 }
		);
	}

	const formData = await request.formData();
	const parsed = parseSendFormData(formData);

	const photos: PhotoEntry[] = parsed.photoBlobs.map((blob, index) => ({
		id: String(index),
		blob,
		fileName: `beweisfoto-${index + 1}.jpg`,
		gps: null,
		date: null,
		time: null
	}));
	// Das Kennzeichen bleibt hier roh: parseSendFormData muss die Eingabe unverändert zurückgeben
	// (Round-Trip-Test build->parse); buildEmailTemplateInput normalisiert es für den Mailtext.
	const vehicle: VehicleEntry = {
		id: '0',
		photoIds: photos.map((photo) => photo.id),
		...parsed.vehicle
	};
	const { vehicleIndex, vehicleTotal, mode } = parsed;

	const data: ReportFormData = {
		...parsed.profile,
		photos,
		vehicles: [vehicle],
		legalDeclarationConfirmed: parsed.legalDeclarationConfirmed
	};

	// Erneute Validierung an der Trust-Boundary: die clientseitige Prüfung sagt nichts über
	// eine direkt an diesen Endpunkt gerichtete Anfrage aus. Sie lehnt auch Tatorte außerhalb
	// aller Städte, unbekannte Stadt-Auswahlen und eine fehlende Belehrung ab.
	const errors = validateReportForm(data);
	if (!isFormValid(errors)) {
		return Response.json({ error: 'Formulardaten sind ungültig.', errors }, { status: 400 });
	}

	const city = resolveVehicleCity(vehicle);
	// Nach der Validierung nicht erreichbar; schützt davor, dass Validierung und Auflösung
	// auseinanderlaufen und eine Anzeige ohne zuständige Stadt rausginge.
	if (!city) {
		return Response.json({ error: 'Keine zuständige Bußgeldstelle.' }, { status: 400 });
	}
	const incidentTypes = resolveVehicleIncidentTypes(vehicle);

	const { subject, body } = city.buildEmailBody(
		buildEmailTemplateInput({
			profile: data,
			vehicle,
			incidentTypes,
			photoCount: photos.length,
			vehicleIndex,
			vehicleTotal,
			previousReports: parsed.previousReports,
			city
		})
	);

	const photoBytes = await Promise.all(
		photos.map(async (photo) => new Uint8Array(await photo.blob.arrayBuffer()))
	);
	// Der Client schickt ausschließlich JPEGs (compressImage kodiert jedes Foto neu). Geprüft wird
	// der Inhalt, nicht nur der MIME-Typ: Den setzt der Client frei.
	const allPhotosAreJpeg = photos.every(
		(photo, index) => photo.blob.type === 'image/jpeg' && hasJpegSignature(photoBytes[index])
	);
	if (!allPhotosAreJpeg) {
		return Response.json({ error: 'Nur JPEG-Fotos sind erlaubt.' }, { status: 400 });
	}

	// Eine leere Empfänger-Variable sperrt nur diese Stadt; die Seite zeigt sie dort schon vorher
	// als nicht erreichbar, hier greift der Schutz für direkte Aufrufe.
	const recipientEmail = getRecipientEmail(city.id, mode);
	if (!recipientEmail) {
		console.error('Empfänger-E-Mail nicht konfiguriert, Versand abgelehnt', {
			cityId: city.id,
			mode
		});
		return Response.json({ error: describeCitiesWithoutRecipient([city.label]) }, { status: 503 });
	}

	const attachment = photos.map((photo, index) => ({
		name: photo.fileName,
		content: photoBytes[index].toBase64()
	}));

	try {
		const response = await fetch(BREVO_SEND_URL, {
			method: 'POST',
			headers: {
				'api-key': BREVO_API_KEY,
				'Content-Type': 'application/json',
				Accept: 'application/json'
			},
			body: JSON.stringify({
				sender: { email: EMAIL_FROM },
				to: [{ email: recipientEmail }],
				replyTo: { email: data.email },
				bcc: [{ email: data.email }],
				subject,
				textContent: withAttachmentSpacing(body),
				attachment
			})
		});

		if (!response.ok) {
			// Nur Status und Brevo-Fehlercode: Die Fehlermeldung kann E-Mail-Adressen enthalten, und
			// Logs landen in Cloudflares Workers Logs.
			console.error(
				'Brevo-Versand fehlgeschlagen:',
				response.status,
				await readBrevoErrorCode(response)
			);
			return Response.json({ error: 'Versand fehlgeschlagen.' }, { status: 502 });
		}

		return Response.json({ ok: true });
	} catch {
		// Details bewusst nicht an den Client: die Antwort ginge sonst mit Brevo-Interna an
		// einen Aufrufer, der damit ohnehin nichts anfangen kann.
		return Response.json({ error: 'Versand fehlgeschlagen.' }, { status: 502 });
	}
};

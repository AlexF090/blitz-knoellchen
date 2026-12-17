import type { EmailTemplateInput } from '#lib/config/cities.ts';
import { formatIsoDateDMY } from '#lib/format/germanDate.ts';
import { joinGermanList } from '#lib/format/joinGermanList.ts';
import { buildPreviousReportsParagraph } from '#lib/email/previousReportsSection.ts';
import { formatAddress } from '#lib/geocode/formatAddress.ts';

/** Betreff und Textkörper einer fertig gebauten Anzeigen-E-Mail. */
export interface EmailContent {
	subject: string;
	body: string;
}

const SUBJECT_BASE = 'Anzeige einer Verkehrsordnungswidrigkeit (Falschparken)';

/** Baut Betreff und Textkörper der Anzeigen-E-Mail für ein einzelnes Fahrzeug. */
export const buildEmailBody = (input: EmailTemplateInput): EmailContent => {
	const licensePlateLine = input.licensePlate?.trim() ? input.licensePlate.trim() : 'nicht erfasst';
	const vehicleSuffix =
		input.vehicleTotal && input.vehicleTotal > 1
			? ` (Fahrzeug ${input.vehicleIndex}/${input.vehicleTotal})`
			: '';
	// Kennzeichen + Datum statt eines immer identischen Basistexts: hilft der Bußgeldstelle beim
	// Zuordnen eingehender Mails und dem Melder, mehrere Anzeigen in der eigenen bcc-Kopie
	// auseinanderzuhalten. Tatort/Uhrzeit bewusst weggelassen, sonst wird der Betreff zu lang.
	const subject = `${SUBJECT_BASE} – ${licensePlateLine}, ${formatIsoDateDMY(input.date)}${vehicleSuffix}`;
	const vehicleDescriptionLine = `${input.make?.trim() || 'unbekannt'} (Farbe: ${input.color?.trim() || 'nicht angegeben'})`;
	const notes = input.notes?.trim();
	// Die TBNR erspart der Bußgeldstelle das Nachschlagen des Tatbestands.
	const incidentLabels = input.incidentTypes
		.map((t) => `${t.label} (TBNR ${t.catalogNumber})`)
		.join(', ');
	const incidentDescriptions =
		input.incidentTypes.length > 1
			? `\n${input.incidentTypes.map((t) => `- ${t.description}`).join('\n')}`
			: input.incidentTypes[0].description;
	// Jeder optionale Abschnitt ist leer oder beginnt und endet mit einem Zeilenumbruch, damit
	// zwischen den Abschnitten genau eine Leerzeile steht.
	const impairmentsSection = input.impairments?.length
		? `\nAusmaß der Behinderung:\n${input.impairments.map((sentence) => `- ${sentence}`).join('\n')}\n`
		: '';
	const endangeredPersonsNote = input.endangeredPersonsNote?.trim();
	const endangeredPersonsSentence = input.endangeredPersons?.length
		? `Durch das Fahrzeug wurden insbesondere ${joinGermanList(input.endangeredPersons)} gefährdet bzw. behindert.`
		: '';
	const endangeredPersonsContent = [endangeredPersonsSentence, endangeredPersonsNote]
		.filter(Boolean)
		.join('\n');
	const endangeredPersonsSection = endangeredPersonsContent
		? `\nGefährdete Personen: ${endangeredPersonsContent}\n`
		: '';
	const notesSection = notes ? `\nWeitere Angaben: ${notes}\n` : '';
	const previousReportsParagraph = buildPreviousReportsParagraph(input.previousReports);
	const previousReportsSection = previousReportsParagraph ? `\n${previousReportsParagraph}\n` : '';
	const locationLine = formatAddress({
		street: input.locationStreet,
		houseNumber: input.locationHouseNumber,
		postcode: input.locationPostcode,
		city: input.locationCity
	});
	const addressLine = formatAddress({
		street: input.addressStreet,
		postcode: input.addressPostcode,
		city: input.addressCity
	});
	const photoLine =
		input.photoCount > 1
			? `${input.photoCount} Beweisfotos sind dieser E-Mail beigefügt.`
			: 'Ein Beweisfoto ist dieser E-Mail beigefügt.';
	const timeLine = input.endTime?.trim()
		? `${input.time} Uhr bis ${input.endTime.trim()} Uhr`
		: `${input.time} Uhr`;
	const phoneLine = input.phone?.trim() ? `\nTelefon: ${input.phone.trim()}` : '';
	const descriptionLabel = input.incidentTypes.length > 1 ? 'Beschreibung:' : 'Beschreibung: ';
	// Direkt vor der Grußformel, damit die Bestätigung als Abschluss der Anzeige gelesen wird.
	const legalDeclaration = input.legalDeclaration?.trim();
	const legalDeclarationSection = legalDeclaration ? `\n${legalDeclaration}\n` : '';

	const introLine =
		input.incidentTypes.length > 1
			? 'hiermit zeige ich folgende Verkehrsverstöße an.'
			: 'hiermit zeige ich folgenden Verkehrsverstoß an.';

	const body = `Sehr geehrte Damen und Herren,

${introLine}

Angaben zu mir:
Name: ${input.firstName} ${input.lastName}
Anschrift: ${addressLine}
E-Mail: ${input.email.trim()}${phoneLine}

Tatzeit und Tatort
Datum: ${formatIsoDateDMY(input.date)}
Uhrzeit: ${timeLine}
Tatort: ${locationLine}

Fahrzeug und Verstoß
Kennzeichen: ${licensePlateLine}
Länderkennzeichen: ${input.licensePlateCountry?.trim() || 'D'}
Fahrzeugart: ${input.vehicleType?.trim() || 'nicht angegeben'}
Fahrzeug: ${vehicleDescriptionLine}
Art des Verstoßes: ${incidentLabels}
${descriptionLabel}${incidentDescriptions}
${impairmentsSection}${endangeredPersonsSection}${notesSection}${previousReportsSection}
${photoLine}
${legalDeclarationSection}
Mit freundlichen Grüßen
${input.firstName} ${input.lastName}`;

	return { subject, body };
};

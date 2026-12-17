/** Die DOM-ids der Meldungen unter dem Auswahlfeld „Bußgeldstelle“ eines Fahrzeugs. */
export interface CitySelectMessageIds {
	select: string;
	/** Fehlermeldung; folgt der Konvention von `FormField` (`<Feld-id>-error`). */
	error: string;
	/** Hinweis auf eine Wahl, die nicht zur PLZ passt. */
	hint: string;
	/** Hinweis auf den Wechsel zur Stadt der PLZ. */
	switched: string;
	/** Hinweis auf eine Bußgeldstelle ohne hinterlegten Empfänger. */
	missingRecipient: string;
}

/** Liefert alle DOM-ids der Auswahl, damit Komponente und `aria-describedby` dieselben nutzen. */
export const citySelectMessageIds = (vehicleId: string): CitySelectMessageIds => {
	const select = `cityId-${vehicleId}`;
	return {
		select,
		error: `${select}-error`,
		hint: `${select}-hint`,
		switched: `${select}-switched`,
		missingRecipient: `${select}-missing-recipient`
	};
};

/** Welche Meldungen das Auswahlfeld „Bußgeldstelle“ gerade zeigt. */
export interface CitySelectMessages {
	hasError: boolean;
	hasMismatchHint: boolean;
	hasSwitchNotice: boolean;
	hasMissingRecipientNotice: boolean;
}

/**
 * Setzt `aria-describedby` des Auswahlfelds aus den sichtbaren Meldungen zusammen. Fehler und
 * Hinweise können gleichzeitig stehen; der Screenreader liest alle vor.
 */
export const describeCitySelect = (
	vehicleId: string,
	{ hasError, hasMismatchHint, hasSwitchNotice, hasMissingRecipientNotice }: CitySelectMessages
): string | undefined => {
	const ids = citySelectMessageIds(vehicleId);
	return (
		[
			hasError ? ids.error : '',
			hasMismatchHint ? ids.hint : '',
			hasSwitchNotice ? ids.switched : '',
			hasMissingRecipientNotice ? ids.missingRecipient : ''
		]
			.filter(Boolean)
			.join(' ') || undefined
	);
};

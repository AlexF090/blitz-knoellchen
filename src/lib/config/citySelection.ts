import type { City } from './cities.ts';
import { findCityById, findCityByPostcode, type CityResolutionFields } from './resolveCity.ts';

/** Eine manuelle Bußgeldstellen-Wahl, die nicht zur Stadt der Tatort-PLZ passt. */
interface CityChoiceConflict {
	/** Die gewählte Stadt; `null`, wenn die gespeicherte Wahl keine bekannte Stadt ist. */
	chosenCity: City | null;
	postcodeCity: City;
}

/**
 * Findet den Widerspruch zwischen manueller Wahl und PLZ. Ohne manuelle Wahl und bei einer
 * unvollständigen oder unbekannten PLZ gibt es keinen: Dann fehlt die Stadt, zu der die Wahl im
 * Widerspruch stünde, und die Auswahl ist gerade der vorgesehene Weg.
 */
const findCityChoiceConflict = ({
	locationPostcode,
	cityId
}: CityResolutionFields): CityChoiceConflict | null => {
	if (!cityId) return null;
	const postcodeCity = findCityByPostcode(locationPostcode);
	if (!postcodeCity) return null;
	const chosenCity = findCityById(cityId);
	return chosenCity?.id === postcodeCity.id ? null : { chosenCity, postcodeCity };
};

/**
 * Prüft nach einer Änderung der Tatort-PLZ, ob eine manuelle Bußgeldstellen-Wahl zur Stadt der
 * PLZ passt. Weicht die Stadt der PLZ ab, gilt die Wahl als überholt: Die Funktion liefert den
 * Hinweis auf den Wechsel, und der Aufrufer setzt die Auswahl auf „automatisch“. Ohne
 * Widerspruch liefert sie `null`.
 */
export const describeCitySwitchForPostcode = (vehicle: CityResolutionFields): string | null => {
	const conflict = findCityChoiceConflict(vehicle);
	return conflict
		? `Bußgeldstelle wegen der PLZ auf ${conflict.postcodeCity.label} gewechselt.`
		: null;
};

/**
 * Hinweis, wenn die manuell gewählte Bußgeldstelle nicht zur Stadt der Tatort-PLZ passt, sonst
 * `null`. Er blockiert nicht: Am Stadtrand gehört eine Straße mitunter zu einer anderen Stadt als
 * ihre PLZ. Eine unbekannte Wahl meldet stattdessen die Validierung.
 */
export const describeCityOverrideMismatch = (vehicle: CityResolutionFields): string | null => {
	const conflict = findCityChoiceConflict(vehicle);
	if (!conflict?.chosenCity) return null;
	return `Die PLZ ${vehicle.locationPostcode.trim()} gehört zu ${conflict.postcodeCity.label}. Die Anzeige geht trotzdem an die Bußgeldstelle ${conflict.chosenCity.label}.`;
};

/** Zustand der Bußgeldstellen-Wahl eines Fahrzeugs, den eine PLZ-Änderung fortschreibt. */
export interface PostcodeChangeOutcome {
	/** Die PLZ, gegen die die nächste Änderung geprüft wird. */
	postcode: string;
	/** Die Bußgeldstelle nach der Änderung; `undefined` heißt „automatisch“. */
	cityId: string | undefined;
	/** Der Hinweis auf einen Wechsel; `null`, wenn keiner (mehr) gilt. */
	notice: string | null;
}

/**
 * Schreibt die Bußgeldstellen-Wahl nach einer PLZ-Änderung fort. Bleibt die PLZ gleich, ändert
 * sich nichts, auch ein stehender Hinweis bleibt: Er endet erst mit der nächsten PLZ-Änderung
 * oder wenn der Melder die Bußgeldstelle selbst wählt. Eine neue PLZ ersetzt den Hinweis; löst
 * sie einen Wechsel aus, fällt die Wahl auf „automatisch“.
 */
export const applyPostcodeChange = (
	vehicle: CityResolutionFields,
	previousPostcode: string,
	currentNotice: string | null
): PostcodeChangeOutcome => {
	if (vehicle.locationPostcode === previousPostcode) {
		return { postcode: previousPostcode, cityId: vehicle.cityId, notice: currentNotice };
	}
	const notice = describeCitySwitchForPostcode(vehicle);
	return {
		postcode: vehicle.locationPostcode,
		cityId: notice ? undefined : vehicle.cityId,
		notice
	};
};

/** Die DOM-ids der Meldungen unter dem Auswahlfeld „Bußgeldstelle“ eines Fahrzeugs. */
export interface CitySelectMessageIds {
	select: string;
	/** Fehlermeldung; folgt der Konvention von `FormField` (`<Feld-id>-error`). */
	error: string;
	/** Hinweis auf eine Wahl, die nicht zur PLZ passt. */
	hint: string;
	/** Hinweis auf den Wechsel zur Stadt der PLZ. */
	switched: string;
}

/** Liefert alle DOM-ids der Auswahl, damit Komponente und `aria-describedby` dieselben nutzen. */
export const citySelectMessageIds = (vehicleId: string): CitySelectMessageIds => {
	const select = `cityId-${vehicleId}`;
	return {
		select,
		error: `${select}-error`,
		hint: `${select}-hint`,
		switched: `${select}-switched`
	};
};

/** Welche Meldungen das Auswahlfeld „Bußgeldstelle“ gerade zeigt. */
export interface CitySelectMessages {
	hasError: boolean;
	hasMismatchHint: boolean;
	hasSwitchNotice: boolean;
}

/**
 * Setzt `aria-describedby` des Auswahlfelds aus den sichtbaren Meldungen zusammen. Fehler und
 * Hinweise können gleichzeitig stehen; der Screenreader liest alle vor.
 */
export const describeCitySelect = (
	vehicleId: string,
	{ hasError, hasMismatchHint, hasSwitchNotice }: CitySelectMessages
): string | undefined => {
	const ids = citySelectMessageIds(vehicleId);
	return (
		[
			hasError ? ids.error : '',
			hasMismatchHint ? ids.hint : '',
			hasSwitchNotice ? ids.switched : ''
		]
			.filter(Boolean)
			.join(' ') || undefined
	);
};

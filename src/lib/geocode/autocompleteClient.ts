import type { CityId } from '#lib/config/cities.ts';
import type { AddressSuggestion } from './autocomplete';

/** Vorschlagsliste plus `failed`, um „keine Treffer" von „Abruf fehlgeschlagen" zu unterscheiden. */
export interface AddressSuggestionsFetchResult {
	suggestions: AddressSuggestion[];
	failed: boolean;
}

/**
 * Holt Adressvorschläge über den eigenen Autocomplete-Proxy; Adressen in `preferredCityId` stehen vorn.
 * Fehler werden zu einem leeren Ergebnis mit `failed: true` — der Aufrufer ist ein Eingabefeld
 * und darf beim Tippen nicht abbrechen.
 */
export const fetchAddressSuggestions = async (
	query: string,
	preferredCityId?: CityId
): Promise<AddressSuggestionsFetchResult> => {
	try {
		const parameters = new URLSearchParams({ q: query });
		if (preferredCityId) parameters.set('city', preferredCityId);
		const response = await fetch(`/api/geocode/autocomplete?${parameters}`);
		if (!response.ok) {
			console.error(
				'fetchAddressSuggestions fehlgeschlagen:',
				response.status,
				await response.text()
			);
			return { suggestions: [], failed: true };
		}
		const data = await response.json();
		return {
			suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
			failed: false
		};
	} catch (error) {
		console.error('fetchAddressSuggestions fehlgeschlagen:', error);
		return { suggestions: [], failed: true };
	}
};

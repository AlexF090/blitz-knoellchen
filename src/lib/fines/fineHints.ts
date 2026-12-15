import type { IncidentType } from '#lib/config/cities.ts';
import { ENDANGERED_PERSON_OPTIONS, IMPAIRMENT_OPTIONS } from '#lib/config/impactOptions.ts';
import {
	formatFineRange,
	formatFineSurcharge,
	incidentFineRange,
	surchargeRange,
	type FineRange
} from './estimateFine.ts';

/** Bußgeld-Hinweise je Options-id für die drei Checkbox-Gruppen eines Fahrzeugs. */
export interface FineHints {
	incidentTypes: Record<string, string>;
	impairments: Record<string, string>;
	endangeredPersons: Record<string, string>;
}

const hintForAll = (ids: string[], range: FineRange | null): Record<string, string> =>
	range ? Object.fromEntries(ids.map((id) => [id, formatFineSurcharge(range)])) : {};

/**
 * Baut die Hinweise: je Verstoß die Spanne über Halten, Parken und Folgen; je Behinderung bzw.
 * gefährdeter Personengruppe den möglichen Aufschlag. Der Bußgeldkatalog staffelt nur nach
 * „mit Behinderung“ und „mit Gefährdung“, nicht nach Art der Behinderung oder Personengruppe.
 */
export const buildFineHints = (incidentTypes: IncidentType[]): FineHints => ({
	incidentTypes: Object.fromEntries(
		incidentTypes.map((type) => [type.id, formatFineRange(incidentFineRange(type.fines))])
	),
	impairments: hintForAll(
		IMPAIRMENT_OPTIONS.map((option) => option.id),
		surchargeRange(incidentTypes, 'obstruction')
	),
	endangeredPersons: hintForAll(
		ENDANGERED_PERSON_OPTIONS.map((option) => option.id),
		surchargeRange(incidentTypes, 'endangerment')
	)
});

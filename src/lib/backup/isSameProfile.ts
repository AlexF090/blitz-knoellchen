import type { UserProfile } from '#lib/history/db.ts';

/** Vergleicht zwei Profile; eine fehlende Telefonnummer gilt als leer. */
export const isSameProfile = (first: UserProfile, second: UserProfile): boolean =>
	first.firstName === second.firstName &&
	first.lastName === second.lastName &&
	first.addressStreet === second.addressStreet &&
	first.addressPostcode === second.addressPostcode &&
	first.addressCity === second.addressCity &&
	first.email === second.email &&
	(first.phone ?? '') === (second.phone ?? '');

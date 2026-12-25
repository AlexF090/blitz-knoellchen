import { describe, expect, it } from 'vitest';
import { findPreferredCityId } from './findPreferredCityId.ts';

describe('findPreferredCityId', () => {
	it('nimmt die Stadt der Tatort-PLZ vor der eigenen Anschrift', () => {
		expect(
			findPreferredCityId({ profilePostcode: '50667', vehicle: { locationPostcode: '70173' } })
		).toBe('stuttgart');
	});

	it('nimmt die manuell gewählte Bußgeldstelle vor der Tatort-PLZ', () => {
		expect(
			findPreferredCityId({
				profilePostcode: '50667',
				vehicle: { locationPostcode: '70173', cityId: 'oldenburg' }
			})
		).toBe('oldenburg');
	});

	it('fällt ohne Stadt des Tatorts auf die eigene Anschrift zurück', () => {
		expect(
			findPreferredCityId({ profilePostcode: '26121', vehicle: { locationPostcode: '' } })
		).toBe('oldenburg');
	});

	it('nimmt ohne Fahrzeug die eigene Anschrift', () => {
		expect(findPreferredCityId({ profilePostcode: '53111' })).toBe('bonn');
	});

	it('liefert undefined, wenn keine Stadt bekannt ist', () => {
		expect(findPreferredCityId({ profilePostcode: '10115' })).toBeUndefined();
		expect(
			findPreferredCityId({ profilePostcode: '', vehicle: { locationPostcode: '' } })
		).toBeUndefined();
	});
});

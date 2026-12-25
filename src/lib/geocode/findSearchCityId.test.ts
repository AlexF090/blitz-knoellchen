import { describe, expect, it } from 'vitest';
import { findSearchCityId } from './findSearchCityId.ts';

describe('findSearchCityId', () => {
	it('nimmt die Stadt der Tatort-PLZ vor der eigenen Anschrift', () => {
		expect(
			findSearchCityId({ profilePostcode: '50667', vehicle: { locationPostcode: '70173' } })
		).toBe('stuttgart');
	});

	it('nimmt die manuell gewählte Bußgeldstelle vor der Tatort-PLZ', () => {
		expect(
			findSearchCityId({
				profilePostcode: '50667',
				vehicle: { locationPostcode: '70173', cityId: 'oldenburg' }
			})
		).toBe('oldenburg');
	});

	it('fällt ohne Stadt des Tatorts auf die eigene Anschrift zurück', () => {
		expect(findSearchCityId({ profilePostcode: '26121', vehicle: { locationPostcode: '' } })).toBe(
			'oldenburg'
		);
	});

	it('nimmt ohne Fahrzeug die eigene Anschrift', () => {
		expect(findSearchCityId({ profilePostcode: '53111' })).toBe('bonn');
	});

	it('liefert undefined, wenn keine Stadt bekannt ist', () => {
		expect(findSearchCityId({ profilePostcode: '10115' })).toBeUndefined();
		expect(
			findSearchCityId({ profilePostcode: '', vehicle: { locationPostcode: '' } })
		).toBeUndefined();
	});
});

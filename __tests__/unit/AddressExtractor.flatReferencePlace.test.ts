/**
 * @jest-environment node
 *
 * NominatimAddressExtractor — flat GeoAddress format (paraty_geoservices
 * v1.6.x) carrying the `referencePlace` attached by the local geocoder ports.
 */
import { describe, test, expect } from '@jest/globals';
import NominatimAddressExtractor from '../../src/data/AddressExtractor.js';

const flat = {
	street: 'Rua Júlio de Castilhos',
	streetNumber: '922',
	complement: null,
	neighborhood: 'Belenzinho',
	city: 'São Paulo',
	metropolitanRegion: null,
	state: 'São Paulo',
	stateCode: 'SP',
	postalCode: '03059-005',
	country: 'Brasil',
};

describe('NominatimAddressExtractor — flat GeoAddress referencePlace', () => {
	test('keeps the street as logradouro and the POI as referencePlace', () => {
		const ex = new NominatimAddressExtractor({ ...flat, referencePlace: { name: 'Sou Ice Belenzinho' } });
		expect(ex.enderecoPadronizado.logradouro).toBe('Rua Júlio de Castilhos');
		expect(ex.enderecoPadronizado.referencePlace?.name).toBe('Sou Ice Belenzinho');
	});

	test('passes OSM class/type through so the description is categorised', () => {
		const ex = new NominatimAddressExtractor({
			...flat,
			referencePlace: { name: 'Bar do Zé', class: 'amenity', type: 'bar' },
		});
		expect(ex.enderecoPadronizado.referencePlace?.description).toBe('Bar Bar do Zé');
	});

	test('no referencePlace → stays null', () => {
		const ex = new NominatimAddressExtractor({ ...flat });
		expect(ex.enderecoPadronizado.referencePlace).toBeNull();
	});

	test('blank referencePlace name → stays null', () => {
		const ex = new NominatimAddressExtractor({ ...flat, referencePlace: { name: '  ' } });
		expect(ex.enderecoPadronizado.referencePlace).toBeNull();
	});
});

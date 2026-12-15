/**
 * @jest-environment node
 *
 * NominatimAddressExtractor — flat GeoAddress format (paraty_geoservices)
 * carrying a `referencePlace`, as AwsGeocoder (v1.7.0+) and NominatimGeocoderPort return it.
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

	test('passes OSM class/type through to ReferencePlace', () => {
		// Asserts the pass-through, not the description text: the category table
		// lives in paraty_geocore.js and differs between the npm version and the
		// one the Docker CI image clones.
		const ex = new NominatimAddressExtractor({
			...flat,
			referencePlace: { name: 'Bar do Zé', class: 'amenity', type: 'bar' },
		});
		expect(ex.enderecoPadronizado.referencePlace?.className).toBe('amenity');
		expect(ex.enderecoPadronizado.referencePlace?.typeName).toBe('bar');
		expect(ex.enderecoPadronizado.referencePlace?.name).toBe('Bar do Zé');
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

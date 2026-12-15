/**
 * @jest-environment node
 *
 * paraty_geoservices' AwsGeocoder (v1.7.0+) → NominatimAddressExtractor.
 *
 * The AWS label puts a point of interest before the street. Since v1.7.0 the
 * library returns it as `referencePlace` instead of as the street, which is
 * why guia_js no longer patches `_aws` with a local port. This test goes
 * through the library's real AwsGeocoder (mapped to the sibling checkout) and
 * the flat-GeoAddress branch of the extractor.
 */
import { describe, test, expect, jest, afterEach } from '@jest/globals';
import { AwsGeocoder } from '../../src/services/AwsGeocoder.js';
import NominatimAddressExtractor from '../../src/data/AddressExtractor.js';

const realFetch = globalThis.fetch;

function respondWith(address: Record<string, unknown>): void {
	globalThis.fetch = jest.fn(async () => ({
		ok: true,
		status: 200,
		statusText: 'OK',
		json: async () => ({ provider: 'aws-location-service', address }),
	})) as unknown as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe('AwsGeocoder (paraty_geoservices v1.7.0) reference place', () => {
	test('keeps the street as logradouro and the POI as referencePlace', async () => {
		respondWith({
			label: 'Sou Ice Belenzinho, Rua Júlio de Castilhos 922, Belém, São Paulo, 03059-005, BRA',
			addressNumber: '922',
			neighborhood: 'Belenzinho',
			municipality: 'São Paulo',
			region: 'São Paulo',
			country: 'BRA',
			postalCode: '03059-005',
		});

		const geoAddress = await new AwsGeocoder('https://aws.example.test').reverseGeocode(-23.54, -46.6);
		expect(geoAddress.street).toBe('Rua Júlio de Castilhos');
		expect(geoAddress.referencePlace).toEqual({ name: 'Sou Ice Belenzinho' });

		const ex = new NominatimAddressExtractor(geoAddress as unknown as Record<string, unknown>);
		expect(ex.enderecoPadronizado.logradouro).toBe('Rua Júlio de Castilhos');
		expect(ex.enderecoPadronizado.bairro).toBe('Belenzinho');
		expect(ex.enderecoPadronizado.referencePlace?.name).toBe('Sou Ice Belenzinho');
	});

	test('a plain address has no reference place', async () => {
		respondWith({
			label: 'Rua Eloi Cerqueira 206, Belém, São Paulo, 03062-010, BRA',
			addressNumber: '206',
			municipality: 'São Paulo',
			region: 'São Paulo',
			country: 'BRA',
		});

		const geoAddress = await new AwsGeocoder('https://aws.example.test').reverseGeocode(-23.54, -46.6);
		expect(geoAddress.street).toBe('Rua Eloi Cerqueira');
		expect(geoAddress.referencePlace).toBeNull();

		const ex = new NominatimAddressExtractor(geoAddress as unknown as Record<string, unknown>);
		expect(ex.enderecoPadronizado.logradouro).toBe('Rua Eloi Cerqueira');
		expect(ex.enderecoPadronizado.referencePlace?.name ?? null).toBeNull();
	});
});

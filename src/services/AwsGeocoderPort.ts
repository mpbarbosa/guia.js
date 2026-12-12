/**
 * AwsGeocoderPort — AWS Location Service reverse-geocoding adapter that keeps
 * the point-of-interest name out of the street field.
 *
 * **Why this exists**:
 * `paraty_geoservices@v1.6.x`'s built-in AwsGeocoder takes the first segment of
 * `address.label` as the street. For POI results AWS puts the place name first
 * ("Sou Ice Belenzinho, Rua …, Belém, São Paulo, …"), so the POI ended up shown
 * as the logradouro. This adapter parses the label with {@link parseAwsLabel},
 * returns the real street, and attaches the POI as `referencePlace` so the UI
 * can show it in its own card. WebGeocodingManager patches it over the
 * service's internal `_aws` field, like NominatimGeocoderPort for `_nominatim`.
 *
 * @module services/AwsGeocoderPort
 * @since 0.28.26-alpha
 */

import type {
	GeoAddress,
	ReverseGeocoder,
} from 'https://cdn.jsdelivr.net/gh/mpbarbosa/paraty_geoservices@v1.6.6/dist/esm/index.js';
import { parseAwsLabel } from '../data/awsLabelParser.js';
import { AddressExtractor } from '../data/AddressExtractor.js';
import type { AwsAddress, GeoAddressReferencePlace } from '../types/nominatim.js';
import { debug, warn } from '../utils/logger.js';

/** Raw response envelope from the AWS LBS backend `/api/geocode/reverse`. */
interface AwsReverseGeocodeResponse {
	provider?: string;
	address?: AwsAddress;
	[key: string]: unknown;
}

/** GeoAddress plus the POI detected in the AWS label, when there is one. */
export type AwsGeoAddress = GeoAddress & { referencePlace: GeoAddressReferencePlace | null };

const BRAZIL_CODES = new Set(['BRA', 'BR', 'Brasil', 'Brazil']);

function str(value: unknown): string | null {
	return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** Maps a raw AWS response to a GeoAddress with a separate reference place. */
export function mapAwsResponseToGeoAddress(raw: AwsReverseGeocodeResponse): AwsGeoAddress {
	const address: AwsAddress = raw.address ?? {};
	const { logradouro, bairro, referencePlaceName } = parseAwsLabel(
		address.label,
		address.addressNumber,
		address.municipality,
	);
	const country = str(address.country);
	const region = str(address.region);

	return {
		street:             str(address.street) ?? logradouro,
		streetNumber:       str(address.addressNumber),
		complement:         null,
		neighborhood:       str(address.neighborhood) ?? bairro,
		city:               str(address.municipality),
		metropolitanRegion: null,
		state:              region,
		stateCode:          AddressExtractor.resolveStateSigla(region),
		postalCode:         str(address.postalCode),
		country:            !country || BRAZIL_CODES.has(country) ? 'Brasil' : country,
		referencePlace:     referencePlaceName ? { name: referencePlaceName } : null,
	};
}

/**
 * Reverse-geocoding port backed by the AWS LBS backend.
 *
 * @implements {ReverseGeocoder}
 */
class AwsGeocoderPort implements ReverseGeocoder {
	readonly baseUrl: string;
	readonly endpoint: string;

	constructor(baseUrl: string) {
		this.baseUrl = baseUrl.replace(/\/+$/, '');
		this.endpoint = `${this.baseUrl}/api/geocode/reverse`;
	}

	async reverseGeocode(latitude: number, longitude: number): Promise<AwsGeoAddress> {
		if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
			throw new Error('(AwsGeocoderPort) Invalid coordinates');
		}

		let response: Response;
		try {
			response = await fetch(this.endpoint, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ latitude, longitude }),
			});
		} catch (err) {
			warn(`(AwsGeocoderPort) Network error: ${(err as Error).message}`);
			throw new Error(`(AwsGeocoderPort) Network error: ${(err as Error).message}`);
		}

		if (!response.ok) {
			const msg = `(AwsGeocoderPort) HTTP ${response.status}: ${response.statusText}`;
			warn(msg);
			throw new Error(msg);
		}

		const geoAddress = mapAwsResponseToGeoAddress(await response.json() as AwsReverseGeocodeResponse);
		debug('(AwsGeocoderPort) Resolved:', geoAddress);
		return geoAddress;
	}
}

/**
 * Swaps the AwsGeocoder that paraty_geoservices' ReverseGeocoderService built
 * internally (`_aws`) for an AwsGeocoderPort on the same base URL. Does
 * nothing when AWS is disabled (no `_aws`, e.g. dev with an empty base URL).
 *
 * @returns true when the geocoder was replaced
 */
export function replaceBuiltInAwsGeocoder(service: unknown): boolean {
	if (!service || typeof service !== 'object') return false;
	const internal = service as Record<string, unknown>;
	const builtIn = internal['_aws'] as { baseUrl?: unknown } | null | undefined;
	if (!builtIn || builtIn instanceof AwsGeocoderPort) return false;
	if (typeof builtIn.baseUrl !== 'string' || builtIn.baseUrl === '') return false;
	internal['_aws'] = new AwsGeocoderPort(builtIn.baseUrl);
	return true;
}

export default AwsGeocoderPort;
export { AwsGeocoderPort };

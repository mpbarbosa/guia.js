/**
 * Parser for the `label` string returned by the AWS Location Service backend.
 *
 * AWS (HERE data) builds the label from the most specific feature outwards.
 * For a point of interest the POI name comes FIRST, before the street:
 *
 * ```text
 * Rua Eloi Cerqueira 206, Belém, São Paulo, 03062-010, BRA          ← street address
 * Rua Toledo Barbosa 625-659, Belém, São Paulo, 03061-000, BRA      ← interpolated range
 * Rua Doutor Clementino 118, Casa 1,  Belém, São Paulo, …, BRA      ← street + complement
 * Bella Shoes, Rua Fernandes Vieira 201, Belém, São Paulo, …, BRA   ← POI + street
 * Movelstore, Sé, São Paulo, 01016-000, BRA                         ← POI, no street
 * ```
 *
 * Treating the first segment as the street turned POI names into the
 * logradouro ("SOU ICE BELENZINHO" in the Logradouro card). This parser
 * separates the reference place (POI name) from the logradouro.
 *
 * @module data/awsLabelParser
 * @since 0.28.26-alpha
 */

export interface ParsedAwsLabel {
	/** Street name without the house number, or null when the label has none. */
	logradouro: string | null;
	/** District segment of the label (fallback for bairro), or null. */
	bairro: string | null;
	/** POI name that precedes the street, or null when the result is a plain address. */
	referencePlaceName: string | null;
}

const COUNTRY_SEGMENTS = new Set(['bra', 'br', 'brasil', 'brazil']);
const POSTAL_CODE_RE = /^\d{5}(-?\d{3})?$/;

/**
 * Brazilian logradouro type words and their common abbreviations
 * (accent-free, lower-case). A segment starting with one of these is a street.
 */
const STREET_TYPES = [
	'rua', 'r', 'avenida', 'av', 'ave', 'alameda', 'al', 'travessa', 'tv', 'trav',
	'praca', 'pca', 'pc', 'largo', 'lgo', 'estrada', 'estr', 'est', 'rodovia', 'rod',
	'via', 'viela', 'viaduto', 'vd', 'ladeira', 'ld', 'beco', 'passagem', 'caminho',
	'marginal', 'ponte', 'acesso', 'servidao', 'quadra', 'setor', 'calcadao',
	'escadaria', 'elevado', 'tunel', 'contorno', 'retorno', 'boulevard', 'rotatoria',
	'trevo', 'esplanada', 'corredor', 'anel', 'complexo viario', 'parque linear',
];

const STREET_TYPE_RE = new RegExp(
	`^(?:${STREET_TYPES.map((t) => t.replace(/ /g, '\\s+')).join('|')})(?:\\.|\\s)`,
);

/** Highway codes such as "BR-116" or "SP 270". */
const HIGHWAY_CODE_RE = /^[a-z]{2}[-\s]?\d{2,3}\b/;

/** Trailing house number or interpolated range: "… 201", "… 625-659", "… 12A". */
const TRAILING_NUMBER_RE = /^(.*\S)\s+(\d+)[a-z]?(?:-(\d+)[a-z]?)?$/i;

function normalize(value: string): string {
	return value
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.trim()
		.replace(/\s+/g, ' ')
		.toLowerCase();
}

/** True when the segment reads as a street (starts with a logradouro type or a highway code). */
export function isStreetLike(segment: string): boolean {
	const n = normalize(segment);
	return STREET_TYPE_RE.test(`${n} `) || HIGHWAY_CODE_RE.test(n);
}

/**
 * Strips a trailing house number (or interpolated range containing it) from
 * a street segment. Only strips when the number matches `addressNumber`, so
 * street names ending in a number ("Rua 7") stay intact.
 */
function stripHouseNumber(segment: string, addressNumber: string | undefined): string {
	if (!addressNumber) return segment;
	const match = segment.match(TRAILING_NUMBER_RE);
	if (!match) return segment;

	const [, street, low, high] = match;
	const num = parseInt(addressNumber, 10);
	const lo = parseInt(low, 10);
	const matches = high === undefined
		? low === addressNumber.replace(/\D+$/, '') || lo === num
		: Number.isFinite(num) && lo <= num && num <= parseInt(high, 10);

	return matches ? street.trim() : segment;
}

/** True when the segment ends with a house number or range. */
function hasHouseNumber(segment: string): boolean {
	return TRAILING_NUMBER_RE.test(segment.trim());
}

/**
 * Splits an AWS label into logradouro, district (bairro fallback) and the
 * reference-place name.
 *
 * @param label         - `address.label` from the AWS response
 * @param addressNumber - `address.addressNumber`, used to strip the number from the street
 * @param municipality  - `address.municipality`, used to locate the end of the street part
 */
export function parseAwsLabel(
	label: unknown,
	addressNumber?: unknown,
	municipality?: unknown,
): ParsedAwsLabel {
	const empty: ParsedAwsLabel = { logradouro: null, bairro: null, referencePlaceName: null };
	if (typeof label !== 'string' || label.trim() === '') return empty;

	const number = typeof addressNumber === 'string' && addressNumber.trim() ? addressNumber.trim() : undefined;
	const city = typeof municipality === 'string' && municipality.trim() ? normalize(municipality) : null;

	const segments = label.split(',').map((s) => s.trim()).filter(Boolean);

	// Peel the administrative tail: country, postal code, municipality.
	if (segments.length > 1 && COUNTRY_SEGMENTS.has(normalize(segments[segments.length - 1]))) segments.pop();
	if (segments.length > 1 && POSTAL_CODE_RE.test(segments[segments.length - 1])) segments.pop();
	while (city && segments.length > 1 && normalize(segments[segments.length - 1]) === city) segments.pop();

	if (segments.length === 0) return empty;

	const [first, second] = segments;
	let referencePlaceName: string | null = null;
	let streetSegment: string | null = first;
	let rest: string[];

	const firstIsStreet = isStreetLike(first);
	const secondIsStreet = second !== undefined &&
		(isStreetLike(second) || (!hasHouseNumber(first) && hasHouseNumber(second)));

	if (!firstIsStreet && secondIsStreet) {
		// "<POI>, <Street [number]>, <district>"
		referencePlaceName = first;
		streetSegment = second;
		rest = segments.slice(2);
	} else if (segments.length === 2 && !number && !firstIsStreet && !hasHouseNumber(first)) {
		// "<POI>, <district>" — AWS returned a POI with no street.
		referencePlaceName = first;
		streetSegment = null;
		rest = segments.slice(1);
	} else {
		rest = segments.slice(1);
	}

	const logradouro = streetSegment ? stripHouseNumber(streetSegment, number) || null : null;

	// The district is the last remaining segment; skip complements such as "Casa 1".
	const district = rest.length > 0 ? rest[rest.length - 1] : null;
	const bairro = district && !POSTAL_CODE_RE.test(district) && normalize(district) !== city
		? district
		: null;

	return { logradouro, bairro, referencePlaceName };
}

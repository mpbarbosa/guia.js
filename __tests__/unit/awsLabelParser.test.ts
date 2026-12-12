/**
 * @jest-environment node
 *
 * Labels below are real responses from the AWS LBS backend
 * (/api/geocode/reverse) around Belenzinho, São Paulo.
 */
import { describe, test, expect } from '@jest/globals';
import { parseAwsLabel, isStreetLike } from '../../src/data/awsLabelParser.js';

const SP = 'São Paulo';

describe('parseAwsLabel', () => {
	test('POI + street + number → POI is the reference place, not the logradouro', () => {
		expect(parseAwsLabel('Bella Shoes, Rua Fernandes Vieira 201, Belém, São Paulo, 03059-023, BRA', '201', SP))
			.toEqual({ logradouro: 'Rua Fernandes Vieira', bairro: 'Belém', referencePlaceName: 'Bella Shoes' });
	});

	test('POI named after its neighbourhood ("Sou Ice Belenzinho") is the reference place', () => {
		expect(parseAwsLabel('Sou Ice Belenzinho, Rua Júlio de Castilhos 922, Belém, São Paulo, 03059-005, BRA', '922', SP))
			.toEqual({ logradouro: 'Rua Júlio de Castilhos', bairro: 'Belém', referencePlaceName: 'Sou Ice Belenzinho' });
	});

	test('POI + street without number', () => {
		expect(parseAwsLabel('Manjericão Pizzaria, Rua Passos, Belém, São Paulo, 03058-010, BRA', undefined, SP))
			.toEqual({ logradouro: 'Rua Passos', bairro: 'Belém', referencePlaceName: 'Manjericão Pizzaria' });
	});

	test('POI with no street → reference place only, logradouro null', () => {
		expect(parseAwsLabel('Movelstore, Sé, São Paulo, 01016-000, BRA', undefined, SP))
			.toEqual({ logradouro: null, bairro: 'Sé', referencePlaceName: 'Movelstore' });
	});

	test('plain street address → no reference place', () => {
		expect(parseAwsLabel('Rua Eloi Cerqueira 206, Belém, São Paulo, 03062-010, BRA', '206', SP))
			.toEqual({ logradouro: 'Rua Eloi Cerqueira', bairro: 'Belém', referencePlaceName: null });
	});

	test('interpolated range containing the number is stripped', () => {
		expect(parseAwsLabel('Rua Toledo Barbosa 625-659, Belém, São Paulo, 03061-000, BRA', '625', SP).logradouro)
			.toBe('Rua Toledo Barbosa');
		expect(parseAwsLabel('Largo São José do Belém 87-211, Belém, São Paulo, 03057-040, BRA', '177', SP).logradouro)
			.toBe('Largo São José do Belém');
	});

	test('abbreviated street type ("R.") is recognised as a street', () => {
		const r = parseAwsLabel('R. Dr. Clementino 251-317, Belém, São Paulo, 03059-030, BRA', '271', SP);
		expect(r).toEqual({ logradouro: 'R. Dr. Clementino', bairro: 'Belém', referencePlaceName: null });
	});

	test('complement segment is neither POI nor bairro', () => {
		expect(parseAwsLabel('Rua Doutor Clementino 118, Casa 1,  Belém, São Paulo, 03059-030, BRA', '118', SP))
			.toEqual({ logradouro: 'Rua Doutor Clementino', bairro: 'Belém', referencePlaceName: null });
	});

	test('street name ending in a number other than addressNumber keeps it', () => {
		expect(parseAwsLabel('Rua 7, Centro, Goiânia, 74000-000, BRA', '50', 'Goiânia').logradouro).toBe('Rua 7');
	});

	test('POI whose name ends in a number before a typed street', () => {
		expect(parseAwsLabel('Loja 25, Avenida Paulista 1000, Bela Vista, São Paulo, 01310-100, BRA', '1000', SP))
			.toEqual({ logradouro: 'Avenida Paulista', bairro: 'Bela Vista', referencePlaceName: 'Loja 25' });
	});

	test('municipality segments are not taken as bairro', () => {
		expect(parseAwsLabel('Praça da Sé, São Paulo, São Paulo, 01001-000, BRA', undefined, SP))
			.toEqual({ logradouro: 'Praça da Sé', bairro: null, referencePlaceName: null });
	});

	test('single untyped segment stays the logradouro (conservative)', () => {
		expect(parseAwsLabel('Aeroporto Internacional de Guarulhos', undefined, 'Guarulhos'))
			.toEqual({ logradouro: 'Aeroporto Internacional de Guarulhos', bairro: null, referencePlaceName: null });
	});

	test('empty / non-string label', () => {
		const empty = { logradouro: null, bairro: null, referencePlaceName: null };
		expect(parseAwsLabel(undefined)).toEqual(empty);
		expect(parseAwsLabel('')).toEqual(empty);
		expect(parseAwsLabel(42)).toEqual(empty);
	});
});

describe('isStreetLike', () => {
	test.each(['Rua Passos', 'Avenida Paulista', 'Av. Brasil', 'Praça da Sé', 'Pça. XV', 'Rodovia Anhanguera', 'BR-116', 'Travessa A', 'Alameda Santos'])(
		'%s is a street', (s) => expect(isStreetLike(s)).toBe(true));
	test.each(['Sou Ice Belenzinho', 'Bella Shoes', 'Movelstore', 'Ruaz Bar', 'Avenue Café', 'Belém'])(
		'%s is not a street', (s) => expect(isStreetLike(s)).toBe(false));
});

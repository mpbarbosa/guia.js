/**
 * Unit tests for AwsGeocoderPort — the local AWS LBS adapter that separates
 * the POI name (reference place) from the street in `address.label`.
 */
import AwsGeocoderPort, { mapAwsResponseToGeoAddress, replaceBuiltInAwsGeocoder } from '../../src/services/AwsGeocoderPort.js';

function mockFetch(body: unknown, ok = true, status = 200): jest.Mock {
  const fn = jest.fn().mockResolvedValue({
    ok,
    status,
    statusText: ok ? 'OK' : 'Bad Gateway',
    json: jest.fn().mockResolvedValue(body),
  } as unknown as Response);
  global.fetch = fn;
  return fn;
}

const poiResponse = {
  provider: 'aws-location-service',
  address: {
    label: 'Sou Ice Belenzinho, Rua Júlio de Castilhos 922, Belém, São Paulo, 03059-005, BRA',
    addressNumber: '922',
    neighborhood: 'Belenzinho',
    municipality: 'São Paulo',
    region: 'São Paulo',
    country: 'BRA',
    postalCode: '03059-005',
    interpolated: false,
  },
};

describe('mapAwsResponseToGeoAddress', () => {
  it('maps the street (not the POI) to street and the POI to referencePlace', () => {
    expect(mapAwsResponseToGeoAddress(poiResponse)).toEqual({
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
      referencePlace: { name: 'Sou Ice Belenzinho' },
    });
  });

  it('plain street address → referencePlace null', () => {
    const r = mapAwsResponseToGeoAddress({
      address: { label: 'Rua Passos 91, Belém, São Paulo, 03058-010, BRA', addressNumber: '91', municipality: 'São Paulo' },
    });
    expect(r.street).toBe('Rua Passos');
    expect(r.neighborhood).toBe('Belém');
    expect(r.referencePlace).toBeNull();
  });

  it('prefers an explicit address.street over the label', () => {
    const r = mapAwsResponseToGeoAddress({
      address: { ...poiResponse.address, street: 'Rua Explícita' },
    });
    expect(r.street).toBe('Rua Explícita');
    expect(r.referencePlace).toEqual({ name: 'Sou Ice Belenzinho' });
  });

  it('missing address → empty GeoAddress', () => {
    const r = mapAwsResponseToGeoAddress({});
    expect(r.street).toBeNull();
    expect(r.city).toBeNull();
    expect(r.country).toBe('Brasil');
    expect(r.referencePlace).toBeNull();
  });
});

describe('AwsGeocoderPort', () => {
  afterEach(() => jest.restoreAllMocks());

  it('POSTs coordinates to <baseUrl>/api/geocode/reverse', async () => {
    const fetchMock = mockFetch(poiResponse);
    const port = new AwsGeocoderPort('https://example.test/');
    const r = await port.reverseGeocode(-23.54, -46.59);

    expect(fetchMock).toHaveBeenCalledWith('https://example.test/api/geocode/reverse', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ latitude: -23.54, longitude: -46.59 }),
    }));
    expect(r.street).toBe('Rua Júlio de Castilhos');
    expect(r.referencePlace).toEqual({ name: 'Sou Ice Belenzinho' });
  });

  it('throws on HTTP errors so the service can fall back', async () => {
    mockFetch({}, false, 502);
    await expect(new AwsGeocoderPort('https://example.test').reverseGeocode(0, 0)).rejects.toThrow('HTTP 502');
  });

  it('throws on network errors', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline'));
    await expect(new AwsGeocoderPort('https://example.test').reverseGeocode(0, 0)).rejects.toThrow('offline');
  });

  it('rejects invalid coordinates', async () => {
    await expect(new AwsGeocoderPort('https://example.test').reverseGeocode(NaN, 0)).rejects.toThrow('Invalid coordinates');
  });
});

describe('replaceBuiltInAwsGeocoder', () => {
  it('replaces the service\'s built-in AwsGeocoder, keeping its base URL', () => {
    const service: Record<string, unknown> = { _aws: { baseUrl: 'https://aws.example.test' } };
    expect(replaceBuiltInAwsGeocoder(service)).toBe(true);
    expect(service._aws).toBeInstanceOf(AwsGeocoderPort);
    expect((service._aws as AwsGeocoderPort).endpoint).toBe('https://aws.example.test/api/geocode/reverse');
  });

  it('leaves the service alone when AWS is disabled', () => {
    const service: Record<string, unknown> = { _aws: null };
    expect(replaceBuiltInAwsGeocoder(service)).toBe(false);
    expect(service._aws).toBeNull();
  });

  it('does not wrap an existing AwsGeocoderPort or a geocoder without baseUrl', () => {
    const port = new AwsGeocoderPort('https://aws.example.test');
    const service: Record<string, unknown> = { _aws: port };
    expect(replaceBuiltInAwsGeocoder(service)).toBe(false);
    expect(service._aws).toBe(port);
    expect(replaceBuiltInAwsGeocoder({ _aws: {} })).toBe(false);
    expect(replaceBuiltInAwsGeocoder(null)).toBe(false);
  });
});

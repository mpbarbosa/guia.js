import { jest } from '@jest/globals';

let fetchStats: typeof import('../../src/services/IBGECityStatsService').fetchStats;
let resetCityStatsCacheForTests: typeof import('../../src/services/IBGECityStatsService').__resetCityStatsCacheForTests;
let log: jest.Mock;
let warn: jest.Mock;

beforeAll(async () => {
  await jest.unstable_mockModule('../../src/utils/logger.js', () => ({
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  }));
  await jest.unstable_mockModule('../../src/config/environment.js', () => ({
    env: {
      isProduction: jest.fn(() => false),
      isDevelopment: jest.fn(() => true),
    },
    getEnvVar: jest.fn((_key: string) => undefined),
  }));
  const svcMod = await import('../../src/services/IBGECityStatsService');
  fetchStats = svcMod.fetchStats;
  resetCityStatsCacheForTests = svcMod.__resetCityStatsCacheForTests;
  const loggerMod = await import('../../src/utils/logger.js') as any;
  log = loggerMod.log;
  warn = loggerMod.warn;
});

let mockFetch: jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
  resetCityStatsCacheForTests();
  global.fetch = jest.fn();
  mockFetch = global.fetch as jest.Mock;
});

describe('IBGECityStatsService.fetchStats', () => {
  const municipio = 'São Paulo';
  const siglaUf = 'SP';
  const ibgeCode = 3550308;

  function mockFindMunicipioByNameResponse(results: any[], ok = true) {
    mockFetch
      .mockResolvedValueOnce({
        ok,
        json: async () => results,
      });
  }

  function mockFetchPopulationResponse(data: any, ok = true) {
    mockFetch
      .mockResolvedValueOnce({
        ok,
        json: async () => data,
      });
  }

  function mockFetchAreaResponse(data: any, ok = true) {
    mockFetch
      .mockResolvedValueOnce({
        ok,
        json: async () => data,
      });
  }

  it('returns full CityStats on happy path', async () => {
    // 1. findMunicipioByName
    mockFindMunicipioByNameResponse([
      {
        id: ibgeCode,
        nome: 'São Paulo',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    // 2. fetchPopulation
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2022': '12345678', '2021': '12000000' },
              },
            ],
          },
        ],
      },
    ]);
    // 3. fetchArea
    mockFetchAreaResponse([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]);

    const stats = await fetchStats(municipio, siglaUf);

    expect(stats).toEqual({
      ibgeCode: String(ibgeCode),
      name: 'São Paulo',
      uf: 'SP',
      areaKm2: 1521.11,
      population: 12345678,
      populationYear: '2022',
      populationSource: 'sidra-fresh',
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Fetching stats'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Stats for São Paulo/SP'));
  });

  it('returns null if municipality not found', async () => {
    mockFindMunicipioByNameResponse([]);
    const stats = await fetchStats('Unknown City', 'ZZ');
    expect(stats).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Municipality not found'));
  });

  it('returns null if no exact normalized municipio/UF match exists', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 1,
        nome: 'Cidade X',
        microrregiao: { mesorregiao: { UF: { sigla: 'MG' } } },
      },
      {
        id: 2,
        nome: 'Cidade X',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);

    const stats = await fetchStats('Cidade X', 'RJ');
    expect(stats).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Municipality not found'));
  });

  it('returns null when IBGE omits UF metadata required for strict matching', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 3,
        nome: 'Cidade Y',
      },
    ]);

    const stats = await fetchStats('Cidade Y', 'SP');
    expect(stats).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Municipality not found'));
  });

  it('matches the intended municipio in a full-list response instead of using the first entry', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 1100015,
        nome: "Alta Floresta D'Oeste",
        microrregiao: { mesorregiao: { UF: { sigla: 'RO' } } },
      },
      {
        id: 1100023,
        nome: 'Ariquemes',
        microrregiao: { mesorregiao: { UF: { sigla: 'RO' } } },
      },
      {
        id: ibgeCode,
        nome: 'São Paulo',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2025': '12345678' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('São Paulo', 'SP');

    expect(stats?.ibgeCode).toBe(String(ibgeCode));
    expect(stats?.name).toBe('São Paulo');
    expect(stats?.population).toBe(12345678);
  });

  it('matches municipio names accent-insensitively within the requested UF', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: ibgeCode,
        nome: 'São Paulo',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2025': '12345678' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Sao   Paulo', 'SP');

    expect(stats?.ibgeCode).toBe(String(ibgeCode));
    expect(stats?.name).toBe('São Paulo');
  });

  it('sets areaKm2 to null if fetchArea returns null', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 4,
        nome: 'Cidade Z',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2021': '2000' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([]);

    const stats = await fetchStats('Cidade Z', 'SP');
    expect(stats?.areaKm2).toBeNull();
  });

  it('sets population and year to null if fetchPopulation returns null', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 5,
        nome: 'Cidade W',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([{}]);
    mockFetchAreaResponse([{ area: { dimensao: "30", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Cidade W', 'SP');
    expect(stats?.population).toBeNull();
    expect(stats?.populationYear).toBeNull();
    expect(stats?.populationSource).toBe('unavailable');
  });

  it('handles fetchPopulation with empty series', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 6,
        nome: 'Cidade V',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "40", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Cidade V', 'SP');
    expect(stats?.population).toBeNull();
    expect(stats?.populationYear).toBeNull();
    expect(stats?.populationSource).toBe('unavailable');
  });

  it('handles fetchPopulation with non-numeric value', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 7,
        nome: 'Cidade U',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2022': 'not-a-number' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "50", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Cidade U', 'SP');
    expect(stats?.population).toBeNull();
    expect(stats?.populationYear).toBeNull();
    expect(stats?.populationSource).toBe('unavailable');
  });

  it('handles fetchArea API error gracefully', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 8,
        nome: 'Cidade T',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2021': '1234' },
              },
            ],
          },
        ],
      },
    ]);
    // fetchArea returns not ok
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    });

    const stats = await fetchStats('Cidade T', 'SP');
    expect(stats?.areaKm2).toBeNull();
  });

  it('handles fetchPopulation API error gracefully', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 9,
        nome: 'Cidade S',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    // fetchPopulation returns not ok
    mockFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({}),
    });
    mockFetchAreaResponse([{ area: { dimensao: "60", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Cidade S', 'SP');
    expect(stats?.population).toBeNull();
    expect(stats?.populationYear).toBeNull();
    expect(stats?.populationSource).toBe('unavailable');
  });

  it('handles fetchArea network error gracefully', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 10,
        nome: 'Cidade R',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2021': '4321' },
              },
            ],
          },
        ],
      },
    ]);
    // fetchArea throws
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const stats = await fetchStats('Cidade R', 'SP');
    expect(stats?.areaKm2).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Could not fetch area'));
  });

  it('handles fetchPopulation network error gracefully', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: 11,
        nome: 'Cidade Q',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    // fetchPopulation throws
    mockFetch.mockRejectedValueOnce(new Error('Network error'));
    mockFetchAreaResponse([{ area: { dimensao: "70", unidade: { id: "km2" } } }]);

    const stats = await fetchStats('Cidade Q', 'SP');
    expect(stats?.population).toBeNull();
    expect(stats?.populationYear).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Could not fetch population'));
    expect(stats?.populationSource).toBe('unavailable');
  });

  it('returns null if all fetches fail', async () => {
    mockFetch.mockRejectedValue(new Error('Network error'));
    const stats = await fetchStats('Cidade P', 'SP');
    expect(stats).toBeNull();
  });

  it('refetches sequential lookups so population always comes from a fresh SIDRA request', async () => {
    mockFindMunicipioByNameResponse([
      {
        id: ibgeCode,
        nome: 'São Paulo',
        microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
      },
    ]);
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2022': '12345678' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]);
    // The UF's municipality list is cached, so the second lookup goes
    // straight to SIDRA and the area metadata.
    mockFetchPopulationResponse([
      {
        resultados: [
          {
            series: [
              {
                serie: { '2022': '12345678' },
              },
            ],
          },
        ],
      },
    ]);
    mockFetchAreaResponse([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]);

    const first = await fetchStats(municipio, siglaUf);
    const second = await fetchStats(municipio, siglaUf);

    expect(first).toEqual(second);
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });

  it('dedupes concurrent requests for the same municipality lookup', async () => {
    const deferred = Promise.resolve({
      ok: true,
      json: async () => [
        {
          id: ibgeCode,
          nome: 'São Paulo',
          microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } },
        },
      ],
    });

    mockFetch
      .mockImplementationOnce(() => deferred)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            resultados: [
              {
                series: [
                  {
                    serie: { '2022': '12345678' },
                  },
                ],
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ([{ area: { dimensao: "1521.11", unidade: { id: "km2" } } }]),
      });

    const [first, second] = await Promise.all([
      fetchStats(municipio, siglaUf),
      fetchStats(municipio, siglaUf),
    ]);

    expect(first).toEqual(second);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
  it('resolves the municipality through the UF-scoped Localidades endpoint', async () => {
    mockFindMunicipioByNameResponse([
      { id: ibgeCode, nome: 'São Paulo', microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } } },
    ]);
    mockFetchPopulationResponse([{ resultados: [{ series: [{ serie: { '2025': '11904961' } }] }] }]);
    mockFetchAreaResponse([{ area: { dimensao: '1521.202', unidade: { id: 'km2' } } }]);

    const stats = await fetchStats('São Paulo', 'sp');

    expect(mockFetch.mock.calls[0][0]).toBe(
      'https://servicodados.ibge.gov.br/api/v1/localidades/estados/SP/municipios',
    );
    expect(mockFetch.mock.calls[2][0]).toBe(
      `https://servicodados.ibge.gov.br/api/v3/malhas/municipios/${ibgeCode}/metadados`,
    );
    expect(stats?.areaKm2).toBeCloseTo(1521.202);
  });

  it('downloads each UF list once and reuses it for another city of the same UF', async () => {
    const spList = [
      { id: ibgeCode, nome: 'São Paulo', microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } } },
      { id: 3509502, nome: 'Campinas', microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } } },
    ];
    mockFindMunicipioByNameResponse(spList);
    mockFetchPopulationResponse([{ resultados: [{ series: [{ serie: { '2025': '1' } }] }] }]);
    mockFetchAreaResponse([{ area: { dimensao: '1521.2', unidade: { id: 'km2' } } }]);
    mockFetchPopulationResponse([{ resultados: [{ series: [{ serie: { '2025': '2' } }] }] }]);
    mockFetchAreaResponse([{ area: { dimensao: '794.571', unidade: { id: 'km2' } } }]);

    await fetchStats('São Paulo', 'SP');
    const campinas = await fetchStats('Campinas', 'SP');

    expect(campinas?.ibgeCode).toBe('3509502');
    expect(campinas?.areaKm2).toBeCloseTo(794.571);
    const localidadesCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/localidades/'));
    expect(localidadesCalls).toHaveLength(1);
  });

  it('does not cache a failed UF list download', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    expect(await fetchStats('Cidade Sem Cache', 'SP')).toBeNull();

    mockFindMunicipioByNameResponse([
      { id: ibgeCode, nome: 'Cidade Sem Cache', microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } } },
    ]);
    mockFetchPopulationResponse([{ resultados: [{ series: [{ serie: { '2025': '5' } }] }] }]);
    mockFetchAreaResponse([{ area: { dimensao: '1521.2', unidade: { id: 'km2' } } }]);

    const stats = await fetchStats('Cidade Sem Cache', 'SP');
    expect(stats?.ibgeCode).toBe(String(ibgeCode));
  });

  it('returns null without any request when the UF is not two letters', async () => {
    expect(await fetchStats('São Paulo', 'São Paulo')).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('ignores an area that is not in km² or is not positive', async () => {
    for (const area of [
      { dimensao: '10', unidade: { id: 'ha' } },
      { dimensao: '0', unidade: { id: 'km2' } },
      { dimensao: 'abc' },
    ]) {
      resetCityStatsCacheForTests();
      mockFetch.mockReset();
      mockFindMunicipioByNameResponse([
        { id: ibgeCode, nome: 'São Paulo', microrregiao: { mesorregiao: { UF: { sigla: 'SP' } } } },
      ]);
      mockFetchPopulationResponse([{ resultados: [{ series: [{ serie: { '2025': '5' } }] }] }]);
      mockFetchAreaResponse([{ area }]);
      const stats = await fetchStats('São Paulo', 'SP');
      expect(stats?.areaKm2).toBeNull();
    }
  });
});

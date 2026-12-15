/**
 * IBGECityStatsService — fetch city statistics from IBGE Localidades + SIDRA APIs.
 *
 * Given a municipality name and state abbreviation (already extracted from Nominatim),
 * this service queries:
 *   - IBGE Localidades API  → IBGE code, official name
 *   - IBGE Malhas metadata  → area (km²)
 *   - IBGE SIDRA aggregate 6579 → most recent population estimate
 *
 * @module services/IBGECityStatsService
 * @since 0.17.2-alpha
 * @author Marcelo Pereira Barbosa
 */

import { log, warn } from "../utils/logger.js";
import { env } from "../config/environment.js";
import {
  getCityStatsFromOfflineCache,
  saveCityStatsToOfflineCache,
} from "./OfflineCacheService.js";

const BASE = (env.ibgeApiUrl as string) || "https://servicodados.ibge.gov.br";

export type PopulationSource = "sidra-fresh" | "offline-cache" | "unavailable";

export interface CityStats {
  /** IBGE municipality code (7-digit). */
  ibgeCode: string;
  /** Official municipality name. */
  name: string;
  /** State abbreviation (UF). */
  uf: string;
  /** Area in km², or null if unavailable. */
  areaKm2: number | null;
  /** Most recent population estimate, or null if unavailable. */
  population: number | null;
  /** Year of the population estimate. */
  populationYear: string | null;
  /** Whether population data came from a fresh SIDRA fetch or had to be withheld. */
  populationSource: PopulationSource;
}

interface IbgeLocalidade {
  id: number;
  nome: string;
  microrregiao?: { mesorregiao?: { UF?: { sigla?: string } } };
  "regiao-imediata"?: { "regiao-intermediaria"?: { UF?: { sigla?: string } } };
}

interface SidraResult {
  resultados?: Array<{
    series?: Array<{
      serie?: Record<string, string>;
    }>;
  }>;
}

const inflightCityStatsRequests = new Map<string, Promise<CityStats | null>>();

function normalizeMunicipioLookupValue(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function buildCityStatsCacheKey(municipio: string, siglaUf: string): string {
  return `${municipio.trim().toLowerCase()}::${siglaUf.trim().toUpperCase()}`;
}

function buildOfflineFallbackStats(offlineStats: {
  ibgeCode: string;
  name: string;
  uf: string;
  areaKm2: number | null;
}): CityStats {
  return {
    ibgeCode: offlineStats.ibgeCode,
    name: offlineStats.name,
    uf: offlineStats.uf,
    areaKm2: offlineStats.areaKm2,
    population: null,
    populationYear: null,
    populationSource: "offline-cache",
  };
}

/**
 * In-memory cache of each state's municipality list, keyed by UF.
 * A state's list only changes when IBGE creates a municipality, so one
 * download per UF per page load is enough. Failures are never cached.
 */
const municipiosByUf = new Map<string, IbgeLocalidade[]>();

function siglaOf(localidade: IbgeLocalidade): string {
  return (
    localidade.microrregiao?.mesorregiao?.UF?.sigla ??
    localidade["regiao-imediata"]?.["regiao-intermediaria"]?.UF?.sigla ??
    ""
  );
}

async function listMunicipiosOfUf(ufUpper: string): Promise<IbgeLocalidade[]> {
  const cached = municipiosByUf.get(ufUpper);
  if (cached) return cached;

  const url = `${BASE}/api/v1/localidades/estados/${ufUpper}/municipios`;
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`IBGE Localidades API error: ${response.status}`);

  const results = (await response.json()) as IbgeLocalidade[];
  municipiosByUf.set(ufUpper, results);
  return results;
}

/**
 * Look up an IBGE municipality by name within its state.
 *
 * Uses `/localidades/estados/{UF}/municipios`: the `?nome=` filter of
 * `/localidades/municipios` is ignored by the live API, which then returns
 * all ~5 570 municipalities of Brazil. Matching is exact on the normalized
 * name (accent- and case-insensitive) and on the UF. Same approach as the
 * Android port (ondeestou `IbgeMunicipalityResolver`).
 */
async function findMunicipioByName(
  municipio: string,
  uf: string,
): Promise<IbgeLocalidade | null> {
  const ufUpper = uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(ufUpper)) return null;

  const results = await listMunicipiosOfUf(ufUpper);
  if (!results.length) return null;

  const municipioNormalized = normalizeMunicipioLookupValue(municipio);
  const exact = results.find(
    (r) =>
      normalizeMunicipioLookupValue(r.nome) === municipioNormalized &&
      siglaOf(r).toUpperCase() === ufUpper,
  );

  return exact ?? null;
}

interface MalhaMetadados {
  area?: {
    dimensao?: string | number;
    unidade?: { id?: string };
  };
}

/**
 * Fetch area (km²) for a municipality from the IBGE Malhas metadata.
 *
 * `/malhas/municipios/{code}?formato=application/json` returns TopoJSON with
 * no area property, so the area was always null. `/metadados` returns
 * `[{ area: { dimensao: "794.571", unidade: { id: "km2" } } }]`.
 */
async function fetchArea(ibgeCode: string): Promise<number | null> {
  try {
    const url = `${BASE}/api/v3/malhas/municipios/${ibgeCode}/metadados`;
    const response = await fetch(url);
    if (!response.ok) return null;

    const data = (await response.json()) as MalhaMetadados[];
    const area = Array.isArray(data) ? data[0]?.area : undefined;
    if (!area || area.dimensao === undefined || area.dimensao === null) return null;

    const unit = area.unidade?.id;
    if (unit !== undefined && unit.toLowerCase() !== "km2") return null;

    const value = typeof area.dimensao === "number" ? area.dimensao : Number(area.dimensao);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    warn(`(IBGECityStatsService) Could not fetch area for code ${ibgeCode}`);
    return null;
  }
}

/**
 * Fetch the most recent population estimate from IBGE SIDRA (aggregate 6579).
 * Returns { population, year } or null on failure.
 */
async function fetchPopulation(
  ibgeCode: string,
): Promise<{ population: number; year: string } | null> {
  try {
    // Aggregate 6579 = population estimates; variable 9324 = estimated resident population
    const url = `${BASE}/api/v3/agregados/6579/periodos/-1/variaveis/9324?localidades=N6[${ibgeCode}]`;
    const response = await fetch(url);
    if (!response.ok) return null;

    const data = (await response.json()) as SidraResult[];
    const serie = data[0]?.resultados?.[0]?.series?.[0]?.serie;
    if (!serie) return null;

    const years = Object.keys(serie).sort().reverse();
    if (!years.length) return null;

    const year = years[0];
    const value = parseInt(serie[year], 10);
    return isNaN(value) ? null : { population: value, year };
  } catch {
    warn(
      `(IBGECityStatsService) Could not fetch population for code ${ibgeCode}`,
    );
    return null;
  }
}

/**
 * Fetch city statistics for a Brazilian municipality.
 *
 * @param municipio - Municipality name (as returned by Nominatim).
 * @param siglaUf   - State abbreviation (e.g. 'SP', 'RJ').
 * @returns Populated CityStats object, or null if the municipality could not be found.
 */
export async function fetchStats(
  municipio: string,
  siglaUf: string,
): Promise<CityStats | null> {
  const cacheKey = buildCityStatsCacheKey(municipio, siglaUf);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const offlineStats = await getCityStatsFromOfflineCache(municipio, siglaUf);
    if (offlineStats) {
      log(
        `(IBGECityStatsService) Reusing offline area stats for ${municipio} / ${siglaUf} without stale SIDRA population`,
      );
      return buildOfflineFallbackStats(offlineStats);
    }
  }

  const inflightRequest = inflightCityStatsRequests.get(cacheKey);
  if (inflightRequest) {
    log(
      `(IBGECityStatsService) Awaiting in-flight stats request for ${municipio} / ${siglaUf}`,
    );
    return inflightRequest;
  }

  log(`(IBGECityStatsService) Fetching stats for ${municipio} / ${siglaUf}`);

  const requestPromise = (async (): Promise<CityStats | null> => {
    try {
      const localidade = await findMunicipioByName(municipio, siglaUf);
      if (!localidade) {
        warn(`(IBGECityStatsService) Municipality not found: "${municipio}"`);
        return null;
      }

      const ibgeCode = String(localidade.id);

      const [popData, area] = await Promise.all([
        fetchPopulation(ibgeCode),
        fetchArea(ibgeCode),
      ]);

      const stats: CityStats = {
        ibgeCode,
        name: localidade.nome,
        uf: siglaUf.toUpperCase(),
        areaKm2: area,
        population: popData?.population ?? null,
        populationYear: popData?.year ?? null,
        populationSource: popData ? "sidra-fresh" : "unavailable",
      };

      await saveCityStatsToOfflineCache(municipio, siglaUf, {
        ibgeCode: stats.ibgeCode,
        name: stats.name,
        uf: stats.uf,
        areaKm2: stats.areaKm2,
        population: stats.population,
        populationYear: stats.populationYear,
      });
      log(
        `(IBGECityStatsService) Stats for ${stats.name}/${stats.uf}: pop=${stats.population}, area=${stats.areaKm2}km², source=${stats.populationSource}`,
      );
      return stats;
    } catch (err) {
      warn(
        `(IBGECityStatsService) Failed to fetch stats for "${municipio}": ${(err as Error).message}`,
      );
      const offlineStats = await getCityStatsFromOfflineCache(
        municipio,
        siglaUf,
      );
      if (offlineStats) {
        log(
          `(IBGECityStatsService) Falling back to offline area stats for ${municipio} / ${siglaUf} without stale SIDRA population`,
        );
        return buildOfflineFallbackStats(offlineStats);
      }
      return null;
    } finally {
      inflightCityStatsRequests.delete(cacheKey);
    }
  })();

  inflightCityStatsRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export function __resetCityStatsCacheForTests(): void {
  inflightCityStatsRequests.clear();
  municipiosByUf.clear();
}

export default { fetchStats };

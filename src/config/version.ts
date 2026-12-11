/**
 * Application Version Configuration
 * Single source of truth for version information
 * 
 * @module config/version
 * @since 0.9.0-alpha
 */

/**
 * Current application version (semantic versioning)
 * @constant {string}
 */
export const VERSION = '0.28.20';

/**
 * Build/release date
 * @constant {string}
 */
export const BUILD_DATE = '2026-11-29';

/**
 * Full version string for display
 * @constant {string}
 */
export const VERSION_STRING = `Guia Turístico v${VERSION}`;

/**
 * Short git commit SHA the bundle was built from, injected by Vite `define`
 * (`-dirty` suffix when built from uncommitted changes). 'dev' when the global
 * is absent, e.g. under Jest, which does not run through Vite.
 * @constant {string}
 */
export const GIT_COMMIT: string =
  typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : 'dev';

/**
 * ISO-8601 UTC timestamp of the build, injected by Vite `define`.
 * Empty string when the global is absent (Jest).
 * @constant {string}
 */
export const BUILD_TIME: string =
  typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '';

/**
 * URL of the commit on GitHub, or null when the SHA is not a real commit.
 * @constant {string|null}
 */
export const COMMIT_URL: string | null = /^[0-9a-f]{7,40}/.test(GIT_COMMIT)
  ? `https://github.com/mpbarbosa/guia.js/commit/${GIT_COMMIT.replace(/-dirty$/, '')}`
  : null;

/**
 * Format the build timestamp for display ("30/11/2026 14:32"), in the
 * viewer's time zone. Falls back to BUILD_DATE when no build time is known.
 * @param {string} [iso=BUILD_TIME] - ISO-8601 timestamp
 * @returns {string} Formatted date and time
 */
export function formatBuildTime(iso: string = BUILD_TIME): string {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return BUILD_DATE;
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Version, commit and build datetime for footer display
 * e.g. "Guia Turístico v0.28.19 | 0900d0a | 30/11/2026 14:32"
 * @constant {string}
 */
export const VERSION_WITH_DATE = `${VERSION_STRING} | ${GIT_COMMIT} | ${formatBuildTime()}`;

/**
 * Get version metadata object
 * @returns {Object} Version metadata
 */
export function getVersionInfo(): {
  version: string;
  buildDate: string;
  gitCommit: string;
  buildTime: string;
  versionString: string;
  versionWithDate: string;
} {
  return {
    version: VERSION,
    buildDate: BUILD_DATE,
    gitCommit: GIT_COMMIT,
    buildTime: BUILD_TIME,
    versionString: VERSION_STRING,
    versionWithDate: VERSION_WITH_DATE
  };
}

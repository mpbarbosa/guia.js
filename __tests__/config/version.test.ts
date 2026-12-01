/**
 * @file version.test.js
 * @description Tests for the version configuration module.
 */

import {
  VERSION,
  BUILD_DATE,
  VERSION_STRING,
  VERSION_WITH_DATE,
  GIT_COMMIT,
  BUILD_TIME,
  COMMIT_URL,
  formatBuildTime,
  getVersionInfo,
} from '../../src/config/version.js';

describe('version config', () => {
  test('VERSION is a semantic version string', () => {
    expect(typeof VERSION).toBe('string');
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });

  test('BUILD_DATE is a date string', () => {
    expect(typeof BUILD_DATE).toBe('string');
    expect(BUILD_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('VERSION_STRING includes version', () => {
    expect(VERSION_STRING).toContain(VERSION);
    expect(VERSION_STRING).toContain('Guia');
  });

  test('VERSION_WITH_DATE includes VERSION_STRING and BUILD_DATE', () => {
    expect(VERSION_WITH_DATE).toContain(VERSION_STRING);
    expect(VERSION_WITH_DATE).toContain(BUILD_DATE);
  });

  test('VERSION_WITH_DATE includes the git commit', () => {
    expect(VERSION_WITH_DATE).toBe(`${VERSION_STRING} | ${GIT_COMMIT} | ${formatBuildTime()}`);
  });

  test('falls back to dev / no build time outside a Vite build (Jest)', () => {
    expect(GIT_COMMIT).toBe('dev');
    expect(BUILD_TIME).toBe('');
    expect(COMMIT_URL).toBeNull();
  });

  test('formatBuildTime renders an ISO timestamp as pt-BR date and time', () => {
    expect(formatBuildTime('2026-11-30T14:32:00.000Z')).toMatch(/^\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/);
  });

  test('formatBuildTime falls back to BUILD_DATE for empty or invalid input', () => {
    expect(formatBuildTime('')).toBe(BUILD_DATE);
    expect(formatBuildTime('not-a-date')).toBe(BUILD_DATE);
  });

  test('getVersionInfo returns all version fields', () => {
    const info = getVersionInfo();
    expect(info.version).toBe(VERSION);
    expect(info.buildDate).toBe(BUILD_DATE);
    expect(info.gitCommit).toBe(GIT_COMMIT);
    expect(info.buildTime).toBe(BUILD_TIME);
    expect(info.versionString).toBe(VERSION_STRING);
    expect(info.versionWithDate).toBe(VERSION_WITH_DATE);
  });
});

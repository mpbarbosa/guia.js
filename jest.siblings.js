/**
 * Locate the sibling-repository checkouts that the Jest configs map to local
 * TypeScript source (paraty_geocore.js, paraty_geoservices, bessa_patterns.ts)
 * and that vite.config.js bundles into production builds (paraty_geoservices,
 * catas_altas_speech) instead of leaving jsDelivr CDN imports.
 *
 * They are normally cloned next to this repository (../<name>). A git worktree
 * of this repository can live anywhere, though — Claude Code puts them under
 * .claude/worktrees/<name>/ — and there ../<name> does not exist. So, for each
 * sibling, the first directory below that holds <name>/src wins:
 *
 *   1. $GUIA_SIBLINGS_DIR, when set (explicit override)
 *   2. the parent of this checkout (normal clone, CI)
 *   3. the parent of the main checkout this worktree belongs to, found with
 *      `git rev-parse --git-common-dir`
 *
 * If none has it, siblingDir() returns the conventional ../<name> path so
 * error messages keep pointing at the usual place.
 */
import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { basename, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const repoRoot = dirname(fileURLToPath(import.meta.url));

let mainParentCache;
function mainCheckoutParent() {
  if (mainParentCache !== undefined) return mainParentCache;
  mainParentCache = null;
  try {
    const commonDir = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    // <main checkout>/.git -> parent of <main checkout>
    if (basename(commonDir) === '.git') mainParentCache = dirname(dirname(commonDir));
  } catch {
    // Not a git checkout (e.g. an extracted tarball): only the env var and ../ apply.
  }
  return mainParentCache;
}

function candidateDirs() {
  const dirs = [];
  if (process.env.GUIA_SIBLINGS_DIR) dirs.push(resolve(process.env.GUIA_SIBLINGS_DIR));
  dirs.push(dirname(repoRoot));
  const mainParent = mainCheckoutParent();
  if (mainParent) dirs.push(mainParent);
  return dirs;
}

/** Absolute path of the sibling checkout <name> (see the search order above). */
export function siblingDir(name) {
  for (const dir of candidateDirs()) {
    if (existsSync(resolve(dir, name, 'src'))) return resolve(dir, name);
  }
  return resolve(dirname(repoRoot), name);
}

/** The names among `names` whose checkout could not be found anywhere. */
export function missingSiblings(names) {
  return names.filter((name) => !existsSync(resolve(siblingDir(name), 'src')));
}

/**
 * moduleNameMapper entries for the sibling packages, shared by jest.config.js
 * and jest.config.unit.js so the two cannot drift apart.
 */
export function siblingModuleNameMapper() {
  const geocore = siblingDir('paraty_geocore.js');
  const geoservices = siblingDir('paraty_geoservices');
  const bessa = siblingDir('bessa_patterns.ts');
  const cdn = 'https://cdn\\.jsdelivr\\.net/gh/mpbarbosa/paraty_geoservices@v1\\.6\\.6';
  return {
    '^bessa_patterns\\.ts$': `${bessa}/src/index`,
    '^paraty_geocore\\.js$': `${geocore}/src/index`,
    [`^${cdn}/dist/index\\.js$`]: `${geoservices}/src/index`,
    [`^${cdn}/dist/esm/index\\.js$`]: `${geoservices}/src/index`,
    [`^${cdn}/dist/esm/application/services/ChangeDetectionCoordinator\\.js$`]:
      `${geoservices}/src/application/services/ChangeDetectionCoordinator`,
  };
}

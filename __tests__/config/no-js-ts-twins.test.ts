/**
 * Guard: no src/ module may exist as both a .js and a .ts file.
 *
 * Jest maps every relative `.js` import to the extensionless path and tries
 * `.ts` first, so tests always exercise the `.ts` file. Vite only does that
 * because the resolve-js-to-ts plugin in vite.config.js runs with
 * enforce: 'pre'. A `.js` twin next to a `.ts` file is therefore at best dead
 * code and at worst (if that ordering ever regresses) what the production
 * bundle ships while the tests stay green. Five such twins in src/utils/
 * shipped stale code for exactly that reason. Delete the `.js` file instead
 * of keeping both.
 */

import { readdirSync } from 'fs';
import { join, relative } from 'path';

const SRC_DIR = join(process.cwd(), 'src');

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : listFiles(full);
    return [full];
  });
}

describe('src/ has no .js/.ts twins', () => {
  test('no .js file has a .ts sibling of the same name', () => {
    const files = new Set(listFiles(SRC_DIR));
    const twins = [...files]
      .filter((f) => f.endsWith('.js') && files.has(f.replace(/\.js$/, '.ts')))
      .map((f) => relative(process.cwd(), f));

    expect(twins).toEqual([]);
  });
});

/**
 * @jest-environment node
 *
 * Link-preview contract for guia.mpbarbosa.com. WhatsApp, Facebook and
 * LinkedIn build the card from these tags alone; without them a shared link
 * shows only the bare domain, which is what it did until these were added.
 */

import { describe, expect, test } from '@jest/globals';
import { readFileSync, statSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(path.join(root, 'src/index.html'), 'utf8');
const cardPath = path.join(root, 'public/og-card.jpg');

function meta(attr, key) {
  const re = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`);
  return html.match(re)?.[1];
}

describe('Open Graph link preview', () => {
  test.each(['og:type', 'og:url', 'og:title', 'og:description', 'og:image', 'og:image:alt'])(
    '%s is present and not empty',
    (key) => {
      expect(meta('property', key)).toBeTruthy();
    }
  );

  test('a plain meta description is present', () => {
    expect(meta('name', 'description')).toBeTruthy();
  });

  test('og:url and og:image are absolute (crawlers do not resolve relative URLs)', () => {
    expect(meta('property', 'og:url')).toBe('https://guia.mpbarbosa.com/');
    expect(meta('property', 'og:image')).toMatch(/^https:\/\/guia\.mpbarbosa\.com\/og-card\.jpg$/);
  });

  test('the image ships in public/ (so Vite copies it to the site root)', () => {
    expect(statSync(cardPath).isFile()).toBe(true);
  });

  test('the image stays under 300 KB, past which WhatsApp drops the thumbnail', () => {
    expect(statSync(cardPath).size).toBeLessThan(300 * 1024);
  });

  test('declared dimensions match the JPEG itself', () => {
    const buf = readFileSync(cardPath);
    // Walk JPEG segments to the first SOFn marker, which carries height/width.
    let i = 2;
    let dims = null;
    while (i < buf.length) {
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        dims = { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        break;
      }
      i += 2 + len;
    }
    expect(dims).toEqual({
      width: Number(meta('property', 'og:image:width')),
      height: Number(meta('property', 'og:image:height')),
    });
  });
});

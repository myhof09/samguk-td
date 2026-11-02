import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error (a plain .mjs script)
import { scanBundle } from '../scripts/check-bundles.mjs';

// The onestore / global deploy stops when a bundle carries the 롤캐 login (scripts/check-bundles.mjs).
describe('bundle check: no 롤캐 / Firebase in the onestore and global builds', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const dist = (files: Record<string, string>) => {
    dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    mkdirSync(join(dir, 'assets'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    return dir;
  };

  it('a clean bundle passes', () => {
    expect(scanBundle(dist({ 'index.html': '<script src="/assets/index.js"></script>', 'assets/index.js': 'console.log("삼국지")' }))).toEqual([]);
  });

  it('Firebase, the login call, its text and its chunk are caught', () => {
    const hits = scanBundle(
      dist({
        'assets/a.js': 'import{initializeApp}from"firebase/app"',
        'assets/b.js': 'fetch("/account/lolcast")',
        'assets/c.js': 't("롤캐 계정으로 시작")',
        'assets/lolcast-fb-x.js': 'export{}',
      }),
    ) as [string, string, string][];
    const files = new Set(hits.map(([f]) => f.replace(/\\/g, '/').split('/').pop()));
    expect([...files].sort()).toEqual(['a.js', 'b.js', 'c.js', 'lolcast-fb-x.js']);
  });
});

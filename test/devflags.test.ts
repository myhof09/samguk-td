// Dev-only test tools never reach a production build: src/game/devtest.ts (?mythic / ?ancients) is imported only by
// src/main.ts, dynamically, inside a branch guarded by import.meta.env.DEV (Vite replaces it with false in a build and
// the branch, the import and its chunk are dropped).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

describe('dev flags', () => {
  it('devtest.ts is imported only from main.ts', () => {
    const users = files('src').filter((f) => !f.endsWith('devtest.ts') && /['"]\.\/(game\/)?devtest['"]/.test(readFileSync(f, 'utf8')));
    expect(users.map((f) => f.replace(/\\/g, '/'))).toEqual(['src/main.ts']);
  });

  it('main.ts loads it only dynamically, behind import.meta.env.DEV', () => {
    const src = readFileSync('src/main.ts', 'utf8');
    expect(src).not.toMatch(/^\s*import[^(]*devtest/m); // no static import
    const at = src.indexOf("import('./game/devtest')");
    expect(at).toBeGreaterThan(0);
    // the nearest `if (` before the import is the DEV guard
    const guard = src.slice(src.lastIndexOf('if (', at), at);
    expect(guard).toMatch(/^if \(import\.meta\.env\.DEV &&/);
  });

  it('the test params are read nowhere else', () => {
    const bad = files('src').filter((f) => !/devtest\.ts$|main\.ts$/.test(f) && /get\('(mythic|ancients|ancient)'\)/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});

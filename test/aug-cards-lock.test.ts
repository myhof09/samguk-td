// 증강 개인 cards are locked (2026-12-11): regenerating (scripts/aug-cards.ts) never changes an existing card - id,
// rarity, blocks and place stay; new cards (new blocks) are only appended.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import cards from '../src/data/augments.json';

it('regenerating keeps every existing card as it is', () => {
  const out = path.join(mkdtempSync(path.join(tmpdir(), 'augcards-')), 'augments.json');
  execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), 'scripts/aug-cards.ts', '--out', out], { stdio: 'pipe' });
  const again = JSON.parse(readFileSync(out, 'utf8')) as typeof cards;
  expect(again.slice(0, cards.length)).toEqual(cards); // (same ids, blocks, tags, order)
}, 60_000);

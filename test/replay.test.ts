// 1인 기록 검증 (2026-11-02): game tokens, input logs and the offline re-simulation (scripts/replay-run.ts).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { issueToken, packLog, readToken, unpackLog, verifyToken, type LogEntry } from '../src/net/replay';
import { emptyProfile, hofKeyOf, recordGames, RECORDS, type Hof, type KV, type PlayerGame } from '../src/net/records';
import { createSim, isClear, smartBotCommand, step, type Command } from '../src/sim';

const kvOf = () => {
  const m = new Map<string, unknown>();
  const kv: KV = { get: async <T,>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
  return { m, kv };
};
const game = (pub: string, dmg: number, extra: Partial<PlayerGame> = {}): PlayerGame => ({
  p: { pub, nick: pub.toUpperCase(), seat: 1, joinRound: 0, playMs: 1 },
  row: { at: 1000, round: 30, won: false, dmg, team: 0, top: '' },
  cat: {}, top3: [], field: [], kills: 10, draws: 0, firstAncient: 0, bosses: [], mates: [], awk: [], ...extra,
});

/** A 1인 game played by the smart bot from `seed` for `ticks` ticks: its log and its claimed result. */
function botGame(seed: number, ticks: number) {
  const s = createSim(seed, 'solo');
  const log: LogEntry[] = [];
  while (s.tick < ticks && s.phase !== 'won' && s.phase !== 'lost') {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      const c = smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    for (const c of cmds) {
      const { seat: _seat, ...rest } = c as Command & { seat?: number };
      log.push([s.tick, rest as LogEntry[1]]);
    }
    step(s, cmds);
    s.castleHp = Math.max(s.castleHp, 1);
  }
  return { log, ticks: s.tick, claim: { round: s.round, won: isClear(s), conquered: s.phase === 'won', dmg: s.dmg.total[0], kills: s.kills[0] } };
}

describe('game token', () => {
  it('is signed by the server: the seed is readable, a changed token or another secret fails', async () => {
    const tok = await issueToken('secret', 1234);
    const p = readToken(tok)!;
    expect(p.t).toBe(1234);
    expect(await verifyToken('secret', tok)).toEqual(p);
    expect(await verifyToken('other', tok)).toBeNull();
    const [body, sig] = tok.split('.');
    const forged = btoa(JSON.stringify({ ...p, s: p.s ^ 1 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    expect(await verifyToken('secret', `${forged}.${sig}`)).toBeNull();
    expect(await verifyToken('secret', `${body}.${sig.slice(1)}x`)).toBeNull();
  });
});

describe('input log', () => {
  it('packs and unpacks the same commands and ticks', async () => {
    const log: LogEntry[] = [[0, { t: '_hold', on: 1 }], [30, { t: '_hold', on: 0 }], [31, { t: 'draw' }], [31, { t: 'place', unit: 5, cell: 3 }], [900, { t: 'advance' }]];
    expect(await unpackLog(await packLog(log))).toEqual(log);
  });
});

describe('ranking candidates and hidden players', () => {
  it('a player ranked within RECORDS.candidateRank is a candidate; a hidden one has no row and is not', async () => {
    const { m, kv } = kvOf();
    const cand = new Set<string>();
    await recordGames(kv, [game('aa', 500)], 1, 1, false, { cand, tabs: ['round'] });
    expect(cand.has('aa')).toBe(true);
    const pr = m.get('p1:aa') as ReturnType<typeof emptyProfile>;
    pr.one!.hide = { why: 'test', at: 1 };
    const c2 = new Set<string>();
    await recordGames(kv, [game('aa', 900)], 1, 1, false, { cand: c2, tabs: ['round'] });
    expect(c2.has('aa')).toBe(false);
    expect((m.get(hofKeyOf(1, 1)) as Hof).round.some((r) => r.pub === 'aa')).toBe(false);
  });

  it('keeps RECORDS.hofKeep rows (the shown 10 never have a gap) and the token time on the profile', async () => {
    const { m, kv } = kvOf();
    for (let i = 0; i < 25; i++) await recordGames(kv, [game(`p${i}`, i, { tok: 100 + i })], 1, 1);
    expect((m.get(hofKeyOf(1, 1)) as Hof).round.length).toBe(RECORDS.hofKeep);
    expect((m.get('p1:p7') as ReturnType<typeof emptyProfile>).one!.tokT).toBe(107);
  });
});

describe('offline re-simulation (scripts/replay-run.ts)', () => {
  it('accepts the honest claim of a bot game and rejects an inflated one', async () => {
    const g = botGame(4242, 6000);
    expect(g.claim.round).toBeGreaterThan(3);
    const log = await packLog(g.log);
    const base = { seed: 4242, easy: false, ticks: g.ticks, log, t0: 0, at: 10_000_000 };
    const input = [
      { id: 'honest', ...base, claim: g.claim },
      { id: 'dmg', ...base, claim: { ...g.claim, dmg: g.claim.dmg * 1.5 } },
      { id: 'round', ...base, claim: { ...g.claim, round: g.claim.round + 5 } },
      { id: 'fast', ...base, at: 1000, claim: g.claim },
      { id: 'seed', ...base, seed: 4243, claim: g.claim },
      { id: 'under10', ...base, claim: { ...g.claim, dmg: g.claim.dmg * 1.09, kills: Math.floor(g.claim.kills * 1.09) } }, // small differences pass
      { id: 'over10', ...base, claim: { ...g.claim, kills: Math.ceil(g.claim.kills * 1.1) } },
    ];
    const root = path.resolve(import.meta.dirname, '..');
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), path.join(root, 'scripts/replay-run.ts')], { input: JSON.stringify(input), encoding: 'utf8' });
    expect(r.status).toBe(0);
    const out = Object.fromEntries((JSON.parse(r.stdout) as { id: string; ok: boolean }[]).map((x) => [x.id, x.ok]));
    expect(out).toEqual({ honest: true, dmg: false, round: false, fast: false, seed: false, under10: true, over10: false });
  }, 60_000);
});

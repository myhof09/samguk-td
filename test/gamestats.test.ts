// End-of-game summary data: collected per round (not per hit), and it adds up to the sim's own counters.
import { describe, expect, it } from 'vitest';
import { createSim, smartBotCommand, step, TPS, type SimEvent } from '../src/sim';
import { GameStats } from '../src/game/gamestats';
import { buildSummary, summaryHtml } from '../src/game/summary';

function play(mode: 'solo' | 2, rounds: number, seed = 9) {
  const s = createSim(seed, mode === 2 ? undefined : mode);
  const stats = new GameStats(s);
  s.castleHp = 1e6;
  let events = 0;
  while (s.round < rounds && s.phase !== 'lost') {
    const cmds = s.tick % 5 === 0 ? s.teams.flatMap((_, t) => smartBotCommand(s, t, t + 1) ?? []) : [];
    const ev: SimEvent[] = step(s, cmds);
    stats.step(s, ev);
    events += ev.length;
  }
  return { s, stats, events };
}

describe('GameStats', () => {
  it('one row per finished round; their damage and kills add up to the sim totals (the running round included)', () => {
    for (const mode of ['solo', 2] as const) {
      const { s, stats } = play(mode, 14);
      const rows = stats.all(s);
      expect(rows.map((r) => r.r)).toEqual(Array.from({ length: rows.length }, (_, i) => i + 1)); // rounds 1.. in a row
      expect(rows.length).toBeGreaterThanOrEqual(s.round - 1);
      s.teams.forEach((_, t) => {
        expect(rows.reduce((a, r) => a + r.dmg[t], 0)).toBe(s.dmg.total[t]);
        expect(rows.reduce((a, r) => a + r.kills[t], 0)).toBe(s.kills[t]);
        // every kill is credited to the general / soldier that made it
        expect(Object.values(stats.killsBy[t]).reduce((a, n) => a + n, 0)).toBe(s.kills[t]);
      });
      expect(rows.every((r) => r.ticks > 0)).toBe(true);
      expect(stats.rounds.length).toBe(s.round - 1); // (the running one is not stored yet)
    }
  });

  it('keeps little: a few numbers per round, not per hit', () => {
    const { s, stats, events } = play('solo', 30);
    const stored = JSON.stringify({ r: stats.rounds, k: stats.killsBy, h: stats.hit }).length;
    expect(events).toBeGreaterThan(15_000); // lots of hits happened ...
    expect(stored).toBeLessThan(20_000); // ... and what is kept is a few KB
    expect(stats.rounds.length).toBe(s.round - 1);
  });

  it('the biggest hit belongs to a general of the team; a boss kill sets the first boss round', () => {
    const { s, stats } = play('solo', 22);
    const h = stats.hit[0]!;
    expect(h.dealt).toBeGreaterThan(0);
    expect(Object.keys(s.dmg.byDef[0])).toContain(h.by);
    expect(stats.boss[0] === 0 || stats.boss[0] % 10 === 0).toBe(true);
  });

  it('the summary model: header, MVP among my generals, ranking shares, chart with boss rounds, 3-5 highlights; fits one local history', () => {
    const { s, stats } = play('solo', 22);
    const mem = new Map<string, string>(); // (a browser's localStorage for the history of games on this device)
    (globalThis as unknown as { localStorage: Pick<Storage, 'getItem' | 'setItem'> }).localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
    const m = buildSummary(s, stats, { mode: '1인 플레이', me: 0, round: s.round, result: { text: '패배', good: false } });
    expect(m.head.clock).toMatch(/^게임 시간 \d+분 \d\d초$/); // (game time, labelled: not the real time played)
    expect(m.head.vs).toContain('첫 기록');
    if (m.mvp) expect(m.mvp.key.startsWith('g:')).toBe(true);
    const mine = m.rows.filter((r) => r.team === 0);
    expect(mine.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1, 5); // generals + 병사 전체 = the whole team damage
    expect(m.chart.series[0]).toHaveLength(m.chart.rounds.length);
    expect(m.chart.boss.every((r) => r % 10 === 0)).toBe(true);
    expect(m.lines.length).toBeGreaterThanOrEqual(3);
    expect(m.lines.length).toBeLessThanOrEqual(5);
    // the second game of the mode compares with the first
    const m2 = buildSummary(s, stats, { mode: '1인 플레이', me: 0, round: s.round, result: { text: '패배', good: false } });
    expect(m2.head.vs).toContain('내 평균(1판) 대비');
    expect(summaryHtml(m2)).toContain('이번 판 하이라이트');
    expect(TPS).toBeGreaterThan(0);
  });
});

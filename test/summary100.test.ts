// The end-of-game summary after a full game: 110 rounds, 염라대왕 defeated (완전 정복) -> the summary has 110 rounds of
// damage and its graph draws them; any number of rounds draws (1 round: a point; nothing: a short message); the finished
// rounds come back after a reload (this tab's copy).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { GameStats } from '../src/game/gamestats';
import { buildSummary, summaryHtml } from '../src/game/summary';
import { createSim, step, type SimState } from '../src/sim';
import { killEnemyForTest } from '../src/sim/sim';

const GEN = 'g:관우';

/** A whole game with a perfect defence: every enemy dies the tick it shows up, its HP credited to 관우. */
function fullGame(mode?: 'solo' | 4) {
  const s = createSim(7, mode);
  delete s.ir; // (the game to 110: 완전 정복 ends it, as before 무한도전)
  const stats = new GameStats(s);
  while (s.phase !== 'won' && s.phase !== 'lost' && s.tick < 600_000) {
    const ev = step(s, []);
    for (const e of [...s.enemies]) {
      if (e.hp <= 0) continue;
      s.dmg.total[0] += e.hp;
      s.dmg.byDef[0][GEN] = (s.dmg.byDef[0][GEN] ?? 0) + e.hp;
      e.hp = 0;
      ev.push(...killEnemyForTest(s, 0, e));
    }
    s.enemies = s.enemies.filter((e) => e.hp > 0);
    stats.step(s, ev);
    s.castleHp = BALANCE.castle.hp;
  }
  return { s, stats };
}

const info = (s: SimState) => ({ mode: '1인', me: 0, round: s.round, result: { text: '완전 정복', good: true } });

describe('end-of-game summary', () => {
  for (const mode of ['solo', undefined, 4] as const) {
    it(`a full ${mode ?? 2}-player game to 완전 정복: 110 rounds in the summary, the graph draws them`, () => {
      const { s, stats } = fullGame(mode);
      expect(s.phase).toBe('won');
      expect(s.round).toBe(BALANCE.rounds.total);
      const sum = buildSummary(s, stats, info(s), false);
      expect(sum.chart.rounds).toEqual(Array.from({ length: 110 }, (_, i) => i + 1));
      for (const ser of sum.chart.series) expect(ser).toHaveLength(110);
      expect(sum.chart.series[0].slice(90).every((v) => v > 0)).toBe(true); // rounds 91-110 have their damage
      expect(sum.chart.boss).toContain(100);
      expect(sum.chart.boss).toContain(110);
      const html = summaryHtml(sum);
      const pts = /<polyline[^>]*points="([^"]+)"/.exec(html)?.[1].trim().split(' ') ?? [];
      expect(pts).toHaveLength(110);
      expect(html).toContain('110R');
      expect(html).not.toContain('라운드별 피해 기록이 없어요');
    }, 120_000);
  }

  it('one round: a point; no rounds or no damage: a short message instead of an empty chart', () => {
    const s = createSim(1, 'solo');
    delete s.ir; // (as above)
    const stats = new GameStats(s);
    const one = buildSummary(s, stats, info(s), false);
    expect(summaryHtml({ ...one, chart: { teams: [0], series: [[]], rounds: [], boss: [] } })).toContain('라운드별 피해 기록이 없어요');
    expect(summaryHtml({ ...one, chart: { teams: [0], series: [[0, 0]], rounds: [1, 2], boss: [] } })).toContain('라운드별 피해 기록이 없어요');
    const html = summaryHtml({ ...one, chart: { teams: [0], series: [[1234]], rounds: [1], boss: [] } });
    expect(html).toContain('<circle');
    expect(html).toContain('1R');
  });

  it('the finished rounds come back after a reload (a state load in a fresh tab of the same game)', () => {
    const store = new Map<string, string>();
    (globalThis as unknown as { sessionStorage: Storage }).sessionStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    } as Storage;
    try {
      const { s, stats } = fullGame('solo');
      stats.seed = 7;
      stats.save(7);
      const fresh = new GameStats(createSim(7, 'solo'));
      const mid = { ...s, round: 60 } as SimState;
      fresh.resync(mid, 7);
      expect(fresh.rounds.map((r) => r.r)).toEqual(Array.from({ length: 59 }, (_, i) => i + 1));
      const other = new GameStats(createSim(8, 'solo'));
      other.resync(mid, 8);
      expect(other.rounds).toHaveLength(0); // (another game's copy is not taken)
    } finally {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    }
  }, 120_000);
});

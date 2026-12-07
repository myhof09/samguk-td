// 게임 상세: built from the end summary, written with the profile in one storage call, ~2 KB at most for a full
// game, the newest DETAIL.keep kept per player (plus the games a ranking points at), read back into the summary view.
import { describe, expect, it } from 'vitest';
import { detailGens, detailOf, detKey, DETAIL, gameRecords, profileKey, recordGames, type EndPlayer, type GameDetail, type GameSummary, type KV, type Profile } from '../src/net/records';
import { createSim, GENERALS_BY_TIER, soldierKey, step } from '../src/sim';
import { detailSummary } from '../src/game/gamedetail';

const sim = createSim(1, 'solo');
const P: EndPlayer = { pub: 'a1', nick: '테스트', seat: 1, joinRound: 0, playMs: 2_400_000 };

/** A full 100-round summary with 30 generals (the most a detail keeps) and big late-game numbers. */
function fullSum(): GameSummary {
  const gens = [...GENERALS_BY_TIER[5], ...GENERALS_BY_TIER[4], ...GENERALS_BY_TIER[3]].slice(0, 34).map((g) => g.key);
  const byDef: Record<string, number> = { [soldierKey('sword', 0)]: 12_345_678 };
  const field: Record<string, number> = {};
  gens.forEach((k, i) => ((byDef[k] = 98_765_432_109 / (i + 1)), (field[k] = 40_000 - i * 900)));
  return {
    round: 100,
    won: true,
    conquered: true,
    kills: [50_000],
    dmg: { total: [318_000_000_000], round: [9_876_543_210], byDef: [byDef], field: [field], hist: [Array.from({ length: 99 }, (_, i) => 3_210_987_654 * (i + 1))], len: Array.from({ length: 99 }, () => 1234) },
    stats: { ...sim.stats, draws: [900], killsAt: [[0]], drawsAt: [[0]], firstAncient: [30] } as never,
    line: [{ [gens[0]]: 3, [gens[1]]: 2, [gens[33]]: 1 }],
    rt: 2000,
    up: [[30, 25, 20]],
    awk: [['관우', '여포']],
  };
}

function store() {
  const map = new Map<string, unknown>();
  let calls = 0;
  const kv: KV = {
    get: async <T,>(k: string) => structuredClone(map.get(k)) as T | undefined,
    put: async <T,>(k: string, v: T) => void (calls++, map.set(k, structuredClone(v))),
    putMany: async (e) => void (calls++, Object.entries(e).forEach(([k, v]) => map.set(k, structuredClone(v)))),
    del: async (ks) => ks.forEach((k) => map.delete(k)),
  };
  return { map, kv, calls: () => calls };
}

describe('게임 상세', () => {
  it('a full game fits in ~2 KB and reads back: generals (×copies, damage, field seconds), rounds, upgrades', () => {
    const det = detailOf(fullSum(), 0, P);
    const size = new TextEncoder().encode(JSON.stringify(det)).length;
    expect(size).toBeLessThanOrEqual(2048);
    const gens = detailGens(det);
    expect(gens.length).toBe(DETAIL.gens + 1); // 30 by damage + the lineup's general past them
    expect(gens[0]).toMatchObject({ n: 3, dmg: 98_765_432_109, sec: 2000 });
    expect(det.rd.split(',')).toHaveLength(100);
    expect(det.up).toEqual([30, 25, 20]);
    const m = detailSummary({ ...det, at: 1 });
    expect(m.rows[0].fdps).toBeCloseTo(98_765_432_109 / 2000, 0);
    expect(m.rows[0].copies).toBe(3);
    expect(m.chart.rounds).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(m.chart.series[0][0]).toBeCloseTo(3_210_988_000 / 62, 0); // (thousands; 1234 ticks = 62 s)
    expect(m.line?.map((g) => g.n)).toEqual([3, 2, 1]);
    expect(m.head.result.text).toBe('완전 정복');
  });

  it('증강 개인: keeps the archer general, the cards picked (in order) and the 장수 강화 levels; no team 강화 line', () => {
    const aug = { gen: '황충', cards: ['a1', 'b2', 'c3'], rr: 0, hurt: 0, quests: 0, hit: 0, syn3: [], combos: [], up: [12, 5, 3, 0] };
    const det = detailOf({ ...fullSum(), aug }, 0, P);
    expect(det.ag).toEqual({ gen: '황충', c: ['a1', 'b2', 'c3'], up: [12, 5, 3, 0] });
    expect(detailSummary({ ...det, at: 1 }).lines.some((l) => l.includes('강화 단계'))).toBe(false);
    const many = detailOf({ ...fullSum(), aug: { ...aug, cards: Array.from({ length: 400 }, (_, i) => `c${i}`) } }, 0, P);
    expect(many.ag?.c).toHaveLength(DETAIL.augCards);
    expect(detailOf(fullSum(), 0, P).ag).toBeUndefined(); // (not a 증강 개인 game)
  });

  it('is written with the profile in one storage call; older clients (no history) write none', async () => {
    const { map, kv, calls } = store();
    const [g] = gameRecords(fullSum(), [P], 1234);
    await recordGames(kv, [g], 3, 1);
    const det = map.get(detKey(3, 'a1', 1234)) as GameDetail;
    expect(det).toMatchObject({ mode: 1, at: 1234, nick: '테스트', res: 'conq' });
    expect((map.get(profileKey('a1', 3)) as Profile).dets).toEqual([1234]);
    expect(calls()).toBe(4); // the profile + detail together (one call), the name, the ranking, the 100R ranking
    const old = { ...fullSum(), dmg: { ...fullSum().dmg, hist: undefined } };
    expect(gameRecords(old, [P], 1).find((x) => x.det)).toBeUndefined();
  });

  it(`keeps the newest ${DETAIL.keep} per player, and a game a ranking points at`, async () => {
    const { map, kv } = store();
    const sum = { ...fullSum(), conquered: false, won: false, round: 30 };
    await recordGames(kv, gameRecords({ ...sum, round: 99 }, [P], 1), 0, 1); // the best round: pinned
    for (let at = 2; at <= DETAIL.keep + 5; at++) await recordGames(kv, gameRecords(sum, [P], at), 0, 1);
    const pr = map.get(profileKey('a1')) as Profile;
    expect(pr.one?.bestRoundAt).toBe(1);
    expect(pr.dets).toHaveLength(DETAIL.keep + 1);
    expect(map.has(detKey(0, 'a1', 1))).toBe(true);
    expect(map.has(detKey(0, 'a1', 2))).toBe(false);
    expect(map.has(detKey(0, 'a1', 6))).toBe(true);
    expect([...map.keys()].filter((k) => k.startsWith('gd0:'))).toHaveLength(DETAIL.keep + 1);
  });

  it('the sim keeps each round damage and length, and each general field ticks', () => {
    const s = createSim(3, 'solo');
    while (s.round < 3) step(s, []);
    expect(s.dmg.hist?.[0]).toHaveLength(2);
    expect(s.dmg.len).toHaveLength(2);
    expect(s.dmg.len!.every((n) => n > 0)).toBe(true);
  });
});

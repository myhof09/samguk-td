// 광개토대왕릉비 (신화 v2, s.m2; config/mythic.ts MYTH.stele): the gauge fires a stele, normal enemies are held behind it
// while it stands (a boss walks through), the enemies' spawn timing is untouched (only their walk is held), the game
// is deterministic, and a sim without m2 (an older build's rules) keeps 영토 확장.
import { describe, expect, it } from 'vitest';
import { MYTH } from '../config/mythic';
import { BALANCE } from '../config/balance';
import { canStandOn, createSim, geoOf, getDef, hashState, step, TPS, type SimEvent, type SimState } from '../src/sim';

function game(myth: boolean, seed = 3): SimState {
  const s = createSim(seed, 'solo');
  s.teams[0].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
  const geo = geoOf(s);
  const def = getDef('g:광개토대왕');
  const cell = [...Array(geo.cellCount).keys()].find((c) => canStandOn(def, c, geo))!;
  s.units.push({ id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: 0, myth: myth ? 1 : undefined });
  return s;
}
const run = (s: SimState, ticks: number, on?: (ev: SimEvent[]) => void) => {
  for (let i = 0; i < ticks && s.phase !== 'won'; i++) {
    const ev = step(s, []);
    on?.(ev);
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
};

describe('광개토대왕릉비', () => {
  it('fires (warning, landing, crumbling) and holds normal enemies behind it', () => {
    const s = game(true);
    s.round = 30; // (round 31's wave: enough enemies get to the stele to pile up)
    s.nextWave = [];
    const n: number[] = [];
    let held = 0, passed = 0;
    run(s, 160 * TPS, (ev) => {
      for (const e of ev) if (e.e === 'mythSkill' && e.id === 'gwanggaeto') n.push(e.n ?? 0);
      const t = s.my?.stele?.find((x) => x.landed && x.dist >= 0);
      if (!t) return;
      for (const e of s.enemies) {
        if (e.side !== t.side || e.tier === 'boss' || e.tier === 'legend') continue;
        if (t.dist - e.dist >= 0 && t.dist - e.dist < 0.4) held++;
      }
      passed += s.enemies.filter((e) => e.side === t.side && e.tier !== 'boss' && e.tier !== 'legend' && e.dist > t.dist && e.dist - t.dist < 0.05).length;
    });
    expect(n.filter((x) => x === 1).length).toBeGreaterThanOrEqual(1); // (early rounds: few kills, a slow gauge)
    expect(n).toContain(2);
    expect(n).toContain(3);
    expect(held).toBeGreaterThan(0);
    expect(passed).toBe(0); // nobody steps over a standing stele
  });

  it('only the walk is held: each wave spawns on the same ticks of its round with or without the stele', () => {
    // (a stronger field can clear a round sooner, so the round itself may start earlier: compare within the round)
    const spawns = (myth: boolean) => {
      const s = game(myth);
      const at = new Map<number, string>();
      run(s, 90 * TPS, () => {
        for (const e of s.enemies) if (!at.has(e.id) && e.dist < 0.5) at.set(e.id, `${s.round}:${s.roundTick}`);
      });
      return [...at.entries()].slice(0, 40);
    };
    expect(spawns(true)).toEqual(spawns(false));
  });

  it('a boss is never held or stunned by it', () => {
    const s = game(true);
    run(s, 40 * TPS);
    while (!s.enemies.length) run(s, 1);
    const geo = geoOf(s);
    s.enemies.push({ ...s.enemies[0] ?? {}, id: 9999, tier: 'boss', hp: 1e12, maxHp: 1e12, dist: 1, side: 0, slow: 0, slowTicks: 0, stunTicks: 0 } as never);
    const boss = s.enemies.find((e) => e.id === 9999);
    if (!boss) return; // (no enemy to copy yet: nothing to check)
    s.my ??= { made: [0], ids: [[]], wei: [-1], draft: [null], charges: [0], chargeR: [0] };
    s.my.stele = [{ team: 0, unit: s.units[0].id, side: 0, area: boss.area, dist: 2, x: 0, y: 0, at: s.tick, land: s.tick, until: s.tick + 200, landed: 1 }];
    void geo;
    run(s, 4 * TPS);
    expect(boss.dist).toBeGreaterThan(2);
  });

  it('is deterministic', () => {
    const a = game(true), b = game(true);
    run(a, 60 * TPS);
    run(b, 60 * TPS);
    expect(hashState(a)).toBe(hashState(b));
  });

  it('without m2 (an older build): 영토 확장, no stele', () => {
    const s = game(true);
    delete s.m2;
    const n: number[] = [];
    run(s, 80 * TPS, (ev) => {
      for (const e of ev) if (e.e === 'mythSkill' && e.id === 'gwanggaeto' && e.r) n.push(e.n ?? 0);
    });
    expect(n).toHaveLength(0);
    expect(s.my?.stele?.length ?? 0).toBe(0);
    expect(MYTH.lukang.pct).toBe(0.07); // (the old burst stays for old records; v2: MYTH.lukang5)
  });
});

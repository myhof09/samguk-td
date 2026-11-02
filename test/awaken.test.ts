// 무기 각성 (config/weapons.ts, BALANCE.awaken) and the 2026-10-30 enemy HP bands.
import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE, CATEGORIES, GENERALS } from '../config/balance';
import { AWAKEN } from '../config/weapons';
import { awakenedOn, canStandOn, createSim, enemyBaseHp, enemyMaxHp, GEO, getDef, hashState, hpBandAt, lateHpOf, pointAt, step, TPS, type Enemy, type SimEvent } from '../src/sim';

const saved = { ...BALANCE.awaken.chance };
afterEach(() => {
  for (const k of Object.keys(BALANCE.awaken.chance)) BALANCE.awaken.chance[k] = saved[k];
});
const only = (name: string, p = 1) => {
  for (const k of Object.keys(BALANCE.awaken.chance)) BALANCE.awaken.chance[k] = 0;
  BALANCE.awaken.chance[name] = p;
};

/** A running sim (round 15) with `names` on team 0's first cells they may stand on, and a dummy stream. */
function field(names: string[], hp = 2000) {
  const s = createSim(7);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  const used = new Set<number>();
  for (const n of names) {
    const d = getDef(`g:${n}`);
    let cell = 0;
    while (used.has(cell) || !canStandOn(d, cell)) cell++;
    used.add(cell);
    s.units.push({ id: s.nextId++, team: 0, def: d.key, cell, slot: -1, cooldown: 0, born: s.round });
  }
  let k = 0;
  const run = (ticks: number, onEv?: (ev: SimEvent[]) => void) => {
    for (let t = 0; t < ticks; t++) {
      if (s.tick % 12 === 0) {
        const p = pointAt(GEO.paths[0], 0);
        s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: CATEGORIES[k++ % 5], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 1, share: 0 } as Enemy);
      }
      s.advanceAt = -1;
      const ev = step(s, []);
      s.castleHp = 1e9;
      onEv?.(ev);
    }
  };
  return { s, run };
}

describe('무기 각성', () => {
  it('every rare / legend / ancient general has a weapon, an awakened skill and a chance', () => {
    const all = Object.values(GENERALS).flat();
    expect(AWAKEN.length).toBe(all.length);
    for (const g of all) {
      expect(AWAKEN.find((a) => a.id === g.id)).toBeTruthy();
      expect(BALANCE.awaken.chance[g.name]).toBeGreaterThan(0);
      expect(BALANCE.awaken.chance[g.name]).toBeLessThan(0.3);
    }
    // no two with the same effects AND trigger kind
    const key = (a: (typeof AWAKEN)[number]) => Object.keys(a.fx).sort().join('+') + (a.trig.n ? '/n' : '/t');
    expect(new Set(AWAKEN.map(key)).size).toBe(AWAKEN.length);
    expect(AWAKEN.find((a) => a.id === 'zhugeliang')!.weapon).toBe('우선');
  });

  it('a killing blow rolls: once awakened, the name stays awakened (once per game per player), merges keep it', () => {
    only('하후돈');
    const { s, run } = field(['하후돈']);
    const got: SimEvent[] = [];
    run(40 * TPS, (ev) => got.push(...ev.filter((e) => e.e === 'awaken')));
    expect(got).toEqual([{ e: 'awaken', team: 0, name: '하후돈' }]);
    expect(s.teams[0].awakened).toEqual(['하후돈']);
    expect(s.teams[1].awakened ?? []).toEqual([]);
    // another 하후돈 (a merge result, a new unit): awakened too, by name
    const d = getDef('g:하후돈');
    expect(awakenedOn(s, 0, d)).toBe(true);
    expect(awakenedOn(s, 1, d)).toBe(false);
  });

  it('copies of one general share one roll: a kill rolls once for the name, never once per copy', () => {
    only('하후돈', 1e-12);
    let rolls = 0;
    const real = BALANCE.awaken.chance;
    (BALANCE.awaken as { chance: Record<string, number> }).chance = new Proxy(real, { get: (t, k) => (k === '하후돈' && rolls++, Reflect.get(t, k)) });
    try {
      const { run } = field(['하후돈', '하후돈', '하후돈']);
      let kills = 0;
      run(40 * TPS, (ev) => (kills += ev.filter((e) => e.e === 'kill').length));
      expect(kills).toBeGreaterThan(3);
      expect(rolls).toBeGreaterThan(0);
      expect(rolls).toBeLessThanOrEqual(kills);
    } finally {
      (BALANCE.awaken as { chance: Record<string, number> }).chance = real;
    }
  });

  it('chance 0: never; the rolls use their own RNG stream (the main one does not move)', () => {
    only('하후돈', 0);
    const a = field(['하후돈']);
    a.run(20 * TPS);
    expect(a.s.teams[0].awakened).toBeUndefined();
    only('하후돈', 1e-9);
    const b = field(['하후돈']);
    b.run(20 * TPS);
    expect(b.s.rng).toBe(a.s.rng); // (rolls drew from awRng only)
    expect(b.s.awRng).not.toBe(a.s.awRng);
  });

  it('support generals roll when an enemy dies under their mark; split children and 0-gold enemies never', () => {
    only('곽가');
    const { run } = field(['곽가', '하후돈']);
    let woke = false;
    run(40 * TPS, (ev) => (woke ||= ev.some((e) => e.e === 'awaken' && e.name === '곽가')));
    expect(woke).toBe(true);
    // 0-gold enemies: no rolls at all
    only('하후돈');
    const z = field(['하후돈']);
    const zero = z.s;
    let any = false;
    for (let t = 0; t < 30 * TPS; t++) {
      if (zero.tick % 12 === 0) {
        const p = pointAt(GEO.paths[0], 0);
        zero.enemies.push({ id: zero.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 2000, maxHp: 2000, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 } as Enemy);
      }
      zero.advanceAt = -1;
      any ||= step(zero, []).some((e) => e.e === 'awaken');
      zero.castleHp = 1e9;
    }
    expect(any).toBe(false);
  });

  it('awakened: attack x (1 + atk) (영웅 +30%), the awakened skill goes off (every N-th attack / every T s)', () => {
    only('하후돈', 0);
    const hit = (woke: boolean) => {
      const { s, run } = field(['하후돈'], 1e9);
      if (woke) s.teams[0].awakened = ['하후돈'];
      let first = 0;
      run(5 * TPS, (ev) => {
        const d = ev.find((e) => e.e === 'dmg' && e.counter === 0);
        if (!first && d && d.e === 'dmg') first = d.amount;
      });
      return first;
    };
    expect(hit(true) / hit(false)).toBeCloseTo(1.3, 2);
    // 하후돈: every 5th attack
    const a = field(['하후돈'], 1e9);
    a.s.teams[0].awakened = ['하후돈'];
    let shots = 0;
    let skills = 0;
    a.run(20 * TPS, (ev) => {
      shots += new Set(ev.filter((e) => e.e === 'shot').map(() => 1)).size;
      skills += ev.filter((e) => e.e === 'awkSkill').length;
    });
    expect(skills).toBe(Math.floor(shots / 5));
    // 하후연: every 4 s
    const b = field(['하후연'], 1e9);
    b.s.teams[0].awakened = ['하후연'];
    let t = 0;
    b.run(20 * TPS, (ev) => (t += ev.filter((e) => e.e === 'awkSkill').length));
    expect(t).toBeGreaterThanOrEqual(4);
    expect(t).toBeLessThanOrEqual(5);
  });

  it('an aura skill buffs the other generals on his field part (순욱: attack speed)', () => {
    only('순욱', 0);
    const { s, run } = field(['순욱', '하후돈', '허저'], 1e9);
    s.teams[0].awakened = ['순욱'];
    let buffed = false;
    run(12 * TPS, () => (buffed ||= s.units.some((u) => u.def !== 'g:순욱' && u.awkBuff?.haste)));
    expect(buffed).toBe(true);
  });

  it('deterministic: the same game twice, the same hash (awakenings included)', () => {
    for (const k of Object.keys(BALANCE.awaken.chance)) BALANCE.awaken.chance[k] = 0.2;
    const h = () => {
      const { s, run } = field(['하후돈', '곽가', '황충', '허저']);
      run(30 * TPS);
      expect((s.teams[0].awakened ?? []).length).toBeGreaterThan(0);
      return hashState(s);
    };
    expect(h()).toBe(h());
  });
});

describe('enemy HP bands (2026-10-30)', () => {
  it('x1.1 at 30-39, x1 at 40-49, x1.1 at 50-59, x1.243 at 60-69, x1.21 at 70-80, x1.452 at 81-89, x1.584 at 90+; every tier, applied once', () => {
    const want: [number, number][] = [[29, 1], [30, 1.1], [39, 1.1], [40, 1], [49, 1], [50, 1.1], [59, 1.1], [60, 1.243], [69, 1.243], [70, 1.21], [79, 1.21], [80, 1.21], [81, 1.452], [89, 1.452], [90, 1.584]];
    for (const [r, k] of want) {
      expect(hpBandAt(r)).toBe(k);
      for (const t of ['normal', 'rare', 'elite', 'legend', 'boss'] as const) expect(enemyMaxHp(r, t)).toBe(Math.round(enemyBaseHp(r, t) * k * BALANCE.enemies.hpAll * (t === 'boss' ? BALANCE.enemies.hpBoss : BALANCE.enemies.hpNormal) * lateHpOf(r, t === 'boss')));
    }
  });

  it('no round weaker than the one before it (normal enemies; boss rounds against the last boss), except 61 (몽고군 start)', () => {
    const weaker: number[] = [];
    let lastBoss = 0;
    let last = 0;
    for (let r = 1; r <= 90; r++) {
      if (r % BALANCE.rounds.bossEvery === 0) {
        if (enemyMaxHp(r, 'boss') < lastBoss) weaker.push(r);
        lastBoss = enemyMaxHp(r, 'boss');
        continue;
      }
      if (enemyMaxHp(r, 'normal') < last && r !== 11 && r !== 21) weaker.push(r); // (2-19 / 21-29: shaped by hpCurve)
      last = enemyMaxHp(r, 'normal');
    }
    expect(weaker).toEqual([61]);
  });
});

import { describe, expect, it } from 'vitest';
import { AUG_CARDS } from '../src/sim/aug';
import { AUG_API as A } from '../src/sim/aug/registry';
import { createSim, hashState, step, type Enemy } from '../src/sim/sim';
import { rig } from './aug-w1-util';

const arrow = (r: ReturnType<typeof rig>, e: Enemy, base = 100, extra: { crit?: boolean } = {}) => A.hit(r.s, e, base, { src: 'arrow', crit: extra.crit ?? false }, r.ev);
const lost = (e: Enemy) => e.maxHp - e.hp;

describe('aug on-hit blocks', () => {
  it('burn: burns for 3 s; a burning death spreads it', () => {
    const r = rig();
    r.s.ag!.st.burn = 0.5;
    const a = r.add(3, 3);
    const b = r.add(4, 3);
    const far = r.add(8, 8);
    arrow(r, a);
    expect(r.s.ag!.bn![a.id][0]).toBe(50);
    const hp = a.hp;
    r.run(20);
    expect(a.hp).toBeLessThan(hp - 40); // ~50 per s
    r.run(70);
    expect(r.s.ag!.bn?.[a.id]).toBeUndefined(); // over after 3 s
    const c = r.add(3, 5);
    const d = r.add(4, 5);
    arrow(r, c, 1);
    arrow(r, c, 1e9); // dies burning
    expect(r.s.ag!.bn![d.id]).toBeDefined();
    expect(b.hp).toBeLessThanOrEqual(b.maxHp);
    expect(r.s.ag!.bn?.[far.id]).toBeUndefined();
  });

  it('link: damage to one linked enemy goes to the others (v of it)', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.link = 0.5;
    ag.sn.link = 2;
    const a = r.add(3, 3);
    const b = r.add(9, 9);
    const c = r.add(6, 1);
    r.run(20); // the beat links the 2 strongest
    expect(ag.lk?.length).toBe(2);
    ag.lk = [a.id, b.id];
    arrow(r, a);
    expect(lost(b)).toBeGreaterThan(0);
    expect(lost(b)).toBeLessThan(lost(a));
    expect(lost(c)).toBe(0);
  });

  it('critbolt: a crit chains lightning to 3 enemies', () => {
    const r = rig();
    r.s.ag!.st.critbolt = 1;
    const a = r.add(3, 3);
    const o = [r.add(4, 3), r.add(5, 3), r.add(6, 3), r.add(7, 3)];
    arrow(r, a, 100, { crit: false });
    expect(o.every((e) => lost(e) === 0)).toBe(true);
    arrow(r, a, 100, { crit: true });
    expect(o.slice(0, 3).every((e) => lost(e) > 0)).toBe(true);
    expect(lost(o[3])).toBe(0);
  });

  it('corpse: a kill explodes for v of its max HP around (boss x0.1)', () => {
    const r = rig();
    r.s.ag!.st.corpse = 0.5;
    const a = r.add(3, 3, 1000);
    const b = r.add(4, 3);
    const far = r.add(8, 8);
    arrow(r, a, 1e9);
    expect(lost(b)).toBeGreaterThanOrEqual(400);
    expect(lost(b)).toBeLessThanOrEqual(600);
    expect(lost(far)).toBe(0);
    const boss = r.add(3, 6, 1000);
    boss.tier = 'boss';
    const c = r.add(4, 6);
    arrow(r, boss, 1e9);
    expect(lost(c)).toBeLessThan(80);
    expect(lost(c)).toBeGreaterThan(0);
  });

  it('frost: slows, the 3rd hit freezes, a frozen enemy hit again shatters', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.frost = 2;
    const a = r.add(3, 3);
    a.stunTicks = 0;
    arrow(r, a);
    expect(a.slowTicks).toBeGreaterThan(0);
    arrow(r, a);
    expect(ag.fzu?.[a.id]).toBeUndefined();
    arrow(r, a); // the 3rd
    expect(a.stunTicks).toBeGreaterThan(0);
    expect(ag.fzu![a.id]).toBeGreaterThan(r.s.tick);
    const before = lost(a);
    arrow(r, a);
    expect(lost(a) - before).toBeGreaterThan(250); // a hit (100) + the shatter (x2 of 100 more)
    expect(ag.fzu![a.id]).toBeUndefined();
  });

  it('poison: stacks, bursts at 10 stacks', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.poison = 0.1;
    const a = r.add(3, 3);
    for (let i = 0; i < 9; i++) arrow(r, a, 100);
    expect(ag.ps![a.id][0]).toBe(9);
    const hp = a.hp;
    arrow(r, a, 100);
    expect(ag.ps?.[a.id]).toBeUndefined();
    expect(hp - a.hp).toBeGreaterThan(100 + 100 * 0.1 * 10 * 4 * 0.9); // the hit + the stacks' 4 s
  });

  it('mark: the strongest enemy is marked and takes +v', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.mark = 0.5;
    const a = r.add(3, 3, 1e6);
    const b = r.add(4, 3, 2e6);
    r.run(20);
    expect(ag.mk).toBe(b.id);
    const x = arrow(r, a);
    const y = arrow(r, b);
    expect(y!.dealt / x!.dealt).toBeCloseTo(1.5, 1);
  });

  it('armorbreak: each hit +v damage taken, up to 5 stacks', () => {
    const r = rig();
    r.s.ag!.st.armorbreak = 0.1;
    const a = r.add(3, 3);
    for (let i = 0; i < 8; i++) arrow(r, a);
    expect(r.s.ag!.ab![a.id][0]).toBe(5);
    expect(a.amp!.augab[0]).toBeCloseTo(0.5, 5);
  });

  it('knock / stun: pushed back v tiles, stunned; bosses neither', () => {
    const r = rig();
    r.s.ag!.st.knock = 1.5;
    r.s.ag!.st.stun = 1;
    const a = r.add(3, 3);
    a.stunTicks = 0;
    arrow(r, a);
    expect(a.dist).toBeCloseTo(3.5, 5);
    expect(a.stunTicks).toBe(10);
    const b = r.add(3, 5);
    b.tier = 'boss';
    b.stunTicks = 0;
    arrow(r, b);
    expect(b.dist).toBe(5);
    expect(b.stunTicks).toBe(0);
  });

  it('chain: every 4th hit chains lightning to 2 enemies', () => {
    const r = rig();
    r.s.ag!.st.chain = 1;
    const a = r.add(3, 3);
    const b = r.add(4, 3);
    const c = r.add(5, 3);
    const d = r.add(6, 3);
    for (let i = 0; i < 3; i++) arrow(r, a);
    expect(lost(b)).toBe(0);
    arrow(r, a);
    expect(lost(b)).toBeGreaterThan(0);
    expect(lost(c)).toBeGreaterThan(0);
    expect(lost(d)).toBe(0);
  });

  it('bleed: hurts only while it moves', () => {
    const r = rig();
    r.s.ag!.st.bleed = 1;
    const a = r.add(3, 3);
    arrow(r, a);
    const hp = a.hp;
    r.run(30); // still (stunned): no bleed
    expect(a.hp).toBe(hp);
    a.stunTicks = 0;
    r.run(30);
    expect(a.hp).toBeLessThan(hp);
  });

  it('overkill: the part past its HP goes to the nearest enemy (capped at max HP)', () => {
    const r = rig();
    r.s.ag!.st.overkill = 1;
    const a = r.add(3, 3, 1000);
    a.hp = 100;
    const b = r.add(4, 3);
    const far = r.add(9, 9);
    arrow(r, a, 400);
    expect(lost(b)).toBeGreaterThan(250);
    expect(lost(b)).toBeLessThan(400);
    expect(lost(far)).toBe(0);
    const c = r.add(3, 6, 100);
    const d = r.add(4, 6);
    arrow(r, c, 1e9); // the whole damage x1e9 is capped at c's max HP (100)
    expect(lost(d)).toBeLessThanOrEqual(110);
  });

  it('element amps: +v damage of hits with that element', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.fireup = 0.5;
    ag.st.boltup = 1;
    const a = r.add(3, 3);
    const hit = (elem?: 'fire' | 'bolt') => A.hit(r.s, a, 100, { src: 'x', crit: false, nf: true, ...(elem ? { elem } : {}) }, r.ev)!.dealt;
    const plain = hit();
    expect(hit('fire') / plain).toBeCloseTo(1.5, 1);
    expect(hit('bolt') / plain).toBeCloseTo(2, 1);
  });

  it('hidden sets: 3 cards of a tag unlock it (and a two-tag combo needs 2 + 2)', () => {
    const r = rig();
    const ag = r.s.ag!;
    const tagged = (t: string) => AUG_CARDS.filter((c) => c.tags?.includes(t as never)).map((c) => c.id);
    const fire = tagged('fire').slice(0, 3);
    const frost = tagged('frost').filter((id) => !fire.includes(id)).slice(0, 3);
    const a = r.add(3, 3);
    ag.cards = fire.slice(0, 2);
    arrow(r, a);
    expect(ag.q.setFire ?? 0).toBe(0);
    ag.cards = fire;
    arrow(r, a);
    expect(ag.q.setFire).toBe(1);
    expect(ag.q.tagFire).toBeGreaterThanOrEqual(3);
    ag.cards = [...fire, ...frost.slice(0, 2)];
    arrow(r, a);
    expect(ag.q.comboSteam).toBe(1);
    expect(ag.q.setFrost ?? 0).toBe(0);
  });

  it('fire set: burns spread twice as far and burn +50%; frost set: freezes last 2x', () => {
    const run = (set: boolean) => {
      const r = rig();
      r.s.ag!.st.burn = 0.5;
      if (set) r.s.ag!.q.setFire = 1;
      const c = r.add(3, 5);
      const d = r.add(5.2, 5); // 2.2 tiles: out of the normal spread (1.5), in the set's (3)
      arrow(r, c, 1);
      const dps = r.s.ag!.bn![c.id][0];
      arrow(r, c, 1e9);
      return { dps, spread: !!r.s.ag!.bn?.[d.id] };
    };
    expect(run(false).spread).toBe(false);
    expect(run(true).spread).toBe(true);
    expect(run(true).dps).toBeCloseTo(run(false).dps * 1.5, 5);
    const r = rig();
    r.s.ag!.st.frost = 1;
    r.s.ag!.q.setFrost = 1;
    const a = r.add(3, 3);
    a.stunTicks = 0;
    for (let i = 0; i < 3; i++) arrow(r, a);
    expect(a.stunTicks).toBe(40);
  });

  it('poison set spreads stacks; bolt set +2 jumps; poison+bolt detonates; fire+bolt ignites', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.poison = 0.1;
    ag.q.setPoison = 1;
    const a = r.add(3, 3);
    const b = r.add(4, 3);
    for (let i = 0; i < 10; i++) arrow(r, a);
    expect(ag.ps![b.id][0]).toBe(5);
    // lightning
    const r2 = rig();
    const g = r2.s.ag!;
    g.st.critbolt = 1;
    g.q.setBolt = 1;
    g.q.comboIgnite = 1;
    g.q.comboToxic = 1;
    const x = r2.add(3, 3);
    const list = [1, 2, 3, 4, 5].map((i) => r2.add(3 + i, 3));
    g.ps = { [list[0].id]: [4, 8, r2.s.tick + 100] };
    arrow(r2, x, 100, { crit: true });
    expect(list.slice(0, 5).every((e) => lost(e) > 0)).toBe(true); // 3 + 2 jumps
    expect(g.ps?.[list[0].id]).toBeUndefined(); // detonated
    expect(g.bn?.[list[1].id]).toBeDefined(); // set on fire
  });

  it('same commands -> same state', () => {
    const play = () => {
      const s = createSim(11, 'solo', false, false, true);
      step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
      s.ag!.st = { burn: 0.3, link: 0.3, critbolt: 1, corpse: 0.2, frost: 1, poison: 0.1, mark: 0.3, armorbreak: 0.1, knock: 0.2, stun: 0.1, chain: 0.5, bleed: 0.2, overkill: 0.5, crit: 0.3 };
      s.ag!.sn = { link: 3 };
      for (let i = 0; i < 1500; i++) step(s);
      return hashState(s);
    };
    expect(play()).toBe(play());
  });
});

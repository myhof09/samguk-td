import { describe, expect, it } from 'vitest';
import { AUG } from '../config/augment';
import { AUG_API as A, HOOKS } from '../src/sim/aug/registry';
import { createSim, hashState, step } from '../src/sim/sim';
import { rig } from './aug-w1-util';

describe('aug shapes', () => {
  it('burst: one volley is 3 arrows at x v each', () => {
    const r = rig(7, true);
    const ag = r.s.ag!;
    ag.st.burst = 0.5;
    ag.sn.burst = 3;
    ag.st.crit = -1; // (no crits: 5% base)
    const e = r.add(3, 3);
    ag.cd = 0;
    const ev = r.run(14);
    const hits = ev.filter((x) => x.e === 'dmg' && x.enemy === e.id);
    expect(hits.length).toBe(3);
    expect(hits[0].e === 'dmg' && hits[0].amount).toBe(hits[1].e === 'dmg' ? hits[1].amount : -1);
  });

  it('burst: attack speed stacks up within the round', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.burst = 0.5;
    const speed = (t: number) => {
      r.s.roundTick = t;
      return HOOKS.speed.reduce((k, f) => k * f(r.s, ag), 1);
    };
    expect(speed(0)).toBe(1);
    expect(speed(200)).toBeGreaterThan(speed(20));
    expect(speed(100000)).toBeLessThanOrEqual(1.5);
  });

  it('rain: every nth arrow rains on the area, one merged hit per enemy', () => {
    const r = rig(7, true);
    const ag = r.s.ag!;
    ag.st.rain = 1;
    ag.sn.rain = 1;
    const a = r.add(3, 3);
    const b = r.add(3.8, 3);
    const far = r.add(9, 9);
    ag.cd = 0;
    const ev = r.run(14);
    expect(b.hp).toBeLessThan(b.maxHp);
    expect(far.hp).toBe(far.maxHp);
    expect(ev.filter((x) => x.e === 'dmg' && x.enemy === b.id).length).toBe(1);
    expect(a.hp).toBeLessThan(a.maxHp);
  });

  it('giant: pierces every enemy on its line, more damage the farther it flew', () => {
    const r = rig(7, true);
    const ag = r.s.ag!;
    ag.st.giant = 1;
    ag.sn.giant = 1;
    const p = A.pos(r.s);
    const target = r.add(p.x + 4, p.y);
    const mid = r.add(p.x + 2, p.y);
    const beyond = r.add(p.x + 6, p.y + 0.1);
    const off = r.add(p.x + 3, p.y + 3);
    ag.cd = 0;
    r.run(40);
    expect(mid.hp).toBeLessThan(mid.maxHp);
    expect(beyond.hp).toBeLessThan(beyond.maxHp);
    expect(off.hp).toBe(off.maxHp);
    expect(beyond.maxHp - beyond.hp).toBeGreaterThan(mid.maxHp - mid.hp); // (farther = more)
    expect(target.hp).toBeLessThan(target.maxHp);
  });

  it('twin: a second bow shoots another target', () => {
    const r = rig(7, true);
    const ag = r.s.ag!;
    ag.st.twin = 0.5;
    const a = r.add(3, 3);
    const b = r.add(6, 6);
    ag.cd = 0;
    r.run(1);
    expect(ag.sh.some((x) => x.k === 'twin')).toBe(true);
    const ids = ag.sh.map((x) => x.t);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
  });

  it('store: hit arrows are stored, at n they all fire back; past the shot cap one merged hit', () => {
    const r = rig();
    const ag = r.s.ag!;
    ag.st.store = 0.5;
    ag.sn.store = 10;
    r.add(3, 3);
    const e = r.add(4, 3);
    const fake = { x: 0, y: 0, t: e.id, tx: 4, ty: 3, at: 0, m: 1, k: 'arrow' as const };
    // land 10 arrows: the 10th fires 10 stored arrows
    ag.sh = [];
    for (let i = 0; i < 10; i++) ag.sh.push({ ...fake, at: r.s.tick + 1 });
    r.run(2);
    expect(ag.sh.filter((x) => x.k === 'store').length).toBe(10);
    expect(ag.q.stored).toBe(0);
    // crowded: 3 places left in the shot list -> 3 fly, 7 merge into one hit
    ag.sh = Array.from({ length: AUG.caps.shots - 3 }, () => ({ ...fake, at: r.s.tick + 999 }));
    ag.q.stored = 9;
    const hp = e.hp;
    ag.sh.push({ ...fake, at: r.s.tick + 1 });
    r.run(2);
    expect(ag.sh.filter((x) => x.k === 'store').length).toBe(3);
    expect(e.hp).toBeLessThan(hp);
  });

  it('manin: attack bonus from kills has no +200% cap', () => {
    const r = rig(7, true);
    const ag = r.s.ag!;
    ag.st.manin = 0.01;
    ag.q.atkBonus = 2; // already at +200%
    const e = r.add(3, 3);
    e.hp = 1;
    ag.cd = 0;
    r.run(14);
    expect(ag.q.atkBonus).toBeCloseTo(2.01, 6);
  });

  it('same commands -> same state', () => {
    const play = () => {
      const s = createSim(11, 'solo', false, false, true);
      step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
      s.ag!.st = { burst: 0.4, rain: 0.8, giant: 1, twin: 0.5, store: 0.5 };
      s.ag!.sn = { burst: 3, rain: 3, giant: 4, store: 10 };
      for (let i = 0; i < 1500; i++) step(s);
      return hashState(s);
    };
    expect(play()).toBe(play());
  });
});

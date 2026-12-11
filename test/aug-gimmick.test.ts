// 증강 개인: the prism gimmicks (src/sim/aug/gimmick.ts) and the wish / gambler commands (src/sim/aug.ts).
import { describe, expect, it } from 'vitest';
import { AUG, type AugCard } from '../config/augment';
import { AUG_CARD, AUG_CARDS, augCommand, augLeak, augRound, augTick } from '../src/sim/aug';
import { CHAOS, GIM } from '../src/sim/aug/gimmick';
import { AUG_API as A } from '../src/sim/aug/registry';
import { pointAt } from '../src/sim/map';
import { createSim, geoOf, hashState, step, type Enemy, type SimEvent, type SimState } from '../src/sim/sim';

function game(st: Record<string, number>, sn: Record<string, number> = {}, shoot = false): SimState {
  const s = createSim(7, 'solo', false, false, true);
  augCommand(s, { t: 'augGen', gen: '황충' } as never, []);
  const ag = s.ag!;
  ag.st = { ...st };
  ag.sn = { ...sn };
  ag.cd = shoot ? 0 : 1e9;
  s.phase = 'running';
  s.round = 30;
  return s;
}

function foe(s: SimState, dist: number, o: Partial<Enemy> = {}): Enemy {
  const p = pointAt(geoOf(s).paths[0], dist);
  const e = { id: s.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist, x: p.x, y: p.y, area: 0, slowTicks: 0, slow: 0, ...o } as Enemy;
  s.enemies.push(e);
  return e;
}

function run(s: SimState, n: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    const ev: SimEvent[] = [];
    augTick(s, ev);
    s.tick++;
    all.push(...ev);
  }
  return all;
}

const hit = (s: SimState, e: Enemy, m = 1, src = 'arrow') => A.hit(s, e, A.baseHit(s) * m, { src, crit: false }, []);
const lost = (e: Enemy) => e.maxHp - e.hp;
const fx = (ev: SimEvent[], k: string) => ev.filter((x) => x.e === 'augFx' && (x as { k: string }).k === k).length;
const fill = (s: SimState) => {
  while (s.ag!.zn.length < AUG.caps.zones) s.ag!.zn.push({ k: 'x', x: 0, y: 0, r: 0, m: 0, next: 1e9, every: 1e9, end: 1e9 });
};
/** a made-up card for the pick tests */
function fake(id: string, block: string): AugCard {
  const c: AugCard = { id, r: 'prism', b: [{ id: block, v: 1 }] };
  AUG_CARD[id] = c;
  return c;
}

describe('gimmicks', () => {
  it('rift: a hit enemy turns and hits its neighbour; bosses never turn', () => {
    const s = game({ rift: 1 });
    const a = foe(s, 20);
    const b = foe(s, 20.5);
    hit(s, a);
    const before = lost(b);
    run(s, 30);
    expect(lost(b)).toBeGreaterThan(before);
    const boss = foe(s, 40, { tier: 'boss' });
    hit(s, boss);
    expect(s.ag!.gm!.rift[boss.id]).toBeUndefined();
  });

  it('convert: every nth kill becomes an ally zone that hits; none past the zone cap', () => {
    const s = game({ convert: 1 }, { convert: 2 });
    hit(s, foe(s, 30, { hp: 1, maxHp: 1 }));
    expect(s.ag!.zn.some((z) => z.k === 'convert')).toBe(false);
    hit(s, foe(s, 30, { hp: 1, maxHp: 1 }));
    expect(s.ag!.zn.some((z) => z.k === 'convert')).toBe(true);
    const t = foe(s, 29.5);
    run(s, 30);
    expect(lost(t)).toBeGreaterThan(0);
    const c = game({ convert: 1 }, { convert: 1 });
    fill(c);
    hit(c, foe(c, 30, { hp: 1, maxHp: 1 }));
    expect(c.ag!.zn.length).toBe(AUG.caps.zones);
    expect(c.ag!.zn.some((z) => z.k === 'convert')).toBe(false);
  });

  it('kongming: freezes everyone (bosses shorter); the damage taken meanwhile bursts again', () => {
    const s = game({ kongming: 1 }, { kongming: 2 });
    const e = foe(s, 20);
    const boss = foe(s, 30, { tier: 'boss' });
    augRound(s, []);
    run(s, A.secs(GIM.fan.delay) + 1);
    expect(e.stunTicks).toBe(A.secs(GIM.fan.secs));
    expect(boss.stunTicks).toBe(A.secs(GIM.fan.boss));
    hit(s, e, 2);
    const mid = lost(e);
    const ev = run(s, A.secs(GIM.fan.secs) + 1);
    expect(fx(ev, 'fanBurst')).toBe(1);
    expect(lost(e)).toBeGreaterThan(mid * 1.5);
  });

  it('rewind: once a round the castle hit is refunded and enemies go back; not bosses', () => {
    const s = game({ rewind: 3 });
    const e = foe(s, 20);
    const boss = foe(s, 25, { tier: 'boss' });
    const leaker = foe(s, 50);
    expect(augLeak(s, leaker, [])).toBe(0);
    expect(e.dist).toBeLessThan(20);
    expect(boss.dist).toBe(25);
    expect(augLeak(s, leaker, [])).toBe(1);
  });

  it('warp: sends a hit enemy n tiles back, with a cooldown; never bosses', () => {
    const s = game({ warp: 1 }, { warp: 5 });
    const e = foe(s, 20);
    hit(s, e);
    expect(e.dist).toBe(15);
    hit(s, e);
    expect(e.dist).toBe(15);
    const boss = foe(s, 20, { tier: 'boss' });
    hit(s, boss);
    expect(boss.dist).toBe(20);
  });

  it('gravity: every n s everyone walks backward v s, bosses half', () => {
    const s = game({ gravity: 1 }, { gravity: 6 });
    const e = foe(s, 20);
    const boss = foe(s, 30, { tier: 'boss' });
    run(s, A.secs(6) + 1);
    expect(e.backTicks).toBe(A.secs(1));
    expect(boss.backTicks).toBe(A.secs(0.5));
  });

  it('musou: a full gauge gives a frenzy for n s', () => {
    const s = game({ musou: 1 }, { musou: 4 });
    const e = foe(s, 20);
    for (let i = 0; i < GIM.musou.full; i++) hit(s, e);
    expect(s.ag!.gm!.at.musouEnd).toBe(s.tick + A.secs(4));
    expect(s.ag!.gm!.c.musou).toBe(0);
  });

  it('titan: arrows grow with the rounds held', () => {
    const a = game({});
    const b = game({ titan: 0.1 });
    for (let i = 0; i < 3; i++) augRound(b, []);
    expect(b.ag!.gm!.c.titan).toBe(3);
    const ea = foe(a, 20);
    const eb = foe(b, 20);
    hit(a, ea);
    hit(b, eb);
    expect(lost(eb) / lost(ea)).toBeCloseTo(1.3, 1);
  });

  it('turret: a missed arrow plants a turret that shoots; none past the cap', () => {
    const s = game({ turret: 1 }, { turret: 4 });
    const gone = foe(s, 20);
    A.shoot(s, A.pos(s), gone, { m: 1, k: 'arrow' }, []);
    gone.hp = 0;
    s.enemies = s.enemies.filter((x) => x !== gone);
    const near = foe(s, 22);
    run(s, 40);
    expect(s.ag!.zn.some((z) => z.k === 'turret')).toBe(true);
    expect(lost(near)).toBeGreaterThan(0);
    const c = game({ turret: 1 }, { turret: 4 });
    const g2 = foe(c, 20);
    A.shoot(c, A.pos(c), g2, { m: 1, k: 'arrow' }, []);
    c.enemies = [];
    fill(c);
    run(c, 40);
    expect(c.ag!.zn.some((z) => z.k === 'turret')).toBe(false);
  });

  it('tame: a killed boss fights 10 s (one at a time)', () => {
    const s = game({ tame: 1 });
    hit(s, foe(s, 20, { tier: 'boss', hp: 1, maxHp: 1 }));
    hit(s, foe(s, 25, { tier: 'boss', hp: 1, maxHp: 1 }));
    expect(s.ag!.zn.filter((z) => z.k === 'tame').length).toBe(1);
    const e = foe(s, 20.5);
    run(s, 30);
    expect(lost(e)).toBeGreaterThan(0);
    // it walks its road toward the nearest enemy (and hits it there)
    const far = foe(s, 12);
    e.hp = 0;
    const z = s.ag!.zn.find((x) => x.k === 'tame')!;
    run(s, 140);
    expect(z.a!).toBeLessThan(14);
    expect(lost(far)).toBeGreaterThan(0);
  });

  it('constellation: 5 hit spots explode the shape; an enemy inside takes damage', () => {
    const s = game({ constellation: 1 });
    const c = { x: 6, y: 6 };
    const pts = [0, 1, 2, 3, 4].map((i) => foe(s, 1, { x: c.x + Math.cos((i * 2 * Math.PI) / 5) * 3, y: c.y + Math.sin((i * 2 * Math.PI) / 5) * 3 }));
    const inside = foe(s, 1, { x: c.x, y: c.y });
    const outside = foe(s, 1, { x: c.x + 10, y: c.y });
    for (const p of pts) hit(s, p);
    expect(lost(inside)).toBeGreaterThan(0);
    expect(lost(outside)).toBe(0);
    expect(s.ag!.gm!.cs.length).toBe(0);
  });

  it('drum: a volley at least every n ticks; the 4th beat is heavy', () => {
    const s = game({ drum: 1 }, { drum: 6 });
    s.ag!.cd = 100;
    run(s, 1);
    expect(s.ag!.cd).toBeLessThanOrEqual(6);
    s.ag!.gm!.c.drumOn = 1;
    const e = foe(s, 30);
    A.shoot(s, A.pos(s), e, { m: 1, k: 'arrow' }, []);
    expect(s.ag!.sh[s.ag!.sh.length - 1].m).toBe(2);
    const v = game({ drum: 1 }, { drum: 6 }, true);
    foe(v, 30);
    run(v, 60);
    expect(v.ag!.gm!.c.beat).toBeGreaterThanOrEqual(8);
  });

  it('swap: the strongest and the weakest swap HP %; bosses never', () => {
    const s = game({ swap: 0.000001 }, { swap: 5 });
    const big = foe(s, 20, { hp: 1e9, maxHp: 1e9 });
    const small = foe(s, 21, { hp: 10, maxHp: 100 });
    const boss = foe(s, 22, { tier: 'boss', hp: 5e9, maxHp: 1e10 });
    run(s, A.secs(5) + 1);
    expect(big.hp / big.maxHp).toBeLessThan(0.11);
    expect(small.hp / small.maxHp).toBeGreaterThan(0.9);
    expect(boss.hp).toBe(5e9);
  });

  it('chaos: one big block a round from the seed, removed the next round', () => {
    const s = game({ chaos: 2 });
    s.round = 31;
    augRound(s, []);
    const [id, v] = s.ag!.gm!.chaos!;
    expect(CHAOS).toContain(id);
    expect(s.ag!.st[id]).toBeCloseTo(v);
    const t = game({ chaos: 2 });
    t.round = 31;
    augRound(t, []);
    expect(t.ag!.gm!.chaos![0]).toBe(id);
    const seen = new Set<string>();
    for (let r = 32; r < 60; r++) {
      s.round = r;
      augRound(s, []);
      seen.add(s.ag!.gm!.chaos![0]);
      expect(CHAOS.filter((b) => s.ag!.st[b]).length).toBe(1);
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it('mirror: a mirrored archer across the map shoots the same targets', () => {
    const s = game({ mirror: 0.5 }, {}, true);
    foe(s, 30);
    const ev = run(s, 1);
    const shots = ev.filter((x) => x.e === 'shot') as { x0: number; y0: number }[];
    expect(shots.length).toBe(2);
    const geo = geoOf(s);
    const p = A.pos(s);
    expect(shots[1].x0).toBeCloseTo(geo.width - p.x);
    expect(s.ag!.sh.some((x) => x.k === 'mirror' && x.m === 0.5)).toBe(true);
  });

  it('moon: once a boss round, a moon falls on the boss area after 3 s', () => {
    const s = game({ moon: 2 });
    const boss = foe(s, 20, { tier: 'boss' });
    const near = foe(s, 21);
    const far = foe(s, 40);
    const ev = run(s, A.secs(GIM.moon.delay) + 2);
    expect(fx(ev, 'moonWarn')).toBe(1);
    expect(fx(ev, 'moon')).toBe(1);
    expect(lost(boss)).toBeGreaterThan(0);
    expect(lost(near)).toBeGreaterThan(0);
    expect(lost(far)).toBe(0);
    expect(fx(run(s, 200), 'moon')).toBe(0);
  });

  it('streak: quick kills build a streak that adds arrows; it fades after 1 s', () => {
    const s = game({ streak: 1 }, {}, true);
    for (let i = 0; i < 3; i++) hit(s, foe(s, 20, { hp: 1, maxHp: 1 }));
    expect(s.ag!.gm!.c.streak).toBe(3);
    foe(s, 30);
    foe(s, 31);
    const ev = run(s, 1);
    expect(ev.filter((x) => x.e === 'shot').length).toBe(1 + 3);
    s.ag!.cd = 1e9;
    run(s, A.secs(1) + 2);
    expect(s.ag!.gm!.c.streak).toBe(0);
  });

  it('inverse: fewer enemies, bigger arrows', () => {
    const few = game({ inverse: 1 });
    const many = game({ inverse: 1 });
    const a = foe(few, 20);
    const b = foe(many, 20);
    for (let i = 0; i < 40; i++) foe(many, 25);
    hit(few, a);
    hit(many, b);
    expect(lost(a) / lost(b)).toBeGreaterThan(1.9);
  });
});

describe('wish / gambler', () => {
  it('wish: picking it allows one augWish of any card not picked yet', () => {
    const s = game({});
    const w = fake('test-wish', 'wish');
    s.ag!.off = { c: [w.id], at: s.tick, n: 0 };
    augCommand(s, { t: 'augPick', i: 0 } as never, []);
    expect(s.ag!.q.wish).toBe(1);
    const want = AUG_CARDS.find((c) => c.r === 'prism')!;
    augCommand(s, { t: 'augWish', card: 'nope' } as never, []);
    expect(s.ag!.q.wish).toBe(1);
    augCommand(s, { t: 'augWish', card: want.id } as never, []);
    expect(s.ag!.cards).toContain(want.id);
    expect(s.ag!.q.wish).toBe(0);
    const other = AUG_CARDS.find((c) => c.r === 'gold')!;
    augCommand(s, { t: 'augWish', card: other.id } as never, []);
    expect(s.ag!.cards).not.toContain(other.id);
    delete AUG_CARD[w.id];
  });

  it('gambler: the next offer is skipped (not counted as a skip), then 2 prisms are added', () => {
    const s = game({});
    const g = fake('test-gamble', 'gambler');
    s.ag!.off = { c: [g.id], at: s.tick, n: 0 };
    s.ag!.owed = 0;
    augCommand(s, { t: 'augPick', i: 0 } as never, []);
    expect(s.ag!.cards.length).toBe(1);
    expect(s.ag!.q.gamble).toBe(1);
    const ev: SimEvent[] = [];
    s.round = 31;
    augRound(s, ev); // (round 31 brings an offer: skipped)
    expect(s.ag!.off).toBeUndefined();
    expect(s.ag!.q.gamble).toBe(0);
    expect(s.ag!.q.skips ?? 0).toBe(0);
    expect(s.ag!.cards.length).toBe(3);
    expect(s.ag!.cards.slice(1).every((id) => AUG_CARD[id].r === 'prism')).toBe(true);
    delete AUG_CARD[g.id];
  });
});

describe('determinism', () => {
  it('the same commands -> the same hash, with every gimmick on', () => {
    const play = () => {
      const s = createSim(11, 'solo', false, false, true);
      step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
      Object.assign(s.ag!.st, { rift: 0.5, convert: 0.5, kongming: 0.5, rewind: 2, warp: 0.1, gravity: 0.5, musou: 0.5, titan: 0.05, turret: 0.5, tame: 1, constellation: 1, drum: 1, swap: 1, chaos: 2, mirror: 0.3, moon: 2, streak: 0.1, inverse: 0.5 });
      Object.assign(s.ag!.sn, { convert: 6, kongming: 2, warp: 4, gravity: 6, musou: 4, turret: 4, drum: 8, swap: 6 });
      for (let i = 0; i < 2500; i++) step(s, s.ag!.off && i % 50 === 0 ? [{ t: 'augPick', seat: 1, i: 0 } as never] : []);
      return hashState(s);
    };
    expect(play()).toBe(play());
  });
});

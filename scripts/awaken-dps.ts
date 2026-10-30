// 무기 각성 design: each general's DPS gain from awakening (attack stat + the awakened skill), measured on the
// dummy wave of scripts/dummy-tiers.ts (the general alone on each cell he may stand on, a steady stream of enemies
// of every category; 20000 and 200000 HP, averaged). The awakened skill is not in the game: this script plays it on
// top of the real sim, from his own attacks ('shot' events), with the shared mechanics of scripts/awaken-data.ts.
//
//   own      = the skill's extra damage on the dummy, his normal attacks included (armor break, slow: more time in range)
//   team     = what his slow / knockback / armor break gives 3 allies of his tier (tier-average damage each), in the
//              same proportion as it gave him
//   aura     = aura x uptime x 3 allies of his tier (tier-average damage)
//   skill %  = (own + team + aura) / his damage;  total % = (1 + stat) x (1 + skill %) - 1
//
//   npx tsx scripts/awaken-dps.ts [--tune target=0.2] [--cells 3]   (writes scripts/awaken-result.json)
import { writeFileSync } from 'node:fs';
import { CATEGORIES, GENERALS } from '../config/balance';
import { applyControl, canStandOn, cellPos, createSim, GEO, getDef, pointAt, step, TPS, unitArea, unitRangeOf, type Enemy, type Unit } from '../src/sim';
import { AWAKEN, type Awaken, type Fx } from './awaken-data';

const argv = process.argv.slice(2);
const opt = (k: string, d: number) => (argv.includes(`--${k}`) ? Number(argv[argv.indexOf(`--${k}`) + 1]) : d);
const TUNE = argv.includes('--tune');
const TARGET = opt('target', 0.2);
const CELLS = opt('cells', 3);
const SECONDS = 40;
const HPS_BY: Record<string, number[]> = { rare: [200000, 2000000], legend: [200000, 2000000], ancient: [2000000, 20000000] }; // (throughput: the wave does not all die, so extra damage is not just an earlier kill)
let HPS = HPS_BY.rare;
const ALLIES = 3;
export const STAT: Record<string, number> = { rare: 0.3, legend: 0.25, ancient: 0.25 };

type Run = { his: number; inj: number; attacks: number; x: number };

function cellsOf(name: string): number[] {
  const all: number[] = [];
  for (let c = 0; c < GEO.cellCount; c++) if (canStandOn(getDef(`g:${name}`), c)) all.push(c);
  if (all.length <= CELLS) return all;
  return [...Array(CELLS)].map((_, i) => all[Math.floor(((i + 0.5) * all.length) / CELLS)]);
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function damageMult(e: Enemy): number {
  let m = 1;
  if ((e.armorDownTicks ?? 0) > 0) m *= 1 + (e.armorDown ?? 0);
  if ((e.vulnTicks ?? 0) > 0) m *= 1 + (e.vuln ?? 0);
  return m;
}

/** One dummy run: 'base' (no skill), 'ctrl' (only the skill's slow / knockback / armor break), 'full'. */
function run(name: string, cell: number, hp: number, aw: Awaken | null, mode: 'base' | 'ctrl' | 'full', x: number): Run {
  const s = createSim(3);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  const u: Unit = { id: s.nextId++, team: 0, def: `g:${name}`, cell, slot: -1, cooldown: 0, born: s.round };
  s.units.push(u);
  const me = cellPos(GEO, 0, cell);
  const area = unitArea(u);
  const range = unitRangeOf(s, u);
  let k = 0;
  let attacks = 0;
  let inj = 0;
  let xSum = 0;
  let xN = 0;
  let nextT = aw?.trig.t ? Math.round(aw.trig.t * TPS) : -1;
  const burns = new Map<number, { left: number; perTick: number }>();
  const fx: Fx | null = aw && mode !== 'base' ? aw.fx : null;
  const dmgOn = mode === 'full';
  const alive = (e: Enemy) => e.hp > 0 && s.enemies.includes(e);
  const hurt = (e: Enemy, amt: number) => {
    if (!alive(e)) return;
    const d = Math.max(1, Math.round(amt * damageMult(e)));
    const dealt = Math.min(d, e.hp);
    e.hp -= d;
    inj += dealt;
    if (e.hp <= 0) s.enemies = s.enemies.filter((o) => o !== e);
  };
  const near = (p: { x: number; y: number }, r: number) => s.enemies.filter((e) => e.hp > 0 && e.area === area && dist(e, p) <= r);

  const fire = (t: Enemy) => {
    if (!fx) return;
    const hit = new Set<Enemy>();
    const dmg: [Enemy, number][] = [];
    if (fx.area) for (const e of near(t, fx.area.r)) (hit.add(e), dmg.push([e, fx.area.mult]));
    if (fx.line) {
      const L = Math.max(0.01, dist(me, t));
      const dx = (t.x - me.x) / L;
      const dy = (t.y - me.y) / L;
      for (const e of s.enemies) {
        if (e.hp <= 0 || e.area !== area) continue;
        const along = (e.x - me.x) * dx + (e.y - me.y) * dy;
        const off = Math.abs((e.x - me.x) * dy - (e.y - me.y) * dx);
        if (along >= 0 && along <= L + fx.line.len && off <= fx.line.w) (hit.add(e), dmg.push([e, fx.line.mult]));
      }
    }
    if (fx.chain) {
      let cur = t;
      const got = new Set<Enemy>([t]);
      dmg.push([t, fx.chain.mult]);
      hit.add(t);
      for (let i = 1; i <= fx.chain.n; i++) {
        const nx = near(cur, fx.chain.jump).filter((e) => !got.has(e)).sort((a, b) => dist(a, cur) - dist(b, cur))[0];
        if (!nx) break;
        got.add(nx);
        hit.add(nx);
        dmg.push([nx, fx.chain.mult * fx.chain.decay ** i]);
        cur = nx;
      }
    }
    if (fx.multi) {
      hit.add(t);
      for (let i = 0; i < fx.multi.hits; i++) dmg.push([t, fx.multi.mult]);
    }
    if (!hit.size) hit.add(t);
    const zone = (r?: number) => (r ? new Set(near(t, r)) : hit);
    // control first (the break counts for the skill's own hits too), then damage, burn, execute
    if (fx.brk) for (const e of zone(fx.brk.r)) if (alive(e) && (e.vuln ?? 0) <= fx.brk.pct) ((e.vuln = fx.brk.pct), (e.vulnTicks = Math.round(fx.brk.sec * TPS)));
    if (fx.slow) for (const e of zone(fx.slow.r)) if (alive(e)) applyControl(e, fx.slow.pct, Math.round(fx.slow.sec * TPS), []);
    if (dmgOn) for (const [e, m] of dmg) hurt(e, m * x);
    if (dmgOn && fx.burn) for (const e of hit) if (alive(e)) burns.set(e.id, { left: Math.round(fx.burn.sec * TPS), perTick: (fx.burn.dps * x) / TPS });
    if (dmgOn && fx.exec) for (const e of hit) if (alive(e) && e.tier !== 'boss' && e.hp < e.maxHp * fx.exec.below) hurt(e, e.hp / damageMult(e) + 1);
    if (fx.knock)
      for (const e of hit) {
        if (!alive(e)) continue;
        const back = Math.max(0, e.dist - fx.knock.tiles);
        const p = pointAt(GEO.paths[e.side], back);
        if (p.area !== e.area) continue;
        e.dist = back;
        e.x = p.x;
        e.y = p.y;
      }
  };

  for (let tick = 0; tick < SECONDS * TPS; tick++) {
    if (tick % 12 === 0) {
      const p = pointAt(GEO.paths[0], 0);
      s.enemies.push({ id: s.nextId++, side: 0, tier: 'normal', category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 });
    }
    s.advanceAt = -1; // (the dummy round never ends: no real wave comes when the field is empty)
    s.roundTick = 400;
    const ev = step(s, []);
    s.castleHp = 1e9;
    s.phase = 'running';
    let shot: number | null = null;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.e === 'shot' && e.unit === u.id) {
        if (shot === null) {
          shot = e.enemy;
          // his normal hit: the first damage after the shot
          for (let j = i + 1; j < ev.length; j++) {
            const d = ev[j];
            if (d.e === 'dmg') {
              xSum += d.amount;
              xN++;
              break;
            }
            if (d.e === 'shot' && d.unit !== u.id) break;
          }
        }
      }
    }
    if (shot !== null) {
      attacks++;
      if (aw?.trig.n && attacks % aw.trig.n === 0) {
        const t = s.enemies.find((e) => e.id === shot) ?? near(me, range + 1).sort((a, b) => b.dist - a.dist)[0];
        if (t) fire(t);
      }
    }
    if (nextT >= 0 && tick >= nextT) {
      const inRange = near(me, range);
      if (inRange.length) {
        const best = inRange.map((e) => ({ e, n: near(e, 1.2).length })).sort((a, b) => b.n - a.n || b.e.dist - a.e.dist)[0].e;
        fire(best);
        nextT = tick + Math.round(aw!.trig.t! * TPS);
      }
    }
    for (const [id, b] of burns) {
      const e = s.enemies.find((o) => o.id === id);
      if (!e || b.left-- <= 0) {
        burns.delete(id);
        continue;
      }
      hurt(e, b.perTick);
    }
  }
  return { his: s.dmg.total[0] + inj, inj, attacks, x: xN ? xSum / xN : 0 };
}

type Base = { name: string; tier: string; cells: number[]; base: Map<string, Run>; ctrl: Map<string, Run>; d: number; atkPerSec: number };

function evalSkill(b: Base, aw: Awaken, tierAvg: number) {
  let own = 0;
  let team = 0;
  let n = 0;
  for (const c of b.cells)
    for (const hp of HPS) {
      const key = `${c}:${hp}`;
      const r0 = b.base.get(key)!;
      if (r0.his <= 0) continue; // (a cell out of his reach of this road)
      n++;
      const full = run(b.name, c, hp, aw, 'full', r0.x);
      let ctrl = b.ctrl.get(key);
      if (!ctrl) b.ctrl.set(key, (ctrl = run(b.name, c, hp, aw, 'ctrl', r0.x)));
      own += (full.his - r0.his) / r0.his;
      team += Math.max(0, (ctrl.his - r0.his) / r0.his);
    }
  own /= n;
  team = ((team / n) * ALLIES * tierAvg) / b.d;
  let aura = 0;
  const a = aw.fx.aura;
  if (a) {
    const period = aw.trig.t ?? (aw.trig.n ?? 1) / Math.max(0.01, b.atkPerSec);
    aura = ((a.atk ?? a.haste ?? 0) * Math.min(1, a.sec / period) * ALLIES * tierAvg) / b.d;
  }
  const skill = own + team + aura;
  const stat = STAT[b.tier];
  return { own, team, aura, skill, stat, total: (1 + stat) * (1 + skill) - 1 };
}

// ---- a tune scales the skill's damage; its slow / knockback / armor break stay as designed. A skill without damage
// (support): the strength of its aura / armor break / slow (capped)
function scaled(fx: Fx, k: number): Fx {
  const f: Fx = JSON.parse(JSON.stringify(fx));
  if (f.area || f.line || f.chain || f.multi || f.burn) {
    if (f.area) f.area.mult *= k;
    if (f.line) f.line.mult *= k;
    if (f.chain) f.chain.mult *= k;
    if (f.multi) f.multi.mult *= k;
    if (f.burn) f.burn.dps *= k;
    return f;
  }
  if (f.aura?.atk) f.aura.atk = Math.min(0.4, f.aura.atk * k);
  if (f.aura?.haste) f.aura.haste = Math.min(0.4, f.aura.haste * k);
  if (f.brk) f.brk.pct = Math.min(0.4, f.brk.pct * k);
  if (f.slow) f.slow.pct = Math.min(0.6, f.slow.pct * k);
  return f;
}
const r1 = (v: number, q: number) => Math.round(v / q) * q;
function rounded(fx: Fx): Fx {
  const f: Fx = JSON.parse(JSON.stringify(fx));
  if (f.area) f.area.mult = r1(f.area.mult, 0.1);
  if (f.line) f.line.mult = r1(f.line.mult, 0.1);
  if (f.chain) f.chain.mult = r1(f.chain.mult, 0.1);
  if (f.multi) f.multi.mult = r1(f.multi.mult, 0.05);
  if (f.burn) f.burn.dps = r1(f.burn.dps, 0.05);
  if (f.aura?.atk) f.aura.atk = r1(f.aura.atk, 0.01);
  if (f.aura?.haste) f.aura.haste = r1(f.aura.haste, 0.01);
  if (f.brk) f.brk.pct = r1(f.brk.pct, 0.01);
  if (f.slow) f.slow.pct = r1(f.slow.pct, 0.01);
  if (f.knock) f.knock.tiles = r1(f.knock.tiles, 0.05);
  return JSON.parse(JSON.stringify(f, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
}

// ---- base runs (and each tier's average damage)
const bases: Base[] = [];
const tierOf = new Map<string, string>();
for (const tier of ['rare', 'legend', 'ancient'] as const)
  for (const g of GENERALS[tier]) {
    tierOf.set(g.id, tier);
    HPS = HPS_BY[tier];
    const cells = cellsOf(g.name);
    const base = new Map<string, Run>();
    let d = 0;
    let atk = 0;
    for (const c of cells)
      for (const hp of HPS) {
        const r = run(g.name, c, hp, null, 'base', 0);
        base.set(`${c}:${hp}`, r);
        d += r.his;
        atk += r.attacks;
      }
    const n = cells.length * HPS.length;
    bases.push({ name: g.name, tier, cells, base, ctrl: new Map(), d: d / n, atkPerSec: atk / n / SECONDS });
  }
const tierAvg: Record<string, number> = {};
for (const t of ['rare', 'legend', 'ancient']) {
  const l = bases.filter((b) => b.tier === t);
  tierAvg[t] = l.reduce((a, b) => a + b.d, 0) / l.length;
}

const out: Record<string, unknown>[] = [];
for (const aw0 of AWAKEN) {
  const g = Object.values(GENERALS).flat().find((x) => x.id === aw0.id)!;
  const b = bases.find((x) => x.name === g.name)!;
  HPS = HPS_BY[b.tier];
  let aw = aw0;
  let k = 1;
  if (TUNE && (!process.env.ONLY || process.env.ONLY.split(',').includes(aw0.id))) {
    // bisection on the knob: skill % = TARGET (the scale only changes damage or the strength of one effect)
    let lo = 0.05;
    let hi = 6;
    for (let i = 0; i < 9; i++) {
      const mid = Math.sqrt(lo * hi);
      b.ctrl.clear();
      const v = evalSkill(b, { ...aw0, fx: scaled(aw0.fx, mid) }, tierAvg[b.tier]).skill;
      if (v < TARGET) lo = mid;
      else hi = mid;
    }
    k = Math.sqrt(lo * hi);
    aw = { ...aw0, fx: rounded(scaled(aw0.fx, k)) };
    b.ctrl.clear();
  }
  const r = evalSkill(b, aw, tierAvg[b.tier]);
  out.push({ id: aw.id, name: g.name, tier: b.tier, fx: aw.fx, trig: aw.trig, k, d: Math.round(b.d), atkPerSec: b.atkPerSec, ...r });
  console.log(`${b.tier.padEnd(7)} ${g.name.padEnd(4)} skill ${(r.skill * 100).toFixed(0).padStart(4)}% (own ${(r.own * 100).toFixed(0)} team ${(r.team * 100).toFixed(0)} aura ${(r.aura * 100).toFixed(0)}) total ${(r.total * 100).toFixed(0)}%${TUNE ? ` k ${k.toFixed(2)}` : ''}`);
}
writeFileSync(new URL('./awaken-result.json', import.meta.url), JSON.stringify({ tierAvg, target: TUNE ? TARGET : null, rows: out }, null, 1));

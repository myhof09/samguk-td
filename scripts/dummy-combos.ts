// 조합 (BALANCE.combos) against a dummy wave: every member on one field (the first legal cells), a steady stream of
// enemies of every category; each member's damage with the 조합 on vs the same field with every 조합 off
// (COMBO_TEST.off). Target: a 4-member 조합 ~+15-20% per member, a 3-member one ~+10% of the three's damage.
//   npx tsx scripts/dummy-combos.ts [seconds=80] [hp=200000,2000000]   (HP levels averaged: kills cap at low HP)

import { BALANCE, CATEGORIES, GENERALS } from '../config/balance';
import { canStandOn, COMBO_TEST, createSim, GEO, getDef, pointAt, step, TPS, type Enemy } from '../src/sim';

const seconds = Number(process.argv[2] ?? 80);
const hps = (process.argv[3] ?? '200000,2000000').split(',').map(Number);
const NAME = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));

function run(members: readonly string[], hp: number, off: boolean, only?: string): Record<string, number> {
  COMBO_TEST.off = off;
  COMBO_TEST.only = only;
  const s = createSim(3);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  const used = new Set<number>();
  for (const m of members) {
    const def = getDef(`g:${NAME[m]}`);
    let cell = 0;
    while (cell < GEO.cellCount && (used.has(cell) || !canStandOn(def, cell))) cell++;
    used.add(cell);
    s.units.push({ id: s.nextId++, team: 0, def: `g:${NAME[m]}`, cell, slot: -1, cooldown: 0, born: s.round });
  }
  let k = 0;
  for (let t = 0; t < seconds * TPS; t++) {
    if (t % 12 === 0) {
      const p = pointAt(GEO.paths[0], 0);
      const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 };
      s.enemies.push(e);
    }
    step(s, []);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  COMBO_TEST.off = false;
  COMBO_TEST.only = undefined;
  return Object.fromEntries(members.map((m) => [m, s.dmg.byDef[0][`g:${NAME[m]}`] ?? 0]));
}

const pct = (a: number, b: number) => `${b ? (((a / b) - 1) * 100).toFixed(0) : '-'}%`.padStart(5);
for (const [id, c] of Object.entries(BALANCE.combos)) {
  const on: Record<string, number> = {};
  const off: Record<string, number> = {};
  for (const hp of hps) {
    const a = run(c.members, hp, false);
    const b = run(c.members, hp, true);
    for (const m of c.members) {
      on[m] = (on[m] ?? 0) + a[m] / hps.length;
      off[m] = (off[m] ?? 0) + b[m] / hps.length;
    }
  }
  const sum = (r: Record<string, number>) => c.members.reduce((x, m) => x + r[m], 0);
  const per = c.members.map((m) => `${NAME[m]} ${pct(on[m], off[m])}`).join('  ');
  console.log(`${c.name.padEnd(10)} ${id.padEnd(9)} all ${pct(sum(on), sum(off))} | own ${per}`);
  // 4-member: each member's effect alone, the whole field's gain as a share of that member's own damage
  if (c.members.length === 4) {
    const worth = c.members.map((m) => {
      let gain = 0;
      for (const hp of hps) {
        const a = run(c.members, hp, false, `${id}.${m}`);
        const b = run(c.members, hp, true);
        gain += c.members.reduce((x, k) => x + a[k] - b[k], 0) / hps.length;
      }
      return `${NAME[m]} ${((gain / off[m]) * 100).toFixed(0).padStart(4)}%`;
    });
    console.log(`${''.padEnd(21)}  each effect alone, worth (field gain / his damage): ${worth.join('  ')}`);
  }
}

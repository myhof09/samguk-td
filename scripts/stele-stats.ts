// 광개토대왕릉비 (config/mythic.ts MYTH.stele) in a real game: smart-bot 1인 games played to round r, then a mythic
// 광개토대왕 put on the field for `span` rounds: fires per minute, the gap between them, enemies hit / held per stele,
// the hold time, his damage share. npx tsx scripts/stele-stats.ts [--r 50,80,110] [--seeds 10] [--span 3]
import { BALANCE, GENERALS } from '../config/balance';
import { MYTH } from '../config/mythic';
import { canStandOn, createSim, geoOf, getDef, smartBotCommand, step, TPS, type SimState } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
const GW = GENERALS.ancient.find((g) => g.id === 'gwanggaeto')!.name;

function toRound(seed: number, r: number): SimState {
  const s = createSim(seed, 'solo');
  while (s.round < r) {
    const c = s.tick % 5 === 0 ? smartBotCommand(s, 0, 1) : undefined;
    step(s, c ? [c] : []);
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  return s;
}

for (const r of arg('--r', '50,80,110').split(',').map(Number)) {
  const gaps: number[] = [], hits: number[] = [], held: number[] = [], share: number[] = [], perMin: number[] = [];
  for (let seed = 1; seed <= Number(arg('--seeds', '10')); seed++) {
    const s = toRound(seed, r - 1);
    const geo = geoOf(s);
    const def = getDef(`g:${GW}`);
    const fits = [...Array(geo.cellCount).keys()].filter((c) => canStandOn(def, c, geo));
    const weakest = s.units.filter((u) => u.team === 0 && fits.includes(u.cell)).sort((x, y) => getDef(x.def).tier - getDef(y.def).tier)[0];
    const cell = weakest ? weakest.cell : fits.find((c) => !s.units.some((u) => u.cell === c))!;
    s.units = s.units.filter((u) => u !== weakest);
    const me = { id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: s.round, myth: 1 as const };
    s.units.push(me);
    const t0 = s.tick, d0 = s.dmg.total[0], o0 = s.dmg.byDef[0][def.key] ?? 0;
    let last = -1, maxHeld = 0, fires = 0, running = 0;
    const stop = r - 1 + Number(arg('--span', '3'));
    while (s.round < stop && s.phase !== 'won') {
      const c = s.tick % 5 === 0 ? smartBotCommand(s, 0, 1) : undefined;
      const ev = step(s, c ? [c] : []);
      if (s.enemies.length) running++;
      for (const e of ev) {
        if (e.e !== 'mythSkill' || e.id !== 'gwanggaeto') continue;
        if (e.n === 1) {
          fires++;
          if (last >= 0) gaps.push((s.tick - last) / TPS);
          last = s.tick;
        }
        if (e.n === 2) hits.push(s.enemies.filter((x) => (x.x - e.x) ** 2 + (x.y - e.y) ** 2 <= MYTH.stele.r ** 2).length);
      }
      const st = s.my?.stele?.find((t) => t.landed && t.dist >= 0);
      if (st) maxHeld = Math.max(maxHeld, s.enemies.filter((x) => x.side === st.side && st.dist - x.dist >= 0 && st.dist - x.dist < 0.4).length);
      else if (maxHeld) ((held.push(maxHeld)), (maxHeld = 0));
      s.castleHp = BALANCE.castle.hp;
      if ((s.phase as string) === 'lost') s.phase = 'running';
    }
    void t0;
    share.push(((s.dmg.byDef[0][def.key] ?? 0) - o0) / Math.max(1, s.dmg.total[0] - d0));
    perMin.push((fires / Math.max(1, running / TPS)) * 60);
  }
  const g = [...gaps].sort((x, y) => x - y);
  console.log(`round ${r}: a stele every ${mean(gaps).toFixed(1)}s while enemies are out (median ${g[g.length >> 1]?.toFixed(1)}s, ${mean(perMin).toFixed(1)}/min) | enemies in the impact ${mean(hits).toFixed(1)} | held at once (max per stele) ${mean(held).toFixed(1)} | his share of the field's damage ${(mean(share) * 100).toFixed(1)}%`);
}

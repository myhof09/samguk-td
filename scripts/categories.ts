// Category balance (sword / spear / cavalry / bow / strategist), all local in Node.
//   npm run balance-report            stats table + mono + mixed + matchup tests
//   npm run tune-categories           adjust BALANCE.units.categoryMult until the goals are met,
//                                     write it into config/balance.ts, then print the report
// Options: --games 2000
// Goals: mono tests (bots keeping ONE category) reach average rounds within ±10% of each other;
// mixed greedy bots: each category deals 20% ±5% of all damage.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BALANCE, CATEGORIES, TIERS, type Category } from '../config/balance';
import { CENTER_BASE, createSim, enemyMaxHp, GEO, soldierKey, step, TPS, type Enemy } from '../src/sim';
import { runGames, type GameResult, type Overrides } from './simlib';

const a = process.argv.slice(2);
const games = a.indexOf('--games') >= 0 ? Number(a[a.indexOf('--games') + 1]) : 2000;
const mode = a.includes('--tune') ? 'tune' : 'report';
const SHARE_TOL = 0.05;
const MONO_TOL = 0.1;
const MAX_ITER = 10;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const KO: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기병', bow: '궁', strategist: '책략' };

// ---------------------------------------------------------------- 1) stats table

export function statsTable(mult: Record<Category, number>): string {
  const lines = ['| 병종 | 사거리 | 공격/초 | 범위·특수 | ' + TIERS.map((t) => `${t} 타격 / 단일 DPS`).join(' | ') + ' |'];
  lines.push('|' + ' --- |'.repeat(4 + TIERS.length));
  for (const c of CATEGORIES) {
    const r = BALANCE.units.byCategory[c];
    const special = [
      r.melee ? '근접(길 옆만)' : '어디든',
      r.pierce ? `관통 ${r.pierce}` : '',
      r.splash ? `범위 ${r.splash}칸` : '',
      r.slow ? `감속 ${r.slow * 100}% ${BALANCE.units.strategistSlowTicks / TPS}s` : '',
      c === 'strategist' ? `방어 깎기 ${BALANCE.units.armorDownByTier.map((x) => x * 100).join('/')}%` : '',
    ].filter(Boolean);
    const cells = TIERS.map((_, t) => {
      const hit = BALANCE.units.attackByTier[t] * r.dpsRatio * r.cooldown * mult[c];
      return `${hit.toFixed(0)} / ${(hit / r.cooldown).toFixed(0)}`;
    });
    lines.push(`| ${KO[c]} | ${r.range} | ${(1 / r.cooldown).toFixed(2)} | ${special.join(', ')} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- 2) simulator tests

async function mono(over: Overrides) {
  const out = {} as Record<Category, { clear: number; round: number }>;
  for (const c of CATEGORIES) {
    const r = await runGames(games, 1, undefined, undefined, { only: c }, over);
    out[c] = { clear: r.filter((x) => x.won).length / r.length, round: r.reduce((s, x) => s + x.round, 0) / r.length };
  }
  return out;
}

function shares(results: GameResult[]) {
  const dmg = new Array(CATEGORIES.length).fill(0);
  for (const r of results) r.dmgByCat.forEach((d, i) => (dmg[i] += d));
  const total = dmg.reduce((x, y) => x + y, 0) || 1;
  const wins = results.filter((r) => r.won);
  const fieldShare = (rs: GameResult[]) => {
    const f = new Array(CATEGORIES.length).fill(0);
    for (const r of rs) r.fieldByCat.forEach((n, i) => (f[i] += n));
    const t = f.reduce((x, y) => x + y, 0) || 1;
    return f.map((n) => n / t);
  };
  return { dmg: dmg.map((d) => d / total), winField: fieldShare(wins), allField: fieldShare(results), clear: wins.length / results.length };
}

// ---------------------------------------------------------------- 3) counter check

/** Seconds for 8 elite units of `att` (road-side cells of zone A) to kill 16 enemies of `enemy`. */
export function clearTime(att: Category, enemy: Category, mult: Record<Category, number>): { sec: number; leaked: number } {
  const saved = { ...BALANCE.units.categoryMult };
  Object.assign(BALANCE.units.categoryMult, mult);
  const s = createSim(1);
  s.phase = 'running';
  s.round = BALANCE.rounds.total; // no more waves; the scenario is all there is
  s.wave = [];
  [0, 1, 2, 3, 4, 5, 6, 13].forEach((cell) => s.units.push({ id: s.nextId++, team: 0, def: soldierKey(att, 2), cell, slot: -1, cooldown: 0 }));
  const hp = enemyMaxHp(12, 'normal');
  const start = GEO.paths[0].points[0];
  for (let i = 0; i < 16; i++) {
    const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: enemy, faction: 0, hp, maxHp: hp, dist: -0.7 * i, x: start.x, y: start.y, area: 0, slowTicks: 0, slow: 0 };
    s.enemies.push(e);
  }
  const ids = new Set(s.enemies.map((e) => e.id));
  let leaked = 0;
  while (s.enemies.some((e) => ids.has(e.id)) && s.tick < 120 * TPS) {
    step(s);
    for (const e of s.enemies) if (ids.has(e.id) && e.area !== 0 && e.dist > 5) (ids.delete(e.id), leaked++); // escaped loop A
  }
  Object.assign(BALANCE.units.categoryMult, saved);
  void CENTER_BASE;
  return { sec: s.tick / TPS, leaked };
}

function matchupTable(mult: Record<Category, number>): string {
  const lines = ['| 공격 \\ 적 | ' + CATEGORIES.map((c) => KO[c]).join(' | ') + ' |', '|' + ' --- |'.repeat(CATEGORIES.length + 1)];
  let ok = true;
  for (const att of CATEGORIES) {
    const row = CATEGORIES.map((en) => {
      const r = clearTime(att, en, mult);
      return { en, ...r };
    });
    const neutral = row.find((r) => r.en === att)!;
    const counterTarget = CATEGORIES[(CATEGORIES.indexOf(att) + 1) % CATEGORIES.length];
    const counter = row.find((r) => r.en === counterTarget)!;
    if (!(counter.sec < neutral.sec * 0.9 || counter.leaked < neutral.leaked)) ok = false;
    lines.push(`| ${KO[att]} | ` + row.map((r) => `${r.sec.toFixed(1)}s${r.leaked ? ` (${r.leaked}명 놓침)` : ''}${r.en === counterTarget ? ' ▲▲' : ''}`).join(' | ') + ' |');
  }
  lines.push(ok ? '\n상성 확인: 모든 병종이 ▲▲ 상대를 같은 병종보다 빨리(또는 덜 놓치고) 처리' : '\n상성 확인 실패: 일부 ▲▲ 상대가 같은 병종보다 느림');
  return lines.join('\n');
}

// ---------------------------------------------------------------- report / tune

async function evaluate(mult: Record<Category, number>) {
  const over: Overrides = { categoryMult: mult };
  const m = await mono(over);
  const mixed = shares(await runGames(games, 1, undefined, undefined, {}, over));
  const meanRound = CATEGORIES.reduce((s, c) => s + m[c].round, 0) / CATEGORIES.length;
  const monoDev = Math.max(...CATEGORIES.map((c) => Math.abs(m[c].round / meanRound - 1)));
  const shareDev = Math.max(...mixed.dmg.map((x) => Math.abs(x - 0.2)));
  return { m, mixed, meanRound, monoDev, shareDev };
}

function printEval(e: Awaited<ReturnType<typeof evaluate>>, mult: Record<Category, number>) {
  console.log(`multipliers: ${CATEGORIES.map((c) => `${c} ${mult[c].toFixed(3)}`).join(', ')}`);
  console.log(`mono (${games} games each, enemy hp x${BALANCE.enemies.hpMult}): ` + CATEGORIES.map((c) => `${KO[c]} 클리어 ${pct(e.m[c].clear)} 평균 R${e.m[c].round.toFixed(1)}`).join(' · '));
  console.log(`  mono spread: ${pct(e.monoDev)} of the mean (goal ≤ ${MONO_TOL * 100}%)`);
  console.log(`mixed (${games} games, clear ${pct(e.mixed.clear)}): damage share ` + CATEGORIES.map((c, i) => `${KO[c]} ${pct(e.mixed.dmg[i])}`).join(' · '));
  console.log(`  share spread: ±${pct(e.shareDev)} (goal ≤ ±${SHARE_TOL * 100}%)`);
  console.log('  field units by category — winning games: ' + CATEGORIES.map((c, i) => `${KO[c]} ${pct(e.mixed.winField[i])}`).join(' · '));
  console.log('                           all games:     ' + CATEGORIES.map((c, i) => `${KO[c]} ${pct(e.mixed.allField[i])}`).join(' · '));
}

function writeMult(mult: Record<Category, number>) {
  const cfg = fileURLToPath(new URL('../config/balance.ts', import.meta.url));
  const src = readFileSync(cfg, 'utf8');
  const re = /categoryMult: \{[^}]*\}/;
  if (!re.test(src)) throw new Error('categoryMult not found in config/balance.ts');
  const body = CATEGORIES.map((c) => `${c}: ${mult[c].toFixed(3)}`).join(', ');
  writeFileSync(cfg, src.replace(re, `categoryMult: { ${body} }`));
}

const mult = { ...BALANCE.units.categoryMult };
if (mode === 'tune') {
  for (let it = 1; it <= MAX_ITER; it++) {
    const t0 = performance.now();
    const e = await evaluate(mult);
    console.log(`\n--- iteration ${it} (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
    printEval(e, mult);
    if (e.monoDev <= MONO_TOL && e.shareDev <= SHARE_TOL) {
      console.log('goals met');
      break;
    }
    // weaker categories (low damage share, low mono round) get more damage; geometric mean stays 1
    for (const [i, c] of CATEGORIES.entries()) {
      const f = Math.pow(0.2 / Math.max(0.01, e.mixed.dmg[i]), 0.5) * Math.pow(e.meanRound / e.m[c].round, 0.8);
      mult[c] *= Math.min(1.35, Math.max(0.75, f));
    }
    const g = Math.pow(CATEGORIES.reduce((p, c) => p * mult[c], 1), 1 / CATEGORIES.length);
    for (const c of CATEGORIES) mult[c] /= g;
  }
  writeMult(mult);
  Object.assign(BALANCE.units.categoryMult, mult);
  console.log(`\nfinal categoryMult (written to config/balance.ts): ${CATEGORIES.map((c) => `${c} ${mult[c].toFixed(3)}`).join(', ')}`);
} else {
  printEval(await evaluate(mult), mult);
}
console.log('\n' + statsTable(mult));
console.log('\nmatchup: seconds for 8 elite units to clear 16 enemies on loop A\n' + matchupTable(mult));

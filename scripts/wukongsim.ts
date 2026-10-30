// Quick look at the 제천대성 rounds (81, 85, 90) with one fixed late-game defense (2-player co-op): per round the
// enemies by kind, 둔갑 splits, 작은 요괴, kills, castle damage and how long the round took; round 90 also 손오공's
// 여의봉 (warnings, strikes, generals sealed) and 반도 복숭아. The castle is kept up (to see the whole round).
//   npx tsx scripts/wukongsim.ts [seed=1]
import { BALANCE } from '../config/balance';
import { createSim, GENERALS_BY_TIER, step, TPS, type SimState } from '../src/sim';

const seed = Number(process.argv[2] ?? 1);
const KO: Record<string, string> = { monkey: '원숭이병', ox: '소머리', trick: '둔갑 요괴', bull: '우마왕', imp: '작은 요괴', wukong: '손오공' };

function defense(s: SimState) {
  // each team: 6 ancient + 8 legend generals on the first 14 cells (a strong late team)
  const pool = [...GENERALS_BY_TIER[5], ...GENERALS_BY_TIER[4]].map((d) => d.key);
  for (const team of [0, 1] as const)
    for (let c = 0; c < 14; c++) s.units.push({ id: s.nextId++, team, def: pool[(c * 7 + team * 3) % pool.length], cell: c, slot: -1, cooldown: 0, born: 0 });
}

function run(round: number) {
  const s = createSim(seed * 1000 + round);
  defense(s);
  // two round starts: the second builds this round's wave from the right plan (the first only sets it up)
  s.phase = 'running';
  s.round = round - 2;
  s.advanceAt = s.tick;
  step(s);
  s.enemies = [];
  s.advanceAt = s.tick;
  step(s);
  const t0 = s.tick;
  const seen = new Map<number, string>();
  let splits = 0, kills = 0, leaks = 0, warns = 0, strikes = 0, sealed = 0, peach = 0, bossKilled = false;
  let peakImps = 0;
  while (s.round === round && s.phase === 'running' && s.tick - t0 < 60 * TPS) {
    for (const e of s.enemies) if (!seen.has(e.id)) seen.set(e.id, e.kind ?? e.tier);
    const ev = step(s);
    s.castleHp = BALANCE.castle.hp;
    for (const e of ev) {
      if (e.e === 'split') splits++;
      if (e.e === 'kill') {
        kills++;
        if (e.tier === 'boss') bossKilled = true;
      }
      if (e.e === 'leak') leaks += e.damage;
      if (e.e === 'staffWarn') warns++;
      if (e.e === 'staffStrike') {
        strikes++;
        sealed += e.units.length;
      }
      if (e.e === 'peach') peach += e.amount;
    }
    peakImps = Math.max(peakImps, s.enemies.filter((e) => e.kind === 'imp').length);
  }
  const counts: Record<string, number> = {};
  for (const k of seen.values()) counts[k] = (counts[k] ?? 0) + 1;
  const secs = ((s.tick - t0) / TPS).toFixed(1);
  const kinds = Object.entries(counts).map(([k, n]) => `${KO[k] ?? k} ${n}`).join(', ');
  console.log(`[${round}라운드] ${secs}초${(s.phase as string) === 'won' ? ' (완전 정복)' : s.round > round ? ' (다음 라운드로)' : ''} · 적: ${kinds}`);
  console.log(`  처치 ${kills} · 둔갑 분열 ${splits} (작은 요괴 최대 동시 ${peakImps}) · 성 피해 ${leaks}`);
  if (round === 90) console.log(`  손오공: 여의봉 ${warns}번 예고 / ${strikes}번 내려침, 묶인 장수 연 ${sealed}명 · 반도 복숭아 회복 ${peach.toLocaleString()} · ${bossKilled ? '격파' : '격파 못 함'}`);
}

for (const r of [81, 85, 90]) run(r);

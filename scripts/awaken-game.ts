// 무기 각성 end to end: real smart-bot 2-player games with the real chances (BALANCE.awaken.chance, optionally x scale),
// castle kept up so every game runs all 90 rounds. Per player per game: how many awakenings; per tier: rounds from a
// general's first round on that player's field to its awakening (the ones that never awakened are counted apart), and
// roundsPerAwakening = rounds generals of the tier stood on a field un-awakened / awakenings (the real mean wait).
// Also the castle leaks of rounds 1-30 (enemies that reached the castle and the damage they did, bosses apart).
//   npx tsx scripts/awaken-game.ts [games=20] [seed=1] [scale=1] [mode=2|4]
import { BALANCE, GENERALS } from '../config/balance';
import { createSim, getDef, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 20);
const seed0 = Number(process.argv[3] ?? 1);
const scale = Number(process.argv[4] ?? 1);
const mode = Number(process.argv[5] ?? 2) as 2 | 4;
const ch = BALANCE.awaken.chance as Record<string, number>;
for (const k of Object.keys(ch)) ch[k] *= scale;
const seats: [TeamId, Seat][] = mode === 4 ? [[0, 1], [1, 2], [2, 3], [3, 4]] : [[0, 1], [1, 2]];
const leak30 = { n: 0, damage: 0, bossN: 0, bossDamage: 0 }; // rounds 1-30, all games
const tierOf = new Map<string, string>((['rare', 'legend', 'ancient'] as const).flatMap((t) => GENERALS[t].map((d) => [d.name, t] as [string, string])));
const per: number[] = []; // awakenings per player per game
const toAwake: Record<string, number[]> = { rare: [], legend: [], ancient: [] };
const never: Record<string, number> = { rare: 0, legend: 0, ancient: 0 };
const exposure: Record<string, number> = { rare: 0, legend: 0, ancient: 0 }; // rounds a not-yet-awakened general stood on a field
for (let g = 0; g < games; g++) {
  const s = createSim(seed0 * 7919 + g * 104_729, mode);
  const placed = new Map<string, number>(); // "team:name" -> first round on the field
  const got = seats.map(() => 0);
  let round = 0;
  while (s.phase !== 'won' && s.round <= BALANCE.rounds.total) {
    const cmds: Command[] = [];
    for (const [i, [team, seat]] of seats.entries())
      if ((s.tick + i * 2) % 5 === 0) {
        const c = smartBotCommand(s, team, seat);
        if (c) cmds.push(c);
      }
    for (const e of step(s, cmds)) {
      if (e.e === 'leak' && s.round <= 30) {
        if (e.tier === 'boss') (leak30.bossN++, (leak30.bossDamage += e.damage));
        else (leak30.n++, (leak30.damage += e.damage));
      }
      if (e.e === 'awaken') {
        got[e.team]++;
        const k = `${e.team}:${e.name}`;
        const from = placed.get(k) ?? s.round;
        toAwake[tierOf.get(e.name)!].push(s.round - from);
        placed.set(k, -1); // (done)
      }
    }
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    if (s.round !== round) {
      round = s.round;
      const up = new Set<string>();
      for (const u of s.units)
        if (u.cell >= 0 && u.team < seats.length) {
          const d = getDef(u.def);
          const k = `${u.team}:${d.name}`;
          if (d.tier >= 3 && !up.has(k) && !s.teams[u.team].awakened?.includes(d.name)) (up.add(k), exposure[tierOf.get(d.name)!]++);
        }
      for (const u of s.units)
        if (u.cell >= 0 && u.team < seats.length) {
          const d = getDef(u.def);
          if (d.tier < 3) continue;
          const k = `${u.team}:${d.name}`;
          if (!placed.has(k)) placed.set(k, round);
        }
    }
    if (s.round === BALANCE.rounds.total && s.enemies.length === 0 && s.waveSpawned >= s.wave.length) break;
  }
  per.push(...got);
  for (const [k, r] of placed) if (r >= 0) never[tierOf.get(k.slice(k.indexOf(':') + 1))!]++;
  console.error(`game ${g + 1}/${games}: ${got.join(' / ')} awakenings`);
}
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);
const out = {
  scale,
  mode,
  games,
  leaks1to30PerGame: { enemies: +(leak30.n / games).toFixed(1), damage: +(leak30.damage / games).toFixed(1), bossEnemies: +(leak30.bossN / games).toFixed(2), bossDamage: +(leak30.bossDamage / games).toFixed(1) },
  perPlayerGame: { mean: +mean(per).toFixed(2), min: Math.min(...per), max: Math.max(...per) },
  roundsToAwaken: Object.fromEntries(Object.entries(toAwake).map(([t, a]) => [t, { n: a.length, median: med(a), mean: +mean(a).toFixed(1), never: never[t], roundsPerAwakening: +(exposure[t] / Math.max(1, a.length)).toFixed(1) }])),
};
console.log(JSON.stringify(out));

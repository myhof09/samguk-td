// 무기 각성 calibration: how often each rare / legend / ancient general really rolls for awakening, measured in the
// real sim (not re-derived): BALANCE.awaken.chance is swapped for a counter that sees every roll the sim makes
// (sim.ts awakenRolls: a killing blow on a gold-paying, non-split enemy, plus the support marks; one roll per name per
// player however many copies), and returns a chance of ~0 so nobody awakens. Smart-bot 2-player games, castle kept up
// so every game reaches round 90. Prints rolls per round on the field per general (and sanity numbers on stderr).
//   npx tsx scripts/awaken-kills.ts [games=20] [seed=1]
import { BALANCE, GENERALS } from '../config/balance';
import { createSim, getDef, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 20);
const seed0 = Number(process.argv[3] ?? 1);
const seats: [TeamId, Seat][] = [
  [0, 1],
  [1, 2],
];
const rolls = new Map<string, number>(); // name -> rolls (both players)
const fieldRounds = new Map<string, number>(); // name -> rounds on a player's field (per player)
const real = BALANCE.awaken.chance;
(BALANCE.awaken as { chance: Record<string, number> }).chance = new Proxy({} as Record<string, number>, {
  get: (_, name) => {
    if (typeof name === 'string' && name in real) rolls.set(name, (rolls.get(name) ?? 0) + 1);
    return 1e-12;
  },
});
let kills = 0;
let allRounds = 0;
for (let g = 0; g < games; g++) {
  const s = createSim(seed0 * 7919 + g * 104_729);
  let round = 0;
  while (s.phase !== 'won' && s.round <= BALANCE.rounds.total) {
    const cmds: Command[] = [];
    for (const [i, [team, seat]] of seats.entries())
      if ((s.tick + i * 2) % 5 === 0) {
        const c = smartBotCommand(s, team, seat);
        if (c) cmds.push(c);
      }
    for (const e of step(s, cmds)) if (e.e === 'kill') kills++;
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    if (s.round !== round) {
      if (round > 0) {
        allRounds++;
        for (const team of [0, 1]) {
          const names = new Set(s.units.filter((u) => u.team === team && u.cell >= 0).map((u) => getDef(u.def)).filter((d) => d.tier >= 3).map((d) => d.name));
          for (const n of names) fieldRounds.set(n, (fieldRounds.get(n) ?? 0) + 1);
        }
      }
      round = s.round;
    }
    if (s.round === BALANCE.rounds.total && s.enemies.length === 0 && s.waveSpawned >= s.wave.length) break;
  }
  console.error(`game ${g + 1}/${games} done (round ${s.round})`);
}
const total = [...rolls.values()].reduce((a, b) => a + b, 0);
console.error(`sanity: ${(kills / allRounds).toFixed(1)} kills per round (both players), ${(total / allRounds).toFixed(2)} awakening rolls per round (both players)`);
const out: Record<string, unknown> = {};
for (const tier of ['rare', 'legend', 'ancient'] as const)
  for (const gd of GENERALS[tier]) {
    const fr = fieldRounds.get(gd.name) ?? 0;
    out[gd.name] = { tier, rolls: rolls.get(gd.name) ?? 0, fieldRounds: fr, perRound: fr ? (rolls.get(gd.name) ?? 0) / fr : null };
  }
console.log(JSON.stringify(out));

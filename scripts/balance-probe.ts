// Probe one smart-bot game with the castle kept alive: per round team damage, wave HP, boss HP left when it leaks,
// units by tier, upgrade levels, coins. For reading where the difficulty curve breaks.
//   npx tsx scripts/balance-probe.ts [seed] [toRound=60]

import { BALANCE } from '../config/balance';
import { createSim, enemyMaxHp, getDef, isBossRound, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

const seed = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? 60);
const s = createSim(seed);
const seats: [TeamId, Seat][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
];
let bossLeft: number[] = [];
let leaks = 0;
let lastRound = 0;
let roundDmg = [0, 0];
const rows: string[] = [];
while (s.round <= to && s.phase !== 'won') {
  const cmds: Command[] = [];
  for (const [i, [team, seat]] of seats.entries()) if ((s.tick + i * 2) % 5 === 0) {
    const c = smartBotCommand(s, team, seat);
    if (c) cmds.push(c);
  }
  const prevDmg = [...s.dmg.round];
  const preEnemies = s.enemies.filter((e) => e.tier === 'boss').map((e) => ({ id: e.id, hp: e.hp, max: e.maxHp }));
  for (const e of step(s, cmds)) {
    if (e.e === 'leak') {
      leaks += e.damage;
      if (e.tier === 'boss') {
        const gone = preEnemies.find((p) => !s.enemies.some((x) => x.id === p.id));
        if (gone) bossLeft.push(Math.round((gone.hp / gone.max) * 100));
      }
    }
  }
  s.castleHp = BALANCE.castle.hp;
  if (s.phase === 'lost') s.phase = 'running';
  if (s.round !== lastRound) {
    const r = lastRound;
    roundDmg = prevDmg;
    if (r > 0 && (r % 5 === 0 || isBossRound(r) || isBossRound(r + 1) || r === 1)) {
      const tiers = [0, 1].map((t) => {
        const c = [0, 0, 0, 0, 0, 0];
        for (const u of s.units) if (u.team === t) c[getDef(u.def).tier]++;
        return c.join('/');
      });
      rows.push(
        `R${String(r).padStart(2)} dmg/round ${roundDmg.map((d) => Math.round(d)).join(' ')} | normal hp ${enemyMaxHp(r, 'normal')} boss hp ${enemyMaxHp(r, 'boss')} | units(n/s/e/r/l/a) ${tiers.join('  ')} | upg ${s.teams.map((T) => T.upgrades.join('.')).join(' ')} | leaks ${leaks}${bossLeft.length ? ` boss left ${bossLeft.join(',')}%` : ''}`,
      );
      bossLeft = [];
    }
    lastRound = s.round;
  }
}
console.log(rows.join('\n'));

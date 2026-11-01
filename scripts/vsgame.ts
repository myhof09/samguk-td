// 2인 경쟁 smoke run: two smart bots, until the game ends (or round 80); prints the result per seed.
//   npx tsx scripts/vsgame.ts [games=3]
import { createSim, hashState, smartBotCommand, step, type Command, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 3);
for (let g = 1; g <= games; g++) {
  const s = createSim(1000 + g, 'vs');
  const leaks = [0, 0];
  let first = '';
  while (s.phase === 'prep' || s.phase === 'running') {
    const cmds: Command[] = [];
    for (const [i, team] of ([0, 1] as TeamId[]).entries()) {
      if ((s.tick + i * 2) % 5 !== 0) continue;
      const c = smartBotCommand(s, team, (team + 1) as 1 | 2);
      if (c) cmds.push(c);
    }
    for (const e of step(s, cmds)) if (e.e === 'leak') leaks[e.side] += e.damage;
    if (!first && s.vsWinner !== undefined) first = `R${s.round} winner ${s.vsWinner} castles ${s.castles} fell ${s.fellAt}`;
  }
  console.log(`seed ${1000 + g}: ${first} | end R${s.round} ${s.phase} castles ${s.castles} coins ${s.teams.map((t) => t.coins)} kills ${s.kills} dmg ${s.dmg.total} hash ${hashState(s)}`);
}

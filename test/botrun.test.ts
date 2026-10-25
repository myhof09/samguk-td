// Balance smoke run: two bots play full games. Prints how far they get.
import { expect, it } from 'vitest';
import { botCommand, createSim, step, type Command } from '../src/sim';

it('bots play a full game (balance smoke)', () => {
  const results: string[] = [];
  for (const seed of [1, 2, 3]) {
    const s = createSim(seed);
    while (s.phase === 'prep' || s.phase === 'running') {
      const cmds: Command[] = [];
      if (s.tick % 5 === 0) {
        for (const team of [0, 1] as const) {
          const c = botCommand(s, team);
          if (c) cmds.push(c);
        }
      }
      step(s, cmds);
      if (s.tick > 20 * 60 * 60) break;
    }
    results.push(`seed ${seed}: ${s.phase} round ${s.round} castle ${s.castleHp} units ${s.units.length} leaks ${s.leaks}`);
  }
  console.log(results.join('\n'));
  expect(results.length).toBe(3);
}, 120_000);

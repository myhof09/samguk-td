// Headless full game driven by the bots (both teams), the same in Node and in the browser build:
// used to check that the sim (with all skills) gives the same state hash everywhere.

import { BALANCE } from '../../config/balance';
import { botCommand } from './bot';
import { createSim, hashState, step, type Command } from './sim';

/** Plays all rounds (castle kept alive so every round runs). Same seed -> same hash on every engine. */
export function botGame(seed: number): { hash: string; round: number; ticks: number; units: number; kills: [number, number] } {
  const s = createSim(seed);
  const end = (BALANCE.rounds.prepSeconds + BALANCE.rounds.total * BALANCE.rounds.seconds) * BALANCE.ticksPerSecond + 1;
  while (s.tick < end && s.phase !== 'won') {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      for (const team of [0, 1] as const) {
        const c = botCommand(s, team);
        if (c) cmds.push(c);
      }
    }
    step(s, cmds);
    if (s.phase === 'lost') {
      s.phase = 'running'; // keep playing: the check is about determinism, not about winning
      s.castleHp = BALANCE.castle.hp;
    }
  }
  return { hash: hashState(s), round: s.round, ticks: s.tick, units: s.units.length, kills: s.kills };
}

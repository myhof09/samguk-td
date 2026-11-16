// Headless full game driven by the bots (both teams), the same in Node and in the browser build:
// used to check that the sim (with all skills) gives the same state hash everywhere.

import { BALANCE } from '../../config/balance';
import { DUEL } from '../../config/duel';
import { botCommand } from './bot';
import { getDef } from './defs';
import { DUEL_CELLS, fieldGenerals, isFrontCell } from './duel';
import { smartBotCommand } from './smartbot';
import { clockOf, createSim, hashState, step, type Command } from './sim';

/** Plays all rounds (castle kept alive so every round runs). Same seed -> same hash on every engine. */
export function botGame(seed: number): { hash: string; round: number; ticks: number; units: number; kills: number[] } {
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

/**
 * 1인 with 일기토: the smart bot plays to round 45 (castle kept standing); besides the seed's own duels, one comes in
 * every 5th round from 21 (half of them placed by hand - melee to the front - the others left to the time-out's
 * picks). Same seed -> same hash on every engine (the duel movement is + - * / and sqrt only).
 */
export function duelGame(seed: number): { hash: string; round: number; clock: number; duels: { n: number; w: number; d: number } } {
  const s = createSim(seed, 'solo');
  let last = 0;
  let k = 0;
  while (s.round < 45 && s.phase !== 'won') {
    const cmds: Command[] = [];
    if (s.duel && s.duel.phase === 'place' && s.duel.t === 40 && k % 2 === 0) {
      const gens = fieldGenerals(s).sort((a, b) => getDef(b.def).tier - getDef(a.def).tier || a.id - b.id).slice(0, s.duel.n);
      const free = DUEL_CELLS.map((_, i) => i);
      for (const u of gens) {
        const melee = DUEL.melee[getDef(u.def).category];
        const i = free.findIndex((c) => isFrontCell(c) === melee);
        cmds.push({ t: 'duelPlace', seat: 1, unit: u.id, cell: free.splice(i < 0 ? 0 : i, 1)[0] });
      }
      cmds.push({ t: 'duelStart', seat: 1 });
    } else if (!s.duel && s.tick % 5 === 0) {
      const c = smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    const wasDuel = !!s.duel;
    step(s, cmds);
    if (wasDuel && !s.duel) k++;
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
    if (s.round !== last && !s.duel) {
      last = s.round;
      if (s.round >= 21 && s.round % 5 === 1 && s.duelAt === undefined) s.duelAt = s.tick + 40;
    }
  }
  return { hash: hashState(s), round: s.round, clock: clockOf(s), duels: s.duels ?? { n: 0, w: 0, d: 0 } };
}

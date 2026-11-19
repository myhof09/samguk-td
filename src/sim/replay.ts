// Headless full game driven by the bots (both teams), the same in Node and in the browser build:
// used to check that the sim (with all skills) gives the same state hash everywhere.

import { BALANCE } from '../../config/balance';
import { DUEL } from '../../config/duel';
import { botCommand } from './bot';
import { getDef } from './defs';
import { DUEL_CELLS, fieldGenerals, isFrontCell } from './duel';
import { smartBotCommand } from './smartbot';
import { canStandOn, clockOf, createSim, GEOSOLO, hashState, step, type Command } from './sim';

/** Plays all rounds (castle kept alive so every round runs) and 10 rounds of 무한도전 past 110. Same seed -> same hash
 *  on every engine. */
export function botGame(seed: number): { hash: string; round: number; ticks: number; units: number; kills: number[] } {
  const s = createSim(seed);
  const end = (BALANCE.rounds.prepSeconds + BALANCE.rounds.total * BALANCE.rounds.seconds) * BALANCE.ticksPerSecond + 1;
  while ((s.tick < end || s.round <= BALANCE.rounds.total + 10) && s.round <= BALANCE.rounds.total + 10 && s.phase !== 'won') {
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

/**
 * 1인 with 신화 (rule v3): the smart bot plays to round 60 (castle kept standing); at round 12 every mythic but 제갈량
 * stands on the field (11 at once: every mythic skill runs), at round 14 four 제갈량 go to the barracks and merge by
 * themselves into a mythic 제갈량 (doMyth: the pick-1-of-3 draws follow, picked by command), 항우 burns the gold of every
 * 3rd round. Same seed -> same hash on every engine.
 */
export function mythGame(seed: number): { hash: string; round: number; made: number; skills: number } {
  const s = createSim(seed, 'solo');
  let skills = 0;
  const NAMES = ['조조', '관우', '여포', '항우', '주유', '이순신', '오다 노부나가', '우에스기 겐신', '등애', '육항', '광개토대왕'];
  while (s.round < 60 && s.phase !== 'won') {
    const cmds: Command[] = [];
    if (s.round === 12 && s.roundTick === 1) {
      // the field's first cells: the mythics (melee next to the road where they must)
      const free = [...Array(GEOSOLO.cellCount).keys()].filter((c) => !s.units.some((u) => u.cell === c));
      for (const n of NAMES) {
        const def = getDef(`g:${n}`);
        const i = free.findIndex((c) => canStandOn(def, c, GEOSOLO));
        if (i < 0) continue;
        s.units.push({ id: s.nextId++, team: 0, def: def.key, cell: free.splice(i, 1)[0], slot: -1, cooldown: 0, born: s.round, myth: 1 });
      }
    }
    if (s.round === 14 && s.roundTick === 1) {
      const used = new Set(s.units.filter((u) => u.slot >= 0).map((u) => u.slot));
      const slots = [...Array(BALANCE.team.barracksSlots).keys()].filter((i) => !used.has(i));
      // (a full barracks: its first ones make room)
      while (slots.length < 4) {
        const v = s.units.find((u) => u.slot >= 0 && !slots.includes(u.slot));
        if (!v) break;
        slots.push(v.slot);
        s.units = s.units.filter((u) => u !== v);
      }
      for (const n of ['제갈량', '제갈량', '제갈량', '제갈량']) s.units.push({ id: s.nextId++, team: 0, def: `g:${n}`, cell: -1, slot: slots.shift()!, cooldown: 0, born: s.round });
    }
    if (s.my?.draft[0] && s.tick % 7 === 0) cmds.push({ t: 'mythPick', seat: 1, i: s.tick % 3 });
    else if (s.round % 3 === 0 && s.roundTick === 20) cmds.push({ t: 'mythBerserk', seat: 1 });
    else if (s.tick % 5 === 0) {
      const c = smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    for (const e of step(s, cmds)) if (e.e === 'mythSkill') skills++;
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
  }
  return { hash: hashState(s), round: s.round, made: s.my?.made[0] ?? 0, skills };
}

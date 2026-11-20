// 일기토 in 2인 / 4인 협동 (2026-11-20): an arena over the middle of the map, each player 1-2 of their own generals,
// 준비 from everyone (or the time) starts it, 거절 needs everyone, a won duel gives each player their own prize.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { DUEL } from '../config/duel';
import { arenaFor, createSim, fieldGenerals, forceDuel, hashState, smartBotCommand, step, TPS, type Command, type SimState } from '../src/sim';

function coop(mode: 2 | 4, seed = 3): SimState {
  const s = createSim(seed, mode);
  while (s.round < 30) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) for (let t = 0; t < s.teams.length; t++) { const c = smartBotCommand(s, t, t + 1); if (c) cmds.push(c); }
    step(s, cmds);
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
    delete s.duelAt;
  }
  return s;
}

describe('일기토 2인 / 4인', () => {
  for (const mode of [2, 4] as const)
    it(`${mode}인: each player places their own, everyone ready starts it, the world waits, each gets a prize`, { timeout: 60_000 }, () => {
      const s = coop(mode);
      const tick = s.tick;
      const d = forceDuel(s, 2, 'swarm');
      expect(d.a).toBe(mode === 2 ? 'co2' : 'co4');
      expect(d.q!.every((n) => n === 2)).toBe(true);
      expect(d.items!.length).toBe(s.teams.length);
      const A = arenaFor(d.a);
      // another player's general: refused; my own: in
      const other = fieldGenerals(s, 1)[0];
      step(s, [{ t: 'duelPlace', seat: 1, unit: other.id, cell: 0 }]);
      expect(d.place[0]).toBe(-1);
      // everyone places 2 and says ready (the last one starts it)
      let cell = 0;
      for (let t = 0; t < s.teams.length; t++) {
        const cmds: Command[] = fieldGenerals(s, t).slice(0, 2).map((u) => ({ t: 'duelPlace', seat: t + 1, unit: u.id, cell: cell++ }));
        step(s, cmds);
      }
      for (let t = 0; t < s.teams.length - 1; t++) step(s, [{ t: 'duelStart', seat: t + 1 }]);
      expect(d.phase).toBe('place');
      step(s, [{ t: 'duelStart', seat: s.teams.length }]);
      expect(['enter', 'fight']).toContain(d.phase); // (they stand on their duel cells already: the walk in is done)
      expect(d.side.every((f) => f.px >= A.x0 && f.px <= A.x1 && f.py >= A.y0 && f.py <= A.y1)).toBe(true);
      // to its end: the world never moved; a win gives each player one item on one of their own generals
      const got: number[] = [];
      for (let i = 0; i < 4000 && s.duel; i++) for (const e of step(s, [])) if (e.e === 'duelItem' && e.unit !== undefined) got.push(e.team!);
      expect(s.duel).toBeUndefined();
      expect(s.tick).toBe(tick);
      if (got.length) expect(new Set(got).size).toBe(got.length);
    });

  it('2인: 거절 needs both players; one alone does not end it', () => {
    const s = coop(2);
    forceDuel(s, 1, 'champ');
    step(s, [{ t: 'duelDecline', seat: 1 }]);
    expect(s.duel).toBeDefined();
    step(s, [{ t: 'duelDecline', seat: 2 }]);
    expect(s.duel).toBeUndefined();
  });

  it('nobody places: the time fills every player in; the same game twice gives the same state', { timeout: 60_000 }, () => {
    const run = () => {
      const s = coop(2, 7);
      forceDuel(s, 2, 'mix');
      for (let i = 0; i < DUEL.placeSeconds * TPS + 2; i++) step(s, []);
      const d = s.duel!;
      const per = d.q!.map((_, t) => d.place.filter((id) => id >= 0 && s.units.find((u) => u.id === id)!.team === t).length);
      expect(per).toEqual(d.q);
      for (let i = 0; i < 4000 && s.duel; i++) step(s, []);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

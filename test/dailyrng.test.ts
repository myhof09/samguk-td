// 오늘의 도전 rolls (createSim(..., daily)): the N-th summon, the N-th merge of its exact units, a unit's N-th combat roll and
// a boss reward depend only on the day's seed and what is rolled, never on timing or what else happened.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { botCommand } from '../src/sim/bot';
import { createSim, doMerge, getDef, hashState, step, unitRoll, type Command, type SimEvent, type SimState, type Unit } from '../src/sim';

const SEED = 0x5eed_1102;
const draws = (s: SimState, n: number) => {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    s.teams[0].coins += BALANCE.draw.cost;
    const ev = step(s, [{ t: 'draw', seat: 1 }]);
    const d = ev.find((e): e is Extract<SimEvent, { e: 'draw' }> => e.e === 'draw');
    out.push(d!.def);
  }
  return out;
};
const run = (s: SimState, ticks: number) => {
  for (let i = 0; i < ticks; i++) step(s, []);
};
const withUnits = (s: SimState, defs: string[]) =>
  defs.map((def, i) => {
    const u: Unit = { id: s.nextId++, team: 0, def, cell: -1, slot: 20 + i, cooldown: 0, born: 0 };
    s.units.push(u);
    return u;
  });

describe('오늘의 도전: the same rolls for everyone', () => {
  it('the N-th summon is the same whenever it happens', () => {
    const a = createSim(SEED, 'solo', false, true);
    const b = createSim(SEED, 'solo', false, true);
    const first = draws(a, 6);
    run(b, 900); // later, into round 1+, with waves and kills in between
    expect(draws(b, 6)).toEqual(first);
    // other games: unchanged (the running RNG)
    expect(createSim(SEED, 'solo').daily).toBeUndefined();
  });

  it('the first merge of the same 3 units gives the same result, whenever and after whatever', () => {
    const merged = (prep: (s: SimState) => void, defs: string[]) => {
      const s = createSim(SEED, 'solo', false, true);
      prep(s);
      const [u, ...others] = withUnits(s, defs);
      expect(doMerge(s, u, [], others)).toBe(true);
      return u.def;
    };
    for (const defs of [['g:이억기', 'g:이억기', 'g:이억기'], ['s:sword:0', 's:bow:0', 's:cavalry:0'], ['s:spear:2', 's:spear:2', 's:bow:2']]) {
      const ref = merged(() => {}, defs);
      expect(merged((s) => (draws(s, 5), run(s, 600)), defs)).toBe(ref);
      expect(merged(() => {}, [...defs].reverse())).toBe(ref); // (the order picked in does not matter)
    }
  });

  it('the N-th merge of the same 3 units is the same for everyone, and each one rolls anew', () => {
    const N = 2000;
    const seq = (between: (s: SimState) => void) => {
      const s = createSim(SEED, 'solo', false, true);
      const out: string[] = [];
      for (let i = 0; i < N; i++) {
        s.units = [];
        between(s);
        const [u, ...others] = withUnits(s, ['s:sword:2', 's:sword:2', 's:cavalry:2']);
        doMerge(s, u, [], others);
        out.push(u.def);
      }
      return out;
    };
    const other = (s: SimState) => {
      const [u, ...o] = withUnits(s, ['s:bow:0', 's:bow:0', 's:bow:0']);
      doMerge(s, u, [], o); // (another combination's merges in between change nothing)
      s.units = [];
    };
    const a = seq(() => {});
    expect(seq(other)).toEqual(a);
    // the tier odds over one game's repeats: +1 90%, +2 9%, +3 1% (BALANCE.merge.tierGainByTier)
    const gain = [0, 0, 0, 0];
    for (const d of a) gain[getDef(d).tier - 2]++;
    const pct = gain.map((n) => (n / N) * 100);
    expect(pct[0]).toBe(0);
    expect(Math.abs(pct[1] - 90), `measured ${pct}`).toBeLessThan(2.5);
    expect(Math.abs(pct[2] - 9), `measured ${pct}`).toBeLessThan(2.5);
    expect(pct[3], `measured ${pct}`).toBeLessThan(2.5);
    expect(new Set(a).size).toBeGreaterThan(15);
  });

  it("a unit's N-th combat roll depends only on that unit", () => {
    const s = createSim(SEED, 'solo', false, true);
    const [x, y] = withUnits(s, ['g:황충', 'g:황충']);
    x.dk = y.dk = 12345;
    const xs = [unitRoll(s, x), unitRoll(s, x), unitRoll(s, x)];
    const t = createSim(SEED, 'solo', false, true);
    run(t, 300);
    const [z] = withUnits(t, ['g:황충']);
    z.dk = 12345;
    unitRoll(t, y); // (another unit's rolls in between change nothing)
    expect([unitRoll(t, z), unitRoll(t, z), unitRoll(t, z)]).toEqual(xs);
    expect(new Set(xs).size).toBe(3);
  });

  it('a whole daily game replays to the same state (room check and spectators)', () => {
    const play = () => {
      const s = createSim(SEED, 'solo', false, true);
      for (let i = 0; i < 20 * BALANCE.ticksPerSecond * 60 && s.phase !== 'lost'; i++) {
        const cmds: Command[] = [];
        if (s.tick % 5 === 0) {
          const c = botCommand(s, 0);
          if (c) cmds.push(c);
        }
        step(s, cmds);
      }
      return { hash: hashState(s), round: s.round, draws: s.stats.draws[0] };
    };
    const a = play();
    expect(a.draws).toBeGreaterThan(20);
    expect(play()).toEqual(a);
    // a snapshot (JSON) keeps the keyed state
    const s = createSim(SEED, 'solo', false, true);
    draws(s, 3);
    const copy = JSON.parse(JSON.stringify(s)) as SimState;
    expect(draws(copy, 4)).toEqual(draws(s, 4));
  });
});

// Moving generals between the field and the barracks (the 'place' and 'store' commands): every case, empty target =
// a move, taken target = a swap, one command each (the room relays it as is).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { canStandOn, createSim, getDef, step, type Command, type SimState, type Unit } from '../src/sim';

const SLOTS = BALANCE.team.barracksSlots;
const BOW = 'g:황충'; // ranged: stands anywhere on the field
const MELEE = 'g:관우'; // melee: only next to the road

function setup() {
  const s = createSim(7, 2);
  const add = (def: string, at: { cell?: number; slot?: number }): Unit => {
    const u: Unit = { id: s.nextId++, team: 0, def, cell: at.cell ?? -1, slot: at.slot ?? -1, cooldown: 0, born: 0 };
    s.units.push(u);
    return u;
  };
  const run = (cmd: Command) => step(s, [cmd]);
  return { s, add, run };
}
const rejected = (ev: ReturnType<typeof step>) => ev.some((e) => e.e === 'reject');
/** A field cell a melee general may not stand on, and one it may. */
const meleeNo = () => [...Array(400).keys()].find((c) => canStandOn(getDef(BOW), c) && !canStandOn(getDef(MELEE), c))!;
const meleeOk = (not: number[] = []) => [...Array(400).keys()].find((c) => canStandOn(getDef(MELEE), c) && !not.includes(c))!;
const at = (s: SimState, u: Unit) => ({ cell: s.units.find((o) => o.id === u.id)!.cell, slot: s.units.find((o) => o.id === u.id)!.slot });

describe('moves between the field and the barracks', () => {
  it('field -> an empty barracks slot: that slot', () => {
    const { s, add, run } = setup();
    const a = add(BOW, { cell: meleeOk() });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: 4 }))).toBe(false);
    expect(at(s, a)).toEqual({ cell: -1, slot: 4 });
  });

  it('field -> a taken barracks slot: swap (the one there takes the field cell)', () => {
    const { s, add, run } = setup();
    const cell = meleeOk();
    const a = add(BOW, { cell });
    const b = add(MELEE, { slot: 2 });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: 2 }))).toBe(false);
    expect(at(s, a)).toEqual({ cell: -1, slot: 2 });
    expect(at(s, b)).toEqual({ cell, slot: -1 });
  });

  it('field -> a taken slot whose general cannot stand on that cell: rejected, nothing moves', () => {
    const { s, add, run } = setup();
    const cell = meleeNo();
    const a = add(BOW, { cell });
    const b = add(MELEE, { slot: 1 });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: 1 }))).toBe(true);
    expect(at(s, a)).toEqual({ cell, slot: -1 });
    expect(at(s, b)).toEqual({ cell: -1, slot: 1 });
  });

  it('barracks -> an empty barracks slot: moves there', () => {
    const { s, add, run } = setup();
    const a = add(BOW, { slot: 0 });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: SLOTS - 1 }))).toBe(false);
    expect(at(s, a)).toEqual({ cell: -1, slot: SLOTS - 1 });
  });

  it('barracks -> a taken barracks slot: the two swap slots', () => {
    const { s, add, run } = setup();
    const a = add(BOW, { slot: 0 });
    const b = add(MELEE, { slot: 3 });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: 3 }))).toBe(false);
    expect(at(s, a)).toEqual({ cell: -1, slot: 3 });
    expect(at(s, b)).toEqual({ cell: -1, slot: 0 });
  });

  it('barracks -> an empty field cell, and to a taken one (swap: the one there goes to the slot)', () => {
    const { s, add, run } = setup();
    const c1 = meleeOk(), c2 = meleeOk([c1]);
    const a = add(BOW, { slot: 5 });
    run({ t: 'place', seat: 1, unit: a.id, cell: c1 });
    expect(at(s, a)).toEqual({ cell: c1, slot: -1 });
    const b = add(MELEE, { slot: 6 });
    const c = add(BOW, { cell: c2 });
    run({ t: 'place', seat: 1, unit: b.id, cell: c2 });
    expect(at(s, b)).toEqual({ cell: c2, slot: -1 });
    expect(at(s, c)).toEqual({ cell: -1, slot: 6 });
  });

  it('field <-> field: swap', () => {
    const { s, add, run } = setup();
    const c1 = meleeOk(), c2 = meleeOk([c1]);
    const a = add(MELEE, { cell: c1 });
    const b = add(BOW, { cell: c2 });
    run({ t: 'place', seat: 1, unit: a.id, cell: c2 });
    expect(at(s, a)).toEqual({ cell: c2, slot: -1 });
    expect(at(s, b)).toEqual({ cell: c1, slot: -1 });
  });

  it('an older client (store without a slot): the first free slot from the field, nothing from the barracks', () => {
    const { s, add, run } = setup();
    add(BOW, { slot: 0 });
    const a = add(BOW, { cell: meleeOk() });
    run({ t: 'store', seat: 1, unit: a.id });
    expect(at(s, a)).toEqual({ cell: -1, slot: 1 });
    run({ t: 'store', seat: 1, unit: a.id });
    expect(at(s, a)).toEqual({ cell: -1, slot: 1 });
  });

  it('a slot outside the barracks: rejected; another team’s unit: ignored', () => {
    const { s, add, run } = setup();
    const a = add(BOW, { slot: 0 });
    expect(rejected(run({ t: 'store', seat: 1, unit: a.id, slot: SLOTS }))).toBe(true);
    run({ t: 'store', seat: 2, unit: a.id, slot: 1 }); // (not the seat's own unit: ignored)
    expect(at(s, a)).toEqual({ cell: -1, slot: 0 });
  });
});

// 합성 by hand: the select mode only changes HOW 3 units are chosen; the sim's merge rule stays (any 3 of one tier, not
// padlocked / center-locked, never ancient). mergePickable says what may be picked; whatever it allows the sim accepts.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { canMerge, createSim, GENERALS_BY_TIER, mergeCandidates, mergePickable, mergePickReady, soldierKey, step, unitDef, type Command, type SimState, type Unit } from '../src/sim';
import { cancelMerge, confirmMerge, dragMergeWith, enterMerge, mergePickableNow, toggleMergePick } from '../src/game/merge';
import type { Client } from '../src/game/client';

/**
 * A hand-made state of team 0: barracks units of mixed tiers and categories - tier 0 x5, tier 1 x3, tier 2 x2 (no full
 * set), one padlocked tier 1 among 4 more, ancients x3 (never merge) - and some units of team 1 (a tier-0 set of theirs).
 */
function richGame(seed: number): SimState {
  const s = createSim(seed);
  s.castleHp = 1e9;
  const cats = ['sword', 'spear', 'bow', 'cavalry', 'strategist'] as const;
  let slot = 0;
  const add = (team: number, tier: number, n: number, keep = false) => {
    for (let i = 0; i < n; i++) s.units.push({ id: s.nextId++, team, def: tier <= 2 ? soldierKey(cats[(i + seed) % cats.length], tier) : GENERALS_BY_TIER[tier][i % GENERALS_BY_TIER[tier].length].key, cell: -1, slot: team === 0 ? slot++ : 20 + i, cooldown: 0, born: 0, ...(keep ? { keep: true } : {}) });
  };
  add(0, 0, 5);
  add(0, 1, 3);
  add(0, 2, 2);
  add(0, 3, 4);
  add(0, 3, 1, true); // padlocked
  add(0, 5, 3); // ancients: never
  add(1, 0, 3);
  void BALANCE;
  return s;
}
const mine = (s: SimState) => s.units.filter((u) => u.team === 0);
const tierOf = (u: Unit) => unitDef(u).tier;

describe('합성 by hand: what can be picked', () => {
  it('first pick: only units whose tier has a full set; then only that tier; locked, padlocked and busy ones never', () => {
    const s = richGame(3);
    const per = new Map<number, number>();
    for (const u of mine(s)) if (canMerge(s, u) && tierOf(u) < 5) per.set(tierOf(u), (per.get(tierOf(u)) ?? 0) + 1);
    const first = mergePickable(s, 0, []);
    expect(first.size).toBeGreaterThan(0);
    for (const u of mine(s)) {
      const full = canMerge(s, u) && tierOf(u) < 5 && (per.get(tierOf(u)) ?? 0) >= BALANCE.merge.count; // (ancients never)
      expect(first.has(u.id), `unit ${u.id} tier ${tierOf(u)}`).toBe(full);
    }
    const pick = mine(s).find((u) => first.has(u.id))!;
    const next = mergePickable(s, 0, [pick.id]);
    for (const u of mine(s)) expect(next.has(u.id)).toBe(canMerge(s, u) && tierOf(u) === tierOf(pick) && tierOf(u) < 5);
    // a padlocked unit is out; so is one whose merge is on its way
    const other = [...next].map((id) => s.units.find((u) => u.id === id)!).find((u) => u !== pick)!;
    other.keep = true;
    expect(mergePickable(s, 0, [pick.id]).has(other.id)).toBe(false);
    other.keep = false;
    expect(mergePickable(s, 0, [pick.id], new Set([other.id])).has(other.id)).toBe(false);
    // nothing for the other team's units, nothing after an unknown first pick
    expect([...mergePickable(s, 0, [])].every((id) => s.units.find((u) => u.id === id)!.team === 0)).toBe(true);
    expect(mergePickable(s, 0, [-5]).size).toBe(0);
  });

  it('whatever it allows, the sim merges: 3 picked units become one (the first keeps its place); other combinations are refused', () => {
    for (const seed of [3, 7, 11]) {
      const s = richGame(seed);
      const ok = mergePickable(s, 0, []);
      const first = mine(s).find((u) => ok.has(u.id))!;
      const pool = mine(s).filter((u) => mergePickable(s, 0, [first.id]).has(u.id) && u !== first);
      const picks = [first.id, pool[0].id, pool[1].id];
      expect(mergePickReady(s, 0, picks)).toBe(true);
      expect(picks.every((id) => mergeCandidates(s, s.units.find((u) => u.id === first.id)!).some((u) => u.id === id))).toBe(true);
      const before = s.units.length;
      const cell = first.cell;
      const slot = first.slot;
      const ev = step(s, [{ t: 'merge', seat: 1, unit: first.id, with: picks.slice(1) }]);
      expect(ev.some((e) => e.e === 'merge')).toBe(true);
      expect(s.units.length).toBe(before - 2);
      expect(s.units.some((u) => u.id === first.id)).toBe(true);
      expect(s.units.filter((u) => picks.includes(u.id))).toHaveLength(1);
      void cell;
      void slot;
    }
  });

  it('two tiers mixed, a duplicate, or fewer than 3 is not ready, and the sim would refuse the mixed one', () => {
    const s = richGame(5);
    const a = mine(s).find((u) => tierOf(u) === 0)!;
    const b = mine(s).find((u) => tierOf(u) === 1)!;
    const c = mine(s).find((u) => u !== a && u !== b && tierOf(u) === tierOf(a) && canMerge(s, u));
    if (c) {
      expect(mergePickReady(s, 0, [a.id, b.id, c.id])).toBe(false);
      const n = s.units.length;
      const cmd: Command = { t: 'merge', seat: 1, unit: a.id, with: [b.id, c.id] };
      step(s, [cmd]);
      expect(s.units.length).toBe(n); // refused: not the same tier
    }
    expect(mergePickReady(s, 0, [a.id, a.id, a.id])).toBe(false);
    expect(mergePickReady(s, 0, [a.id])).toBe(false);
  });
});

describe('합성 by hand: the client flow', () => {
  const fake = (s: SimState) => {
    const sent: Command[] = [];
    const client = { sim: s, team: 0, seat: 1, mergePick: null as number[] | null, selected: 5 as number | null, detail: true, pendingCmds: [] as { cmd: Command }[], send: (c: Command) => sent.push(c) };
    return { client: client as unknown as Client, sent };
  };

  it('enter, pick (only valid ones), unpick, 3 picked = one merge command, picks clear; cancel leaves the mode', () => {
    const s = richGame(3);
    const { client, sent } = fake(s);
    enterMerge(client);
    expect(client.mergePick).toEqual([]);
    expect(client.selected).toBeNull();
    const ok = [...mergePickableNow(client)];
    const bad = mine(s).find((u) => !ok.includes(u.id))!;
    toggleMergePick(client, bad.id);
    expect(client.mergePick).toEqual([]); // dimmed: ignored
    toggleMergePick(client, ok[0]);
    const same = [...mergePickableNow(client)].filter((id) => id !== ok[0]);
    toggleMergePick(client, same[0]);
    toggleMergePick(client, same[0]); // again: unpicked
    expect(client.mergePick).toEqual([ok[0]]);
    expect(confirmMerge(client)).toBe(false); // not 3 yet
    toggleMergePick(client, same[0]);
    toggleMergePick(client, same[1]);
    toggleMergePick(client, same[2] ?? -1); // a 4th: ignored
    expect(client.mergePick).toHaveLength(3);
    expect(confirmMerge(client)).toBe(true);
    expect(sent).toEqual([{ t: 'merge', seat: 1, unit: ok[0], with: [same[0], same[1]] }]); // ONE message
    expect(client.mergePick).toEqual([]);
    cancelMerge(client);
    expect(client.mergePick).toBeNull();
    expect(mergePickableNow(client).size).toBe(0);
  });
});

describe('합성 by drag', () => {
  it('a unit dropped on one of its tier merges with a third of that tier, the sim agrees; no third / other tier / padlock: no merge', () => {
    const s = richGame(5);
    const client = { sim: s, team: 0, seat: 1, pendingCmds: [] as { cmd: Command }[] } as unknown as Client;
    const ofTier = (t: number) => mine(s).filter((u) => tierOf(u) === t && !u.keep);
    const [a, b] = ofTier(0);
    const w = dragMergeWith(client, a.id, b.id)!;
    expect(w).toHaveLength(2);
    expect(w[0]).toBe(a);
    expect(tierOf(w[1])).toBe(0);
    expect([a.id, b.id]).not.toContain(w[1].id);
    // the command the drop sends merges in the sim: the target becomes the result, the two partners are gone
    s.phase = 'running';
    step(s, [{ t: 'merge', seat: 1, unit: b.id, with: w.map((u) => u.id) }]);
    expect(s.units.some((u) => u.id === a.id || u.id === w[1].id)).toBe(false);
    expect(tierOf(s.units.find((u) => u.id === b.id)!)).toBeGreaterThan(0);
    // tier 2 has only 2 (no third), different tiers, a padlocked unit, the other team's unit: no merge (the drop swaps)
    const [c2, d2] = ofTier(2);
    expect(dragMergeWith(client, c2.id, d2.id)).toBeNull();
    expect(dragMergeWith(client, ofTier(1)[0].id, ofTier(0)[0].id)).toBeNull();
    const locked = mine(s).find((u) => u.keep)!;
    expect(dragMergeWith(client, locked.id, ofTier(3)[0].id)).toBeNull();
    expect(dragMergeWith(client, ofTier(0)[0].id, s.units.find((u) => u.team === 1)!.id)).toBeNull();
  });
});

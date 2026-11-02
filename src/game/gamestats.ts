// End-of-game summary data, collected on this device while the game runs (no request, nothing stored on a server).
// Aggregated per ROUND, not per hit: one small row per finished round (damage, kills, castle damage, ticks per team) plus a
// few counters per team (kills by general, the biggest hit, the first boss kill, what turned on). A whole 90-round game
// is a few KB, so a phone keeps it without trouble. Fed by Client after every sim step (src/game/client.ts).

import type { SimEvent, SimState } from '../sim';

export interface RoundRow {
  r: number; // the round
  dmg: number[]; // team damage in it, per team
  kills: number[]; // team kills in it
  leak: number[]; // castle HP lost in it, per team (2인 경쟁: each own castle)
  ticks: number; // its length
}

export interface BigHit {
  dealt: number;
  by: string; // def key
  round: number;
}

interface Snap {
  dmg: number[];
  kills: number[];
  castle: number[];
  tick: number;
}

const ROWS_KEY = 'samguk-stats-rows';
function loadRows(seed: number): RoundRow[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(ROWS_KEY) ?? 'null') as { seed: number; rows: RoundRow[] } | null;
    return v && v.seed === seed && Array.isArray(v.rows) ? v.rows : [];
  } catch {
    return [];
  }
}

export class GameStats {
  rounds: RoundRow[] = [];
  /** The game's seed (room games): the finished rounds are copied to this tab under it at every round's end. */
  seed?: number;
  /** Per team: kills by the killing general / soldier type (def key). */
  killsBy: Record<string, number>[] = [];
  /** Per team: the biggest single hit. */
  hit: (BigHit | null)[] = [];
  /** Per team: the round of its first boss kill (0 = none yet). */
  boss: number[] = [];
  /** Per team: what turned on - 조합 ids, 진영 통일 (kingdom indexes), the named sets (oath / guard / tiger / five), awakened generals. */
  combos: Set<string>[] = [];
  realms: Set<number>[] = [];
  sets: Set<string>[] = [];
  awakened: Set<string>[] = [];

  private round = 0;
  /** Where the running round began (the counters at its start). */
  private base: Snap = { dmg: [], kills: [], castle: [], tick: 0 };
  /** The counters after the previous step: a round that begins in a step owns that whole step (units fire in it too). */
  private last: Snap = { dmg: [], kills: [], castle: [], tick: 0 };

  constructor(s: SimState) {
    this.reset(s);
  }

  /** A new game (or a new sim): start empty. */
  reset(s: SimState) {
    const n = s.teams.length;
    const per = <T>(f: () => T): T[] => Array.from({ length: n }, f);
    this.rounds = [];
    this.seed = undefined; // (a room game sets it after the reset)
    this.killsBy = per(() => ({}));
    this.hit = per(() => null);
    this.boss = per(() => 0);
    this.combos = per(() => new Set<string>());
    this.realms = per(() => new Set<number>());
    this.sets = per(() => new Set<string>());
    this.awakened = per(() => new Set<string>());
    this.round = s.round;
    this.base = this.snap(s);
    this.last = this.snap(s);
  }

  /** The sim was replaced (a state load): keep what was gathered, count from here. After a reload (nothing gathered
   *  here) the rounds before the loaded state come back from this tab's copy of the same game (`seed`). */
  resync(s: SimState, seed?: number) {
    if (seed !== undefined && !this.rounds.length) this.rounds = loadRows(seed).filter((r) => r.r < s.round);
    this.round = s.round;
    this.base = this.snap(s);
    this.last = this.snap(s);
  }

  /** Keep a copy of the finished rounds in this tab (survives a reload; a few KB for 100 rounds). */
  save(seed: number) {
    try {
      sessionStorage.setItem(ROWS_KEY, JSON.stringify({ seed, rows: this.rounds }));
    } catch {
      /* storage blocked / no storage (tests): the graph starts at the reload */
    }
  }

  private snap(s: SimState): Snap {
    return { dmg: [...s.dmg.total], kills: [...s.kills], castle: s.castles ? [...s.castles] : s.teams.map(() => s.castleHp), tick: s.tick };
  }

  private row(end: Snap): RoundRow {
    return {
      r: this.round,
      dmg: end.dmg.map((v, t) => v - (this.base.dmg[t] ?? 0)),
      kills: end.kills.map((v, t) => v - (this.base.kills[t] ?? 0)),
      leak: end.castle.map((v, t) => Math.max(0, (this.base.castle[t] ?? v) - v)),
      ticks: end.tick - this.base.tick,
    };
  }

  /** After each sim step: close a finished round (at the end of the previous step), note the step's events. */
  step(s: SimState, ev: readonly SimEvent[]) {
    if (s.round !== this.round) {
      if (this.round >= 1 && this.last.tick > this.base.tick) this.rounds.push(this.row(this.last));
      if (this.seed !== undefined) this.save(this.seed);
      this.round = s.round;
      this.base = { dmg: [...this.last.dmg], kills: [...this.last.kills], castle: [...this.last.castle], tick: this.last.tick };
    }
    for (const e of ev) {
      switch (e.e) {
        case 'dmg': {
          const h = this.hit[e.team];
          if (h !== undefined && (!h || e.dealt > h.dealt)) this.hit[e.team] = { dealt: e.dealt, by: e.by, round: s.round };
          break;
        }
        case 'kill': {
          const k = this.killsBy[e.team];
          if (k) k[e.by ?? '?'] = (k[e.by ?? '?'] ?? 0) + 1;
          if (e.tier === 'boss' && this.boss[e.team] === 0) this.boss[e.team] = s.round;
          break;
        }
        case 'combo':
          if (e.first) this.combos[e.team]?.add(e.id);
          break;
        case 'realm':
          if (e.first) this.realms[e.team ?? 0]?.add(e.kingdom);
          break;
        case 'oath':
        case 'guard':
        case 'tiger':
        case 'five':
          if (e.first) this.sets[e.team]?.add(e.e);
          break;
        case 'awaken':
          this.awakened[e.team]?.add(e.name);
          break;
      }
    }
    const l = this.last;
    for (let t = 0; t < s.teams.length; t++) {
      l.dmg[t] = s.dmg.total[t];
      l.kills[t] = s.kills[t];
      l.castle[t] = s.castles ? s.castles[t] : s.castleHp;
    }
    l.tick = s.tick;
  }

  /** The rounds so far, the running one included (as its own last row). */
  all(s: SimState): RoundRow[] {
    const rows = [...this.rounds];
    if (this.round >= 1 && s.tick > this.base.tick) rows.push(this.row(this.snap(s)));
    return rows;
  }
}

// 일기토 (src/sim/duel.ts): its rolls, the whole game standing still and going on exactly where it was, the fight's
// determinism, every general's skills in the arena, the records' clock and the 정복 시간.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { CHAMPIONS, DUEL } from '../config/duel';
import { allDefs, clockOf, createSim, DUEL_CELLS, duelComesAt, duelGame, fieldGenerals, forceDuel, hashState, isFrontCell, smartBotCommand, step, synergy, type Command, type SimState } from '../src/sim';
import { addGame, duelMs, duelValue, emptyHof, emptyProfile, gameRecords, RECORDS, updateHof, validSummary, type GameSummary, type Profile } from '../src/net/records';
import { packLog, type LogEntry } from '../src/net/replay';

/** The smart bot plays a 1인 game up to `round` (castle kept standing); no duel of its own on the way. */
function grow(seed: number, round: number, keepDuels = false): SimState {
  const s = createSim(seed, 'solo');
  const dseed = s.duelSeed;
  if (!keepDuels) delete s.duelSeed;
  while (s.round < round) {
    const cmds: Command[] = [];
    if (!s.duel && s.tick % 5 === 0) {
      const c = smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    step(s, cmds);
    if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
  }
  if (!keepDuels) s.duelSeed = dseed;
  return s;
}

/** The world without the duel's own fields. */
const world = (s: SimState) => hashState({ ...s, duelT: undefined, duels: undefined, duelAt: undefined, duel: undefined } as SimState);

function runDuel(s: SimState, cmds: Command[] = []) {
  step(s, cmds);
  while (s.duel) step(s, []);
}

describe('일기토', () => {
  it('comes in rarely (~1% of the normal rounds from 21 on), never on a boss round, the same for a seed', () => {
    let hits = 0;
    let rounds = 0;
    for (let seed = 1; seed <= 3000; seed++)
      for (let r = 1; r <= BALANCE.rounds.total; r++) {
        const on = duelComesAt(seed, r);
        if (r < DUEL.from || r % BALANCE.rounds.bossEvery === 0 || r === BALANCE.rounds.total) expect(on).toBe(false);
        else ((rounds++), (hits += on ? 1 : 0));
        expect(duelComesAt(seed, r)).toBe(on);
      }
    expect(hits / rounds).toBeGreaterThan(0.008);
    expect(hits / rounds).toBeLessThan(0.012);
  });

  it('stands the whole game still; declined or fought, the world goes on exactly as without it', () => {
    const base = grow(77, 24);
    for (const how of ['decline', 'fight'] as const) {
      const a = JSON.parse(JSON.stringify(base)) as SimState;
      const b = JSON.parse(JSON.stringify(base)) as SimState;
      const tick = a.tick;
      forceDuel(a, 3, 'mix');
      expect(a.duel).toBeTruthy();
      if (how === 'decline') runDuel(a, [{ t: 'duelDecline', seat: 1 }]);
      else runDuel(a);
      expect(a.tick).toBe(tick); // the world's clock stood still
      expect(clockOf(a)).toBeGreaterThan(tick);
      expect(a.duels).toBeTruthy();
      expect(world(a)).toBe(world(b));
      // ...and keeps playing the same (the bot's commands come on world ticks)
      for (let i = 0; i < 600; i++)
        for (const s of [a, b]) {
          const c = s.tick % 5 === 0 ? smartBotCommand(s, 0, 1) : undefined;
          step(s, c ? [c] : []);
        }
      if (how === 'fight' && !a.duels!.w) continue; // (a lost fight stuns its generals: the world differs by that)
      expect(world(a)).toBe(world(b));
    }
  });

  it('keeps the duel generals on their own cells (조합 / 진영 / 시너지 still count) and fights with the field synergy', () => {
    const s = grow(91, 28);
    const cells = new Map(s.units.map((u) => [u.id, u.cell]));
    const d = forceDuel(s, 2, 'champ');
    step(s, [{ t: 'duelStart', seat: 1 }]); // (nobody placed yet: refused)
    expect(s.duel!.phase).toBe('place');
    while (s.duel && s.duel.phase !== 'fight') step(s, []);
    expect(s.units.every((u) => u.cell === cells.get(u.id))).toBe(true);
    expect(d.sub.duelSyn).toEqual(synergy(s, 0));
    expect(d.sub.units.every((u) => u.cell >= 1000)).toBe(true);
  });

  it('is deterministic: the same seed and inputs give the same game (the browser check prints the same)', () => {
    const a = duelGame(4321);
    const b = duelGame(4321);
    expect(a).toEqual(b);
    expect(a.duels.n).toBeGreaterThan(2);
  }, 30_000);

  it('every general fights in the arena with its skills (no error, damage done), awakened too', () => {
    const gens = allDefs().filter((d) => d.key.startsWith('g:'));
    expect(gens.length).toBeGreaterThanOrEqual(100);
    const silent: string[] = [];
    for (const g of gens) {
      const s = createSim(5, 'solo');
      s.phase = 'running';
      s.round = 45;
      s.faction = 2;
      s.teams[0].awakened = [g.name];
      s.units.push({ id: s.nextId++, team: 0, def: g.key, cell: 10, slot: -1, cooldown: 0, born: 40 });
      const d = forceDuel(s, 1, 'mix');
      for (const e of d.sub.enemies) ((e.hp = 1e12), (e.maxHp = 1e12));
      for (const f of d.foes) ((f.dps = 0), (f.hit = 0));
      step(s, [{ t: 'duelPlace', seat: 1, unit: s.units[0].id, cell: DUEL_CELLS.findIndex((_, i) => isFrontCell(i)) }, { t: 'duelStart', seat: 1 }]);
      for (let i = 0; i < 400 && s.duel && s.duel.phase !== 'exit'; i++) step(s, []);
      if (!(d.sub.dmg.total[0] > 0)) silent.push(g.name);
    }
    expect(silent).toEqual([]);
  }, 60_000);

  it('a 1인 record with a duel replays by the input clock (log v2); a v1 log still replays without duels', async () => {
    // seed 26: a duel in round 21. The log as the client keeps it: [clock, command]
    const s = createSim(26, 'solo');
    expect(duelComesAt(26, 21)).toBe(true);
    const log: LogEntry[] = [];
    let placed = false;
    while (s.round < 23 || s.duel) {
      const cmds: Command[] = [];
      if (s.duel?.phase === 'place' && !placed && s.duel.t > 30) {
        placed = true;
        const gens = fieldGenerals(s).slice(0, s.duel.n);
        gens.forEach((u, i) => cmds.push({ t: 'duelPlace', seat: 1, unit: u.id, cell: i }));
        cmds.push({ t: 'duelStart', seat: 1 });
      } else if (!s.duel && s.tick % 5 === 0) {
        const c = smartBotCommand(s, 0, 1);
        if (c) cmds.push(c);
      }
      for (const c of cmds) {
        const { seat: _seat, ...rest } = c as Command & { seat: number };
        log.push([clockOf(s), rest as LogEntry[1]]);
      }
      step(s, cmds);
      if (s.phase === 'lost') break;
    }
    expect(placed).toBe(true);
    expect(s.duels?.n).toBe(1);
    const claim = { round: s.round, won: false, conquered: false, dmg: s.dmg.total[0], kills: s.kills[0] };
    const base = { seed: 26, easy: false, ticks: clockOf(s), log: await packLog(log), t0: 0, at: 10_000_000, claim };
    const input = [{ id: 'v2', ...base, lv: 2 }, { id: 'v1', ...base }];
    const root = path.resolve(import.meta.dirname, '..');
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules/tsx/dist/cli.mjs'), path.join(root, 'scripts/replay-run.ts')], { input: JSON.stringify(input), encoding: 'utf8' });
    expect(r.status).toBe(0);
    const out = Object.fromEntries((JSON.parse(r.stdout) as { id: string; ok: boolean; why: string }[]).map((x) => [x.id, x.ok ? 'ok' : x.why]));
    expect(out.v2).toBe('ok'); // (v1: the same inputs without the duel go elsewhere; it only has to run)
  }, 60_000);

  it('leaves the duel time out of 정복 시간 (x1 frames, at most a whole duel each)', () => {
    expect(duelMs(undefined)).toBe(0);
    expect(duelMs({ duel: { n: 1, w: 1, d: 0, f: 260 } })).toBe(10_000); // 260 frames at x1 (20 TPS x 1.3) = 10 s
    expect(duelMs({ duel: { n: 1, w: 0, d: 0, f: 1e6 } })).toBeLessThan(60_000); // capped
  });

  it('has 50 champions, 5 per enemy faction, none of them a player general', () => {
    const names = new Set(allDefs().map((d) => d.name));
    expect(CHAMPIONS).toHaveLength(50);
    for (let t = 0; t < BALANCE.factions.length; t++) expect(CHAMPIONS.filter((c) => c.theme === t)).toHaveLength(5);
    expect(CHAMPIONS.filter((c) => names.has(c.name))).toEqual([]);
    for (const c of CHAMPIONS) for (const p of c.pair ?? []) expect(names.has(p)).toBe(true);
  });

  it('records duels: fought / won and the champions met / beaten; the win-rate ranking from 10 duels, ties: more duels', () => {
    const sum = (n: number, w: number, m: string[] = [], b: string[] = []) =>
      ({ round: 30, won: false, kills: [100], dmg: { total: [1000], round: [0], byDef: [{}] }, stats: { draws: [5], firstAncient: [0], killsAt: [[0]], drawsAt: [[0]] }, duel: { n, w, d: 1, f: 900, m, b } }) as unknown as GameSummary;
    expect(validSummary(sum(2, 1, ['lijue'], ['lijue']), -1, 1)).toBeTruthy();
    expect(validSummary(sum(2, 3), -1, 1)).toBeNull(); // more wins than duels
    expect(validSummary(sum(1, 0, ['nobody']), -1, 1)).toBeNull(); // not a champion
    const pr: Profile = emptyProfile('a1', 'A');
    for (const s of [sum(4, 3, ['lijue', 'guosi'], ['lijue']), sum(5, 2, ['guosi'], ['guosi'])]) addGame(pr, gameRecords(s, [{ pub: 'a1', nick: 'A', seat: 1, joinRound: 0, playMs: 600_000 }], 1)[0]);
    expect(pr.duel).toEqual([9, 5]);
    expect(pr.champ).toEqual({ lijue: 2, guosi: 2 });
    expect(duelValue(pr)).toBeNull(); // 9 duels: not ranked yet
    pr.duel = [10, 6];
    const other = { ...emptyProfile('b2', 'B'), games: 3, duel: [20, 12] as [number, number] };
    const h = updateHof(updateHof(emptyHof(), pr), other);
    expect(h.duel?.map((r) => [r.pub, r.v, r.n])).toEqual([['b2', 600, 20], ['a1', 600, 10]]);
    expect(RECORDS.duelMin).toBe(10);
  });
});

// 2인 경쟁: each player's own road and castle, the whole co-op wave each (the 2-player balance), own gold, own draws,
// own upgrades at the base prices, synergies on their own field; the first castle to fall loses (same tick: 무승부).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { activeSynergies, createSim, GEO, GEOVS, gamePace, hashState, roundAllowance, smartBotCommand, step, synergy, TPS, upgradeCost, vsBacklog, vsPaused, vsWaveLeft, type Command, type SimEvent, type SimState, type TeamId } from '../src/sim';
import { emptyProfile, recordVs, vsResults, hofVsKey, profileKey, myVsRanks, type HofVs, type KV, type Profile } from '../src/net/records';
import { newBook, setMode, sit, startGame, seatCount } from '../src/net/seats';

/** Step until round r has started (the wave of round r is s.wave). 2인 경쟁 has no 다음 웨이브: every enemy is
 *  cleared at once, so the race moves the rounds on. */
function toRound(s: SimState, r: number) {
  while (s.round < r) {
    if (s.mode === 'vs') s.enemies = [];
    step(s, s.mode === 'vs' ? [] : [{ t: 'advance', seat: 1 }]);
  }
}

/** One tick; `clear`: the sides whose enemies all die at once (a perfect defence); castles kept up. */
function tickVs(s: SimState, clear: TeamId[]): SimEvent[] {
  s.enemies = s.enemies.filter((e) => !clear.includes(e.side as TeamId));
  const ev = step(s);
  s.castles = [100, 100];
  return ev;
}

describe('2인 경쟁 sim', () => {
  it('two separate halves: each road ends at its own castle, no center cells', () => {
    expect(GEOVS.centerCells).toEqual([]);
    expect(GEOVS.castles).toHaveLength(2);
    GEOVS.paths.forEach((p, i) => expect(p.points[p.points.length - 1]).toEqual(GEOVS.castles![i]));
    expect(GEOVS.paths[0].points.every((q) => q.x < GEO.zoneOffsetX[1])).toBe(true); // the left road stays on the left
    const s = createSim(7, 'vs');
    expect(s.castles).toEqual([100, 100]);
    expect(s.fellAt).toEqual([-1, -1]);
  });

  it('each player gets the whole co-op wave: twice the entries, the same HP and tiers as 2인 협동', () => {
    const co = createSim(5);
    const vs = createSim(5, 'vs');
    toRound(co, 7);
    toRound(vs, 7);
    expect(vs.wave.length).toBe(co.wave.length * 2);
    const hp = (w: SimState['wave']) => w.reduce((a, x) => a + x.hp, 0);
    expect(hp(vs.wave)).toBe(hp(co.wave) * 2); // each player: both co-op sides' enemies
    // the 2-player balance, never the 4-player one: pace, HP steps
    expect(gamePace(vs, 55)).toBe(gamePace(co, 55));
    expect(gamePace(vs, 55)).toBeCloseTo(gamePace({}, 55));
    // gold: both sides' round shares (2 x the co-op side's), flat in rounds 1-5
    expect(roundAllowance(12, 'vs')).toBe(2 * roundAllowance(12));
    const shares = vs.wave.reduce((a, x) => a + x.share, 0);
    expect(shares).toBe(roundAllowance(7, 'vs') * 100);
  });

  it('a boss round: each player their own boss with the co-op boss HP, on their own road', () => {
    const s = createSim(9, 'vs');
    toRound(s, 10);
    for (let i = 0; i < 5; i++) step(s);
    const bosses = s.enemies.filter((e) => e.tier === 'boss');
    expect(bosses.map((b) => b.side).sort()).toEqual([0, 1]);
    const co = createSim(9);
    toRound(co, 10);
    for (let i = 0; i < 5; i++) step(co);
    const coBoss = co.enemies.find((e) => e.tier === 'boss')!;
    expect(bosses[0].maxHp).toBe(coBoss.maxHp);
  });

  it('the first castle to fall loses; the winner plays on; nothing spawns on the fallen road', () => {
    const s = createSim(3, 'vs');
    toRound(s, 2);
    s.castles![1] = 1;
    // an enemy of player 2 at the end of their road
    s.enemies.push({ id: 9999, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 50, maxHp: 50, dist: GEOVS.paths[1].length - 0.01, x: 0, y: 0, area: 1, slowTicks: 0, slow: 0 });
    step(s);
    expect(s.castles![1]).toBe(0);
    expect(s.vsWinner).toBe(0);
    expect(s.phase).toBe('running');
    expect(s.enemies.some((e) => e.side === 1)).toBe(false);
    toRound(s, 4);
    for (let i = 0; i < 200; i++) step(s);
    expect(s.enemies.some((e) => e.side === 1)).toBe(false);
    expect(s.enemies.some((e) => e.side === 0)).toBe(true);
    // a fallen player's commands do nothing
    const coins = s.teams[1].coins;
    s.teams[1].coins = 100;
    step(s, [{ t: 'draw', seat: 2 }]);
    expect(s.units.filter((u) => u.team === 1).length).toBe(0);
    s.teams[1].coins = coins;
    // the winner falls later: the result stays, the game ends
    s.castles![0] = 1;
    s.enemies.push({ id: 9998, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 50, maxHp: 50, dist: GEOVS.paths[0].length - 0.01, x: 0, y: 0, area: 0, slowTicks: 0, slow: 0 });
    step(s);
    expect(s.vsWinner).toBe(0);
    expect(s.phase).toBe('lost');
  });

  it('both castles on the same tick: 무승부', () => {
    const s = createSim(4, 'vs');
    toRound(s, 2);
    s.castles = [1, 1];
    for (const side of [0, 1]) s.enemies.push({ id: 9990 + side, side, tier: 'normal', category: 'sword', faction: 0, hp: 50, maxHp: 50, dist: GEOVS.paths[side].length - 0.01, x: 0, y: 0, area: side, slowTicks: 0, slow: 0 });
    step(s);
    expect(s.vsWinner).toBe(-1);
    expect(s.phase).toBe('lost');
  });

  it('surrender: that player loses at once (no vote)', () => {
    const s = createSim(4, 'vs');
    toRound(s, 2);
    step(s, [{ t: 'surrender', seat: 1 }]);
    expect(s.vsWinner).toBe(1);
    expect(s.fellAt![0]).toBeGreaterThanOrEqual(0);
    expect(s.phase).toBe('running');
  });

  it('upgrades: each player their own lines at the base (1-player) prices; the upmode command is not needed', () => {
    const s = createSim(4, 'vs');
    const U = BALANCE.upgrades;
    expect(upgradeCost(s, 0, 0)).toBe(U.baseCost[0]);
    step(s); // (the game's first tick: round 1's start gold, BALANCE.duo.startGold)
    s.teams[0].coins = 100;
    step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([1, 0]);
    expect(100 - s.teams[0].coins).toBe(U.baseCost[0]);
    expect(upgradeCost(s, 0, 0)).toBe(U.baseCost[0] + U.costPerLevel[0]);
  });

  it("진영 시너지 counts and applies on each player's own field only", () => {
    const s = createSim(4, 'vs');
    const shu = ['관우', '장비', '유비', '조운', '마초'];
    shu.forEach((n, i) => s.units.push({ id: 500 + i, team: 1, def: `g:${n}`, cell: i, slot: -1, cooldown: 0 }));
    expect(activeSynergies(s, 1).length).toBe(1);
    expect(activeSynergies(s, 0).length).toBe(0);
    expect(synergy(s, 1).atk).toBeGreaterThan(0);
    expect(synergy(s, 0).atk).toBe(0); // player 1's units get nothing from player 2's field
    const co = createSim(4);
    shu.forEach((n, i) => co.units.push({ id: 500 + i, team: 1, def: `g:${n}`, cell: i, slot: -1, cooldown: 0 }));
    expect(synergy(co, 0).atk).toBe(synergy(co, 1).atk); // co-op: everyone's (as before)
  });

  it('draws: each player their own luck (the other player drawing does not change mine)', () => {
    const play = (otherDraws: boolean) => {
      const s = createSim(12, 'vs');
      s.teams[0].coins = s.teams[1].coins = 1000;
      const mine: string[] = [];
      for (let i = 0; i < 8; i++) {
        const cmds: Command[] = [{ t: 'draw', seat: 1 }];
        if (otherDraws) cmds.push({ t: 'draw', seat: 2 });
        for (const e of step(s, cmds)) if (e.e === 'draw' && e.team === 0) mine.push(e.def);
        s.units = s.units.filter((u) => u.cell >= 0); // keep the barracks free
      }
      return mine;
    };
    expect(play(true)).toEqual(play(false));
  });

  it('the race: the first player to clear their wave brings the next round for both, after the short pause', () => {
    const s = createSim(11, 'vs');
    toRound(s, 3);
    const start = s.tick;
    let race: SimEvent | undefined;
    // player 1 kills everything, player 2 does nothing
    while (s.round === 3) {
      const ev = tickVs(s, [0]);
      race ??= ev.find((e) => e.e === 'raceClear');
    }
    expect(race).toEqual({ e: 'raceClear', team: 0, round: 3 });
    const took = s.tick - start;
    expect(took).toBeLessThan(BALANCE.rounds.seconds * TPS); // well before the round timer
    expect(took).toBeGreaterThanOrEqual(BALANCE.rounds.vsMinSeconds * TPS); // never before the floor
    // the slower player keeps their leftovers of round 3 while round 4 comes
    expect(s.enemies.some((e) => e.side === 1 && e.r === 3)).toBe(true);
    expect(vsWaveLeft(s, 0)).toBe(s.wave.length);
  });

  it('no round before vsMinSeconds, even when a wave is cleared at once', () => {
    const s = createSim(12, 'vs');
    toRound(s, 2);
    const start = s.tick;
    while (s.round === 2) tickVs(s, [0, 1]);
    expect(s.tick - start).toBeGreaterThanOrEqual(BALANCE.rounds.vsMinSeconds * TPS);
  });

  it('two unfinished waves on a road: no round starts (the timer neither) until that player is down to one', () => {
    const s = createSim(13, 'vs');
    toRound(s, 3);
    while (s.round === 3) tickVs(s, [0]); // player 2 lets round 3 pile up
    expect(s.round).toBe(4);
    while (s.wave.length > s.waveSpawned) tickVs(s, [0]);
    // stop player 2's enemies walking (they would leak and clear the road): hold them where they are
    const hold = () => s.enemies.forEach((e) => e.side === 1 && (e.stunTicks = 10));
    hold();
    expect(vsBacklog(s, 1)).toBe(2);
    expect(vsPaused(s)).toBe(true);
    for (let i = 0; i < (BALANCE.rounds.seconds + 10) * TPS; i++) {
      hold();
      tickVs(s, [0]);
    }
    expect(s.round).toBe(4); // well past the 40 s timer: still round 4
    // player 2 clears round 3's leftovers: down to one wave, so the waiting round starts at once (its timer ran out)
    s.enemies = s.enemies.filter((e) => !(e.side === 1 && e.r === 3));
    expect(vsPaused(s)).toBe(false);
    tickVs(s, [0]);
    expect(s.round).toBe(5);
  });

  it('다음 웨이브 does nothing in 경쟁', () => {
    const s = createSim(14, 'vs');
    toRound(s, 2);
    const r = s.round;
    step(s, [{ t: 'advance', seat: 1 }]);
    expect(s.round).toBe(r);
  });

  it('two smart bots play a whole game deterministically; someone wins', () => {
    const run = () => {
      const s = createSim(1001, 'vs');
      while ((s.phase === 'prep' || s.phase === 'running') && s.vsWinner === undefined) {
        const cmds: Command[] = [];
        for (const [i, team] of ([0, 1] as TeamId[]).entries()) {
          if ((s.tick + i * 2) % 5 !== 0) continue;
          const c = smartBotCommand(s, team, (team + 1) as 1 | 2);
          if (c) cmds.push(c);
        }
        step(s, cmds);
      }
      return s;
    };
    const a = run();
    expect(hashState(a)).toBe(hashState(run()));
    expect(a.vsWinner).toBeDefined();
    // co-op games keep their state keys (no 경쟁 fields): their hashes are as before
    const co = createSim(1001);
    step(co);
    for (const k of ['castles', 'fellAt', 'vsWinner', 'drawRng', 'realmVs', 'chibiVs']) expect(k in co).toBe(false);
  }, 30_000);
});

describe('2인 경쟁 records and room', () => {
  it('results go to 경쟁 승·패·무 only, in one profile write each + the 경쟁 rankings', async () => {
    const map = new Map<string, unknown>();
    let puts = 0;
    const kv: KV = {
      get: async <T,>(k: string) => structuredClone(map.get(k)) as T | undefined,
      put: async <T,>(k: string, v: T) => {
        puts++;
        map.set(k, structuredClone(v));
      },
    };
    const before = Object.assign(emptyProfile('a', 'A'), { games: 3, dmgSum: 900, clears: 1 });
    map.set(profileKey('a'), before);
    map.set(hofVsKey(), { wins: [], rate: [], all: { wins: [], rate: [] } } satisfies HofVs);
    const rows = vsResults(0, [{ pub: 'a', nick: 'A', seat: 1 }, { pub: 'b', nick: 'B', seat: 2 }]);
    expect(rows.map((r) => r.res)).toEqual([0, 1]);
    expect(await recordVs(kv, rows)).toBe(4); // 2 profiles + 1 new name (B) + the rankings
    expect(puts).toBe(4);
    const a = map.get(profileKey('a')) as Profile;
    expect(a.vs).toEqual([1, 0, 0]);
    expect([a.games, a.dmgSum, a.clears]).toEqual([3, 900, 1]); // the co-op record is untouched
    expect((map.get(profileKey('b')) as Profile).vs).toEqual([0, 1, 0]);
    const h = map.get(hofVsKey()) as HofVs;
    expect(h.wins.map((r) => [r.pub, r.v])).toEqual([['a', 1], ['b', 0]]);
    expect(h.rate).toEqual([]); // 10 games first
    expect(myVsRanks(h.all, a.vs)!.wins.rank).toBe(1);
    expect(vsResults(-1, [{ pub: 'a', nick: 'A', seat: 1 }, { pub: 'b', nick: 'B', seat: 2 }]).map((r) => r.res)).toEqual([2, 2]);
    // started alone (the other castle undefended): practice, no 승패
    expect(vsResults(0, [{ pub: 'a', nick: 'A', seat: 1 }])).toEqual([]);
  });

  it('a 경쟁 room has two seats; the host can pick it before a game', () => {
    const b = newBook();
    expect(setMode(b, 'vs')).toEqual([]);
    expect(b.mode).toBe('vs');
    expect(seatCount(b)).toBe(2);
    sit(b, 'a', 'A', 1, 0);
    startGame(b);
    expect(setMode(b, 2)).toBeNull(); // not during a game
  });
});

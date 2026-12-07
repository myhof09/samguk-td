// 증강 개인 records: the plausibility floor of mode 5 (no twins, its own HP) must not cut an honest game; 다음 웨이브 spam
// still is cut; a verified claim raises a best round that was cut below it.
import { describe, expect, it } from 'vitest';
import { AUG_GENERALS } from '../config/augment';
import { dailyPlausibleRound } from '../src/net/daily';
import { addGame, emptyProfile, gameRecords, hofKeyOf, profileKey, raiseVerifiedBest, raiseVerifiedGame, recordGames, type EndPlayer, type GameDetail, type GameSummary, type Hof, type KV, type Profile } from '../src/net/records';
import { createSim, step, type Command } from '../src/sim';
import { smartChoice } from '../scripts/aug-bal';

/** A smart-bot game to its end (or round 40): the numbers a record would carry. */
function game(seed: number) {
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: AUG_GENERALS[seed % 20].name }]);
  const marks: { round: number; kills: number; dmg: number }[] = [];
  let last = 0;
  while (s.phase !== 'lost' && s.phase !== 'won' && s.round < 40) {
    const cmds: Command[] = [];
    const ag = s.ag!;
    if (ag.off && s.tick - ag.off.at === 40) {
      const ch = smartChoice(ag);
      cmds.push('pick' in ch ? { t: 'augPick', seat: 1, i: ch.pick } : { t: 'augReroll', seat: 1, i: ch.reroll });
    }
    step(s, cmds);
    if (s.round !== last) marks.push({ round: (last = s.round), kills: s.kills[0], dmg: s.dmg.total[0] });
  }
  marks.push({ round: s.round, kills: s.kills[0], dmg: s.dmg.total[0] });
  return marks;
}

describe('증강 개인 plausible round', () => {
  it('never cuts an honest game (every round start and the end), but cuts 다음 웨이브 spam', () => {
    for (const seed of [108, 115]) for (const m of game(seed)) expect(dailyPlausibleRound(m.round, m.kills, m.dmg, 5)).toBe(m.round);
    expect(dailyPlausibleRound(60, 30, 1e6, 5)).toBeLessThan(10);
    expect(dailyPlausibleRound(100, 400, 1e12, 5)).toBeLessThan(40); // some kills, far too little damage / kills for 100
  });
  it('the 1인 floor (twins, normal HP) is what cut them: a mode-5 game is above it in damage terms', () => {
    const m = game(108).at(-1)!;
    expect(dailyPlausibleRound(m.round, m.kills, m.dmg, 5)).toBeGreaterThanOrEqual(dailyPlausibleRound(m.round, m.kills, m.dmg, 1));
  });
});

describe('raiseVerifiedBest', () => {
  it('raises the aug best round to a verified claim, never lowers it, ignores other modes', () => {
    const pr = emptyProfile('p', 'n');
    pr.aug = { ...emptyProfile('p', 'n'), games: 3, bestRound: 28, bestRoundAt: 100 };
    expect(raiseVerifiedBest(pr, 5, 43, 200)).toBe(true);
    expect([pr.aug.bestRound, pr.aug.bestRoundAt]).toEqual([43, 200]);
    expect(raiseVerifiedBest(pr, 5, 40, 300)).toBe(false);
    expect(raiseVerifiedBest(pr, 1, 99, 300)).toBe(false);
    expect(pr.bestRound).toBe(0);
  });
});

describe('raiseVerifiedGame', () => {
  const det = (round: number, at = 100): GameDetail => ({ v: 1, nick: 'n', mode: 5, at, round, res: 'lose', ms: 1, team: 0, tot: 1, sol: 0, g: '', rd: '', rl: '' });
  const claim = { round: 43, won: false, conquered: false };
  it('patches the stored detail and the profile row of that game to the claim, never lowers, other games stay', () => {
    const pr = emptyProfile('p', 'n');
    const g = gameRecords(sum(28), [P('p')], 100)[0];
    pr.aug = addGame(emptyProfile('p', 'n'), g);
    pr.aug.last.push({ ...g.row, at: 50, round: 20 });
    const d = det(28);
    expect(raiseVerifiedGame(pr, d, claim, 100)).toBe(true);
    expect([d.round, d.res, pr.aug.last[0].round, pr.aug.last[1].round]).toEqual([43, 'lose', 43, 20]);
    expect(pr.aug.lossAt[43]).toBe(1);
    expect(pr.aug.lossAt[28]).toBe(0);
    const again = det(60);
    expect(raiseVerifiedGame(pr, again, claim, 100)).toBe(false); // lower claim: nothing moves
    expect(again.round).toBe(60);
    const other = det(10, 7);
    raiseVerifiedGame(pr, other, claim, 100); // another game's detail (at differs): untouched
    expect(other.round).toBe(10);
  });
});

// 2-player party: each member plays their own room (its own sim, one seat), so each room records only its own player
const sum = (round: number): GameSummary => {
  const s = createSim(5, 'solo', false, false, true);
  return { round, won: false, kills: s.kills.slice(0, 1), dmg: s.dmg, stats: s.stats };
};
const P = (pub: string): EndPlayer => ({ pub, nick: pub.toUpperCase(), seat: 1, joinRound: 0, playMs: 60_000 });
describe('party members record apart', () => {
  it('two rooms, two players: each has their own aug profile and ranking row; one leaving early changes nothing for the other', async () => {
    const m = new Map<string, unknown>();
    const kv: KV = { get: async <T,>(k: string) => m.get(k) as T | undefined, put: async (k, v) => void m.set(k, v) };
    await recordGames(kv, gameRecords(sum(41), [P('a')], 1000), 0, 5);
    await recordGames(kv, gameRecords(sum(3), [P('b')], 1001), 0, 5); // left early
    const a = m.get(profileKey('a', 0)) as Profile;
    const b = m.get(profileKey('b', 0)) as Profile;
    expect([a.aug?.bestRound, b.aug?.bestRound, a.aug?.games, b.aug?.games]).toEqual([41, 3, 1, 1]);
    expect(Object.keys(a.mates ?? {})).toEqual([]);
    const h = m.get(hofKeyOf(5, 0)) as Hof;
    expect(h.round!.map((r) => [r.pub, r.v])).toEqual([['a', 41], ['b', 3]]);
  });
});

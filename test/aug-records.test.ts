// 증강 개인 records: the plausibility floor of mode 5 (no twins, its own HP) must not cut an honest game; 다음 웨이브 spam
// still is cut; a verified claim raises a best round that was cut below it.
import { describe, expect, it } from 'vitest';
import { AUG_GENERALS } from '../config/augment';
import { dailyPlausibleRound } from '../src/net/daily';
import { emptyProfile, raiseVerifiedBest } from '../src/net/records';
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

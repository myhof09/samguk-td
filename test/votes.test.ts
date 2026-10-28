// Room votes (항복, 다음 웨이브) count the players seated in this game right now, not the room's seats: one seated
// player decides at once (2-player and 4-player rooms), a leaver never blocks a vote. 강화 환불 for a player alone in
// the game: every level is theirs (the room marks the command solo).
import { describe, expect, it } from 'vitest';
import { alone, drop, newBook, setMode, sit, stand, startGame, votePasses, voters } from '../src/net/seats';
import { createSim, step, upgradeBuyers } from '../src/sim';
import { BALANCE } from '../config/balance';

const room = (mode: 2 | 4, seated: number) => {
  const b = newBook();
  if (mode === 4) setMode(b, 4);
  for (let i = 1; i <= seated; i++) expect(sit(b, `p${i}`, `P${i}`, i, i)).toBe('');
  startGame(b);
  return b;
};

describe('room votes: the seated players only', () => {
  for (const mode of [2, 4] as const)
    it(`${mode}-player room with 1 seated: one vote passes (surrender, next wave)`, () => {
      const b = room(mode, 1);
      expect(voters(b)).toEqual(['p1']);
      expect(votePasses(b, new Set())).toBe(false);
      expect(votePasses(b, new Set(['p1']))).toBe(true);
      expect(alone(b)).toBe(true);
    });

  it('4-player room with 2 and 3 seated: every seated player, not 4', () => {
    for (const n of [2, 3]) {
      const b = room(4, n);
      const all = new Set(voters(b));
      expect(all.size).toBe(n);
      expect(votePasses(b, all)).toBe(true);
      expect(votePasses(b, new Set([...all].slice(1)))).toBe(false);
      expect(alone(b)).toBe(false);
    }
  });

  it('2/2: both must vote; a vote of someone not seated (spectator) does not count', () => {
    const b = room(2, 2);
    expect(votePasses(b, new Set(['p1']))).toBe(false);
    expect(votePasses(b, new Set(['p1', 'spec']))).toBe(false);
    expect(votePasses(b, new Set(['p1', 'p2']))).toBe(true);
  });

  it('someone leaves mid-game: the recount passes on the remaining votes (dropped on hold: not counted)', () => {
    const b = room(4, 3);
    const votes = new Set(['p1', 'p2']);
    expect(votePasses(b, votes)).toBe(false);
    drop(b, 'p3', 1000); // connection lost (seat held 30 s): not a voter
    expect(votePasses(b, votes)).toBe(true);
    const c = room(2, 2);
    expect(votePasses(c, new Set(['p2']))).toBe(false);
    stand(c, 'p1'); // left: p2 is alone now
    expect(votePasses(c, new Set(['p2']))).toBe(true);
    expect(alone(c)).toBe(true);
  });
});

describe('sim: the sealed room commands', () => {
  it('surrender ends the game; advance starts the next round at once', () => {
    const s = createSim(5);
    while (s.round < 1) step(s, []);
    step(s, [{ t: 'advance', seat: 1 }]);
    expect(s.round).toBe(2);
    step(s, [{ t: 'surrender', seat: 1 }]);
    expect(s.phase).toBe('lost');
  });
});

describe('강화 환불 for a player alone (2-player shared upgrades)', () => {
  const bought = () => {
    const s = createSim(7);
    s.teams[0].coins = s.teams[1].coins = 500;
    step(s, [{ t: 'upgrade', seat: 1, group: 0 }]);
    step(s, [{ t: 'upgrade', seat: 2, group: 0 }]); // the partner's level on top (then the partner left)
    return s;
  };

  it('solo: refunds the top level whoever bought it, 80% to them', () => {
    const s = bought();
    const coins = s.teams[0].coins;
    const ev = step(s, [{ t: 'refund', seat: 1, group: 0, solo: true }]);
    expect(ev.find((e) => e.e === 'reject')).toBeUndefined();
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([1, 1]);
    expect(s.teams[0].coins).toBe(coins + Math.floor(12 * BALANCE.upgrades.refundRate));
    step(s, [{ t: 'refund', seat: 1, group: 0, solo: true }]);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([0, 0]);
    expect(upgradeBuyers(s, 0)).toEqual([]);
  });

  it('2/2: only the top level buyer; the other gets the reason', () => {
    const s = bought();
    const ev = step(s, [{ t: 'refund', seat: 1, group: 0 }]);
    expect(ev.find((e) => e.e === 'reject')).toMatchObject({ reason: '맨 위 단계를 산 사람만 되돌릴 수 있어요' });
    expect(s.teams[0].upgrades[0]).toBe(2);
    step(s, [{ t: 'refund', seat: 2, group: 0 }]);
    expect(s.teams.map((t) => t.upgrades[0])).toEqual([1, 1]);
  });

  it('4-player alone: own lines, refund as before', () => {
    const s = createSim(8, 4);
    s.teams[0].coins = 500;
    step(s, [{ t: 'upgrade', seat: 1, group: 1 }]);
    const coins = s.teams[0].coins;
    step(s, [{ t: 'refund', seat: 1, group: 1, solo: true }]);
    expect(s.teams[0].upgrades[1]).toBe(0);
    expect(s.teams[0].coins).toBe(coins + Math.floor(BALANCE.upgrades.baseCost[1] * BALANCE.upgrades.refundRate));
  });
});

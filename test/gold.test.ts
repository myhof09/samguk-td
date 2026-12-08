// Gold from kills (fixed point, hundredths): a round's income is spread over its enemies; the whole round killed =
// the old flat allowance; bosses pay both teams their round; leaks pay nothing.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { addGold, createSim, splitInt, step, type SimState } from '../src/sim';

const income = BALANCE.rounds.allowanceBase * 100;
/** 2인 / 4인 협동: gold gained x BALANCE.coopGoldMult (addGold, hundredths floored). */
const co = (h: number) => Math.floor((h * Math.round(BALANCE.coopGoldMult * 100)) / 100);
/** 2인 협동: a start gold part x BALANCE.coopStartMult (rounded). */
const sg = (n: number) => Math.round(n * BALANCE.coopStartMult);

describe('gold from kills', () => {
  it('shares of a round add up exactly (hundredths, any wave size)', () => {
    for (const n of [1, 3, 7, 33, 120]) {
      let sum = 0;
      for (let k = 0; k < n; k++) sum += splitInt(income, n, k);
      expect(sum).toBe(income);
    }
  });

  it('fractions carry over into whole coins', () => {
    const s = createSim(1);
    const c0 = s.teams[0].coins;
    let whole = 0;
    for (let i = 0; i < 7; i++) whole += addGold(s, 0, 33); // 2.31 coins (x coopGoldMult a call)
    const exp = Math.floor((7 * co(33)) / 100);
    expect(whole).toBe(exp);
    expect(s.teams[0].coins).toBe(c0 + exp);
    expect(s.teams[0].coinFrac).toBe(7 * co(33) - exp * 100);
  });

  const toRound = (s: SimState, r: number) => {
    while (s.round < r) {
      step(s, []);
      s.castleHp = BALANCE.castle.hp; // nobody defends: keep the castle up
    }
  };

  it('rounds 1-5 pay the round income at their start; later waves carry it as shares summing to it exactly', () => {
    const s = createSim(5);
    expect(s.nextWave.reduce((a, x) => a + x.share, 0)).toBe(0); // round 1
    const c0 = s.teams[0].coins * 100 + s.teams[0].coinFrac;
    toRound(s, 1);
    expect(s.teams[0].coins * 100 + s.teams[0].coinFrac - c0).toBe(co(income) + sg(BALANCE.duo.startGold[0]) * 100); // flat at round 1's start (+ round 1's start gold)
    toRound(s, BALANCE.rounds.flatAllowanceRounds);
    expect(s.nextWave.reduce((a, x) => a + x.share, 0)).toBe(income); // round 6: with the kills
  });

  it('a whole round killed = the round income per team (+ tier coins); a leaked enemy pays nothing', () => {
    const s: SimState = createSim(9);
    // run to round 2 with nobody on the field: every enemy of round 1 leaks
    const c0 = s.teams.map((T) => T.coins * 100 + T.coinFrac);
    const R = BALANCE.rounds.flatAllowanceRounds + 2; // round 7 (rounds 1-5 pay flat; round 6's enemies leak)
    let old = new Set<number>();
    while (s.round < R) {
      old = new Set(s.enemies.map((e) => e.id)); // the last round's enemies (some still walking when R starts)
      step(s, []);
      s.castleHp = BALANCE.castle.hp;
    }
    // only the flat payments of rounds 1-5 came in: every leaked enemy of round 6 paid nothing
    const startGold = BALANCE.duo.startGold.slice(0, R - 1).reduce((a, n) => a + sg(n), 0) * 100; // (rounds 1-6's start gold)
    expect(s.teams.map((T) => T.coins * 100 + T.coinFrac)).toEqual(c0.map((c) => c + BALANCE.rounds.flatAllowanceRounds * co(income) + startGold));
    // kill every enemy as it spawns (as if a unit of that side's team hit it): the round pays its income
    const before = s.teams.map((T) => T.coins * 100 + T.coinFrac);
    const tierCoins = [0, 0];
    const got = [0, 0]; // (each kill floored on its own after x coopGoldMult)
    const round = s.round;
    s.enemies = s.enemies.filter((e) => !old.has(e.id)); // only this round's spawns count
    while (s.round === round) {
      for (const e of s.enemies) {
        if (e.hp <= 0) continue;
        tierCoins[e.side] += (e.coins ?? 0) * 100;
        e.hp = 0;
        // the sim's own kill path: let the step remove it; credit like a kill of the side's team
        addGold(s, e.side, (e.coins ?? 0) * 100 + (e.share ?? 0));
        got[e.side] += co((e.coins ?? 0) * 100 + (e.share ?? 0));
      }
      step(s, []);
    }
    for (const t of [0, 1]) expect(s.teams[t].coins * 100 + s.teams[t].coinFrac - before[t]).toBe(got[t]);
    for (const t of [0, 1]) expect(Math.abs(got[t] - co(income + tierCoins[t]))).toBeLessThan(s.enemies.length + 200); // ~ x1.2 of the round
  });

  it('the one boss pays BOTH teams the round share and the boss coins; a leaked boss pays nothing', async () => {
    const { killEnemyForTest } = await import('../src/sim/sim');
    const s = createSim(3);
    s.round = 10;
    const boss = { id: s.nextId++, side: 0 as const, tier: 'boss' as const, category: 'sword' as const, faction: 0, hp: 1, maxHp: 1, dist: 0, x: 0, y: 0, area: 'A' as never, slowTicks: 0, slow: 0, coins: BALANCE.enemies.killCoins.boss, share: income };
    const before = s.teams.map((T) => T.coins);
    const ev = killEnemyForTest(s, 1, boss); // 청군 lands the kill
    for (const t of [0, 1]) expect(s.teams[t].coins - before[t]).toBe(Math.floor(co(income + BALANCE.enemies.killCoins.boss * 100) / 100));
    const k = ev.find((e) => e.e === 'kill');
    expect(k && k.e === 'kill' && k.side?.team).toBe(0); // the other team's coins pop too
  });

  it('a boss round has ONE boss: side 0 (A loop, bridge, B loop, corridor) with twice the HP of one boss', () => {
    const s = createSim(8);
    while (s.round < 10) {
      step(s, []);
      s.castleHp = BALANCE.castle.hp;
    }
    const want = s.wave[0].hp * 2;
    for (let i = 0; i < 40; i++) step(s, []);
    const bosses = s.enemies.filter((e) => e.tier === 'boss');
    expect(bosses.length).toBe(1);
    expect(bosses[0].side).toBe(0);
    expect(bosses[0].maxHp).toBe(want);
  });
});

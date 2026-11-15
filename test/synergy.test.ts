// 진영 시너지: 3+ generals of one kingdom on a player's field (이순신 counts in every kingdom) -> every unit on the map
// (both players) gets the kingdom's bonus, N% (N = the count): 촉 attack, 위 attack speed, 오 skills, 군웅 crits.
// The same kingdom on two players' fields: only the higher count applies.
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { activeSynergies, cellPos, cooldownTicks, createSim, GEO, getDef, kingdomCount, pointAt, step, synergy, type Enemy, type SimEvent, type SimState } from '../src/sim';

const put = (s: SimState, name: string, cell: number, team: 0 | 1 = 0) =>
  s.units.push({ id: s.nextId++, team, def: `g:${name}`, cell, slot: -1, cooldown: 999, born: 0 });
const SHU = ['유비', '장비', '조운', '관우', '제갈량', '마초', '강유'];
const WEI = ['조조', '하후돈', '허저', '전위', '장합', '서황'];

describe('진영 시너지', () => {
  it('every general of the Three Kingdoms has a kingdom (이순신: 조선)', () => {
    for (const g of Object.values(GENERALS).flat()) expect(g.faction, g.name).toBeTruthy();
    expect(getDef('g:이순신').faction).toBe('조선');
    expect(getDef('g:조조').faction).toBe('위');
  });

  it('nothing below 3; from 3 the kingdom effect at N%; the same kingdom twice: the higher only; barracks do not count', () => {
    const s = createSim(1);
    for (let i = 0; i < 2; i++) put(s, SHU[i], i);
    expect(synergy(s).atk).toBe(0);
    put(s, SHU[2], 2);
    expect(synergy(s).atk).toBeCloseTo(3 * BALANCE.synergy.perGeneral, 9);
    put(s, SHU[3], 3);
    put(s, SHU[4], 4);
    expect(synergy(s).atk).toBeCloseTo(5 * BALANCE.synergy.perGeneral, 9);
    for (let i = 0; i < 6; i++) put(s, WEI[i], i, 1); // the other player: 6 위
    expect(synergy(s)).toEqual({ atk: expect.closeTo(5 * BALANCE.synergy.perGeneral, 9), speed: expect.closeTo(6 * BALANCE.synergy.perGeneral, 9), skill: 0, crit: 0, range: 0, hunt: 0 });
    for (let i = 0; i < 4; i++) put(s, SHU[i], 10 + i, 1); // 4 촉 on the other field: mine (5) is higher, 5% only
    expect(synergy(s).atk).toBeCloseTo(5 * BALANCE.synergy.perGeneral, 9);
    put(s, SHU[4], 14, 1);
    put(s, SHU[5], 15, 1); // the other field now 6 촉: 6% (not 5 + 6)
    expect(synergy(s).atk).toBeCloseTo(6 * BALANCE.synergy.perGeneral, 9);
    expect(activeSynergies(s).map((a) => [a.kingdom, a.team, a.n])).toEqual([['위', 1, 6], ['촉', 1, 6]]);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:조조', cell: -1, slot: 0, cooldown: 0, born: 0 });
    expect(kingdomCount(s, 0, '위')).toBe(0);
  });

  it('이순신 counts only for 조선 (no wildcard any more); 조선 gives range, 일본 damage to rare+ enemies', () => {
    const s = createSim(5);
    put(s, '유비', 0);
    put(s, '장비', 1);
    put(s, '이순신', 2);
    expect(kingdomCount(s, 0, '촉')).toBe(2);
    expect(synergy(s).atk).toBe(0);
    expect(kingdomCount(s, 0, '조선')).toBe(1);
    const t = createSim(6);
    for (const [i, n] of ['이순신', '이성계', '권율'].entries()) put(t, n, i);
    expect(activeSynergies(t).map((a) => [a.kingdom, a.n, a.effect])).toEqual([['조선', 3, 'range']]);
    expect(synergy(t).range).toBeCloseTo(3 * BALANCE.synergy.perGeneral, 9);
    const u = createSim(7);
    for (const [i, n] of ['오다 노부나가', '우에스기 겐신', '다케다 신겐', '혼다 다다카쓰'].entries()) put(u, n, i);
    expect(synergy(u).hunt).toBeCloseTo(4 * BALANCE.synergy.perGeneral, 9);
    expect(synergy(u).range).toBe(0);
  });

  it('it reaches every unit on the map: a soldier of the other player hits 5 x perGeneral harder with my 5 촉', () => {
    const hit = (withShu: boolean) => {
      const s = createSim(2);
      s.phase = 'running';
      s.round = 3;
      s.roundTick = 400;
      s.wave = [];
      s.nextWave = [];
      if (withShu) for (let i = 0; i < 5; i++) put(s, SHU[i], 20 + i);
      s.units.push({ id: s.nextId++, team: 1, def: 's:bow:0', cell: 7, slot: -1, cooldown: 0, born: 0 });
      const q = cellPos(GEO, 1, 7);
      let d = 0;
      for (; d < GEO.paths[1].length; d += 0.05) {
        const p = pointAt(GEO.paths[1], d);
        if (Math.hypot(p.x - q.x, p.y - q.y) < 2) break;
      }
      const p = pointAt(GEO.paths[1], d);
      const e: Enemy = { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e6, slow: 1 };
      s.enemies.push(e);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 2; i++) ev.push(...step(s));
      return (ev.find((x) => x.e === 'dmg' && x.enemy === e.id) as Extract<SimEvent, { e: 'dmg' }>).amount;
    };
    expect(hit(true) / hit(false)).toBeCloseTo(1 + 5 * BALANCE.synergy.perGeneral, 2);
  });

  it('위 speeds every attack up; 군웅 crits come in at their chance', () => {
    const s = createSim(3);
    for (let i = 0; i < 6; i++) put(s, WEI[i], i);
    expect(synergy(s).speed).toBeCloseTo(6 * BALANCE.synergy.perGeneral, 9);
    expect(cooldownTicks(getDef('s:sword:0'))).toBeGreaterThan(1);
    const q = createSim(4);
    for (const [i, n] of ['여포', '안량', '공손찬', '화웅', '고순', '장수', '문추', '마등', '장임'].entries()) put(q, n, i);
    expect(synergy(q).crit).toBeCloseTo(9 * BALANCE.synergy.perGeneral, 9);
    expect(BALANCE.synergy.critMult).toBe(2);
  });
});

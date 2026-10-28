// Buffs one general's skill gives other units, for the info cards: 유비 인덕 (8 neighbours, damage), 조조 간웅의 호령
// (his zone while it lasts, attack speed), 손권 강동의 주인 (bow allies in his zone, damage), 순욱 (8 neighbours,
// attack speed) - on the receiver with the giver, and on the giver how many get it now.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { allyBuffs, buffGiven, cellPos, createSim, GEO, type SimState, type Unit } from '../src/sim';

const SK = BALANCE.skills;
const put = (s: SimState, def: string, cell: number, team = 0) => {
  const u: Unit = { id: s.nextId++, team, def: def.includes(':') ? def : `g:${def}`, cell, slot: -1, cooldown: 1e9, born: 0 };
  s.units.push(u);
  return u;
};
// a zone cell and its neighbour / a far cell (by board position)
const cells = () => {
  const n = 40;
  const at = (c: number) => cellPos(GEO, 0, c);
  const far = (a: number) => [...Array(n).keys()].find((c) => Math.abs(at(c).x - at(a).x) > 2 && Math.abs(at(c).y - at(a).y) > 2)!;
  const next = (a: number) => [...Array(n).keys()].find((c) => c !== a && Math.abs(at(c).x - at(a).x) <= 1 && Math.abs(at(c).y - at(a).y) <= 1)!;
  return { next, far };
};

describe('ally buffs on the info cards', () => {
  it('유비 인덕: the neighbour gets +15% from 유비; a far unit does not; 유비 gives it to 1', () => {
    const s = createSim(1);
    const { next, far } = cells();
    const lb = put(s, '유비', 10);
    const a = put(s, 's:sword:1', next(10));
    const b = put(s, 's:sword:1', far(10));
    expect(allyBuffs(s, a)).toEqual([{ skill: 'liubei', giver: lb.id, what: 'atk', v: SK.liubei.allyDamage }]);
    expect(allyBuffs(s, b)).toEqual([]);
    expect(allyBuffs(s, lb)).toEqual([]);
    expect(buffGiven(s, lb)).toMatchObject({ skill: 'liubei', n: 1, v: SK.liubei.allyDamage });
  });

  it('조조 간웅의 호령: only while it lasts; before that his card counts the zone allies it would reach', () => {
    const s = createSim(2);
    const cc = put(s, '조조', 10);
    const a = put(s, 's:bow:1', 3);
    const c = put(s, 's:bow:1', 22);
    expect(allyBuffs(s, a)).toEqual([]);
    expect(buffGiven(s, cc)).toMatchObject({ skill: 'caocao', n: 2, active: false });
    a.hasteTicks = c.hasteTicks = cc.hasteTicks = 30;
    expect(allyBuffs(s, a)).toEqual([{ skill: 'caocao', giver: cc.id, what: 'speed', v: SK.caocao.haste }]);
    expect(allyBuffs(s, cc)).toEqual([]); // his own cast: not from another general
    expect(buffGiven(s, cc)).toMatchObject({ n: 2, active: true });
  });

  it('손권: bow allies in his zone (+15%), not the others; 순욱: neighbours attack faster', () => {
    const s = createSim(3);
    const { next } = cells();
    const sq = put(s, '손권', 10);
    const bow = put(s, 's:bow:2', 20);
    const sword = put(s, 's:sword:2', 21);
    expect(allyBuffs(s, bow)).toEqual([{ skill: 'sunquan', giver: sq.id, what: 'atk', v: SK.sunquan.bowBonus }]);
    expect(allyBuffs(s, sword)).toEqual([]);
    expect(buffGiven(s, sq)).toMatchObject({ n: 1 });
    const xy = put(s, '순욱', 30);
    const n = put(s, 's:spear:1', next(30));
    expect(allyBuffs(s, n)).toContainEqual({ skill: 'xunyu', giver: xy.id, what: 'speed', v: SK.xunyu.haste });
    expect(buffGiven(s, xy)?.n).toBeGreaterThanOrEqual(1);
  });

  it('the other team, the barracks and units of other skills give nothing', () => {
    const s = createSim(4);
    const { next } = cells();
    put(s, '유비', 10, 1); // the other player's
    const a = put(s, 's:sword:1', next(10));
    expect(allyBuffs(s, a)).toEqual([]);
    const bench = { ...put(s, 's:sword:1', -1), slot: 0 };
    expect(allyBuffs(s, bench)).toEqual([]);
    expect(buffGiven(s, put(s, '관우', 11))).toBeNull();
  });
});

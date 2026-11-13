// 진영 통일 (BALANCE.realm): all 17 generals of a kingdom on the whole team's fields -> 위 attack speed, 촉 attack,
// 군웅 crit, 오 적벽대화 fire waves; off when one leaves, on again when all are back; 2-player and 4-player.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BALANCE, GENERALS, type EnemyTier } from '../config/balance';
import { AREA_A, cellPos, COMBO_TEST, createSim, GEO, pointAt, realmCount, realmOn, soldierKey, step, type Enemy, type SimEvent, type SimState, type Unit } from '../src/sim';

const R = BALANCE.realm;
const P = BALANCE.synergy.perGeneral;
const roster = (k: string) => Object.values(GENERALS).flat().filter((g) => g.faction === k);

function sim(mode: 2 | 4 = 2): SimState {
  const s = createSim(7, mode);
  s.phase = 'running';
  s.round = 3;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  return s;
}
function put(s: SimState, def: string, cell: number, team = 0): Unit {
  const u: Unit = { id: s.nextId++, team, def, cell, slot: -1, cooldown: 0, born: s.round };
  s.units.push(u);
  return u;
}
/** A kingdom's 17 on the fields, `split` over the teams (cell i of team i % teams), not attacking. */
function realm(s: SimState, k: string, teams = 1, from = 10): Unit[] {
  return roster(k).map((g, i) => {
    const u = put(s, `g:${g.name}`, from + Math.floor(i / teams), (i % teams) + (teams === 1 ? 1 : 0));
    u.cooldown = 1e9; // idle: no attack, no active skill (only the count matters here)
    u.skillCd = 1e9;
    return u;
  });
}
function foe(s: SimState, dist: number, tier: EnemyTier = 'normal', side = 0, hp = 1e9): Enemy {
  const p = pointAt(GEO.paths[side], dist);
  const e: Enemy = { id: s.nextId++, side, tier, category: 'sword', faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 1e6, slow: 1 };
  s.enemies.push(e);
  return e;
}
function run(s: SimState, ticks: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) ev.push(...step(s));
  return ev;
}
const P0 = cellPos(GEO, 0, 0);
function nearDist(): number {
  const path = GEO.paths[0];
  for (let d = 0; d < path.length; d += 0.05) {
    const p = pointAt(path, d);
    if (p.area === AREA_A && Math.hypot(p.x - P0.x, p.y - P0.y) < 1.5) return d;
  }
  return 0;
}

describe('진영 통일', () => {
  // the kingdom effects alone: the 17 also form 조합 (오자양장, 위의 모사 ... ) that would move / hit the test enemy
  beforeAll(() => void (COMBO_TEST.off = true));
  afterAll(() => void (COMBO_TEST.off = false));

  it('each kingdom has 17 generals in the roster; 16 of them unite it', () => {
    for (const k of R.kingdoms) expect(roster(k).length).toBe(17);
    expect(roster('조선').map((g) => g.name)).toContain('이순신');
    expect(R.need).toBe(16);
  });

  it('on with all 17 (16 is enough) over both players (2-player), off when two leave, on again (not first) when one is back', () => {
    const s = sim();
    const us = realm(s, '촉', 2);
    expect(realmCount(s, '촉')).toMatchObject({ n: 17, of: 17 });
    let ev = run(s, 1);
    expect(ev.filter((e) => e.e === 'realm')).toEqual([{ e: 'realm', kingdom: R.kingdoms.indexOf('촉'), first: true }]);
    expect(realmOn(s, '촉')).toBe(true);
    const out = us[5];
    out.cell = -1; // to the barracks: 16 of 17 still unite it
    run(s, 1);
    expect(realmOn(s, '촉')).toBe(true);
    us[6].cell = -1; // 15: off
    run(s, 1);
    expect(realmOn(s, '촉')).toBe(false);
    expect(realmCount(s, '촉').missing).toEqual([roster('촉')[5].id, roster('촉')[6].id]);
    out.cell = 30;
    ev = run(s, 1);
    expect(ev.filter((e) => e.e === 'realm')).toEqual([{ e: 'realm', kingdom: R.kingdoms.indexOf('촉'), first: false }]);
  });

  it('4-player: the 17 spread over all four players count together', () => {
    const s = sim(4);
    realm(s, '위', 4, 0);
    run(s, 1);
    expect(realmOn(s, '위')).toBe(true);
    expect(s.realm).toEqual([1, 0, 0, 0, 0, 0]);
  });

  /** Damage a plain soldier of team 0 deals in `ticks` with the kingdom's 17 (or 15) on the other field. */
  function soldier(k: string, all: boolean, ticks: number) {
    const s = sim();
    const us = realm(s, k);
    if (!all) {
      us[3].cell = -1;
      us[4].cell = -1;
    }
    const me = put(s, soldierKey('bow', 0), 0);
    foe(s, nearDist());
    const ev = run(s, ticks);
    // the soldier's own hits only: the dmg events right after its shots
    const d: Extract<SimEvent, { e: 'dmg' }>[] = [];
    ev.forEach((e, i) => {
      const n = ev[i + 1];
      if (e.e === 'shot' && e.unit === me.id && n?.e === 'dmg') d.push(n);
    });
    return { sum: d.reduce((a, x) => a + x.dealt, 0), n: d.length, crits: d.filter((x) => x.crit).length, on: realmOn(s, k as never) };
  }

  it('촉 한실 부흥: every unit (a soldier too) +20% damage (on top of the 진영 시너지)', () => {
    const on = soldier('촉', true, 400);
    const off = soldier('촉', false, 400);
    expect([on.on, off.on]).toEqual([true, false]);
    expect(on.n).toBe(off.n);
    expect(on.sum / off.sum).toBeCloseTo(((1 + R.atk) * (1 + 17 * P)) / (1 + 15 * P), 2);
  });

  it('위 천하통일의 패업: every unit attacks 20% faster, exactly (cooldown in ticks, the rounding made up in the hit)', () => {
    const on = soldier('위', true, 4000);
    const off = soldier('위', false, 4000);
    // (the 위 synergy's speed rounds the cooldown to whole ticks without making it up: within 5%)
    expect(Math.abs((on.sum / off.sum) / (((1 + R.speed) * (1 + 17 * P)) / (1 + 15 * P)) - 1)).toBeLessThan(0.05);
    expect(on.n).toBeGreaterThan(off.n);
  });

  it('군웅 군웅할거: +20% critical-hit chance (added to the 군웅 synergy)', () => {
    const on = soldier('군웅', true, 6000);
    const off = soldier('군웅', false, 6000);
    const pOn = on.crits / on.n;
    const pOff = off.crits / off.n;
    expect(pOn - pOff).toBeGreaterThan(R.crit * 0.6);
    expect(pOn - pOff).toBeLessThan(R.crit * 1.4);
  });

  it('오 적벽대화: a fire wave 3 s after it turns on, then every 20 s: every enemy on the map (both sides), bosses half', () => {
    const s = sim();
    const us = realm(s, '오');
    const a = foe(s, 3, 'normal', 0);
    const b = foe(s, 5, 'normal', 1);
    const boss = foe(s, 8, 'boss', 0);
    let ev = run(s, 1);
    expect(realmOn(s, '오')).toBe(true);
    ev = run(s, R.fire.first * 20 - 2);
    expect(ev.some((e) => e.e === 'chibi')).toBe(false);
    ev = run(s, 2);
    const wave = ev.find((e) => e.e === 'chibi') as Extract<SimEvent, { e: 'chibi' }>;
    expect(wave).toBeTruthy();
    expect(wave.dmg).toBeGreaterThan(0);
    const burnt = (x: Enemy) => (ev.filter((e) => e.e === 'dmg' && e.enemy === x.id) as Extract<SimEvent, { e: 'dmg' }>[]).map((e) => e.amount);
    for (const e of [a, b]) expect(burnt(e)).toEqual([wave.dmg]); // both sides of the map
    expect(burnt(boss).length).toBe(1);
    expect(Math.abs(burnt(boss)[0] - wave.dmg * R.fire.bossMult)).toBeLessThanOrEqual(1); // half (rounded once)
    ev = run(s, R.fire.every * 20);
    expect(ev.filter((e) => e.e === 'chibi').length).toBe(1);
    us[0].cell = -1; // one leaves: no more waves
    ev = run(s, R.fire.every * 20 * 2);
    expect(ev.filter((e) => e.e === 'chibi').length).toBe(0);
  });
});

describe('kingdom flags (src/game/kingdoms.ts)', () => {
  it('traditional hanja by code point: 魏 U+9B4F, 蜀 U+8700, 吳 U+5433 (not 吴 U+5434 / 呉 U+5449), 群雄 U+7FA4 U+96C4', async () => {
    const { KINGDOM } = await import('../src/game/kingdoms');
    const cp = (k: string) => [...KINGDOM[k].han].map((c) => c.codePointAt(0));
    expect(cp('위')).toEqual([0x9b4f]);
    expect(cp('촉')).toEqual([0x8700]);
    expect(cp('오')).toEqual([0x5433]);
    expect(cp('군웅')).toEqual([0x7fa4, 0x96c4]);
    expect(cp('조선')).toEqual([0x671d, 0x9bae]); // 朝鮮
    expect(cp('일본')).toEqual([0x65e5, 0x672c]); // 日本
  });
});

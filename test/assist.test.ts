// 기여 피해량 (src/sim ASSIST, balance analysis only): off = nothing counted and nothing in the state; on = the debuffers'
// and buffers' parts of each hit, by the formulas in its comment.
import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { ASSIST, canStandOn, cellPos, createSim, GEO, getDef, pointAt, step, TPS, type Enemy, type SimEvent, type SimState } from '../src/sim';

const reset = () => {
  ASSIST.on = false;
  ASSIST.direct.clear();
  ASSIST.assist.clear();
  ASSIST.field.clear();
};
afterEach(reset);

/** A field with `defs` (the first on a cell a melee general may use, the rest on the nearest cells), a stream of tough
 *  enemies; `amp`: 받는 피해 증가 put on every enemy (source -> size). Returns the dmg events. */
function fight(defs: string[], seconds = 20, amp: Record<string, number> = {}) {
  const s: SimState = createSim(3);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  const first = [...Array(GEO.cellCount).keys()].find((c) => canStandOn(getDef(defs[0]), c))!;
  const p0 = cellPos(GEO, 0, first);
  const cells = [first, ...[...Array(GEO.cellCount).keys()].filter((c) => c !== first).sort((a, b) => {
    const pa = cellPos(GEO, 0, a), pb = cellPos(GEO, 0, b);
    return Math.hypot(pa.x - p0.x, pa.y - p0.y) - Math.hypot(pb.x - p0.x, pb.y - p0.y) || a - b;
  })];
  defs.forEach((def, i) => s.units.push({ id: s.nextId++, team: 0, def, cell: cells[i], slot: -1, cooldown: 0, born: s.round }));
  const dmg: Extract<SimEvent, { e: 'dmg' }>[] = [];
  for (let t = 0; t < seconds * TPS; t++) {
    if (t % 12 === 0) {
      const p = pointAt(GEO.paths[0], 0);
      const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 2e6, maxHp: 2e6, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 };
      if (Object.keys(amp).length) e.amp = Object.fromEntries(Object.entries(amp).map(([k, v]) => [k, [v, 1e9]]));
      s.enemies.push(e);
    }
    for (const ev of step(s, [])) if (ev.e === 'dmg') dmg.push(ev);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  return { s, dmg };
}

describe('기여 피해량 (analysis only)', () => {
  it('off: nothing counted, nothing extra in the game state', () => {
    const { s } = fight(['g:유비', 'g:황충'], 10, { 'g:사마의': 0.2 });
    expect(ASSIST.direct.size + ASSIST.assist.size + ASSIST.field.size).toBe(0);
    expect(JSON.stringify(s)).not.toContain('"by":');
  });

  it('a debuff: the debuffer gets A / (1 + A) of each hit on the debuffed enemy', () => {
    ASSIST.on = true;
    const A = 0.2;
    const { dmg } = fight(['g:황충'], 15, { 'g:사마의': A });
    const dealt = dmg.filter((d) => d.by === 'g:황충').reduce((t, d) => t + d.dealt, 0);
    expect(dealt).toBeGreaterThan(0);
    expect(ASSIST.assist.get('g:사마의')).toBeCloseTo((dealt * A) / (1 + A), 3);
    expect(ASSIST.direct.get('g:황충')).toBe(dealt); // (direct stays the dealer's)
  });

  it('two debuffers: split by their weight (the strongest x1, the next x falloff)', () => {
    ASSIST.on = true;
    const a = 0.2, b = 0.1, A = a + b * BALANCE.amp.falloff;
    const { dmg } = fight(['g:황충'], 15, { 'g:사마의': a, 'g:서황': b });
    const dealt = dmg.filter((d) => d.by === 'g:황충').reduce((t, d) => t + d.dealt, 0);
    const share = (dealt * A) / (1 + A);
    expect(ASSIST.assist.get('g:사마의')).toBeCloseTo((share * a) / A, 3);
    expect(ASSIST.assist.get('g:서황')).toBeCloseTo((share * b * BALANCE.amp.falloff) / A, 3);
  });

  it('a buff: 유비 (인덕) next to an archer gets v / (1 + v) of the archer’s damage; 유비’s own hits are his direct', () => {
    ASSIST.on = true;
    const v = BALANCE.skills.liubei.allyDamage;
    const { dmg } = fight(['g:유비', 'g:황충'], 15);
    const archer = dmg.filter((d) => d.by === 'g:황충').reduce((t, d) => t + d.dealt, 0);
    expect(archer).toBeGreaterThan(0);
    expect(ASSIST.assist.get('g:유비')).toBeCloseTo((archer * v) / (1 + v), 3);
    expect(ASSIST.assist.get('g:황충') ?? 0).toBe(0);
    expect(ASSIST.field.get('g:유비')).toBeGreaterThan(0);
  });
});

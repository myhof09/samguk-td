// helpers for test/aug-shapes.test.ts and test/aug-onhit.test.ts: a running 증강 개인 game with hand-placed enemies
import { createSim, step, type Enemy, type SimEvent, type SimState } from '../src/sim/sim';
import { AUG } from '../config/augment';

// (the tests count volleys at 황충's own pace: the mode's base speed is a balance number, pinned to 1 here)
(AUG as { baseSpeed: number }).baseSpeed = 1;

export interface Rig {
  s: SimState;
  ev: SimEvent[];
  /** a still enemy (does not move) at a place */
  add(x: number, y: number, hp?: number): Enemy;
  /** step n ticks */
  run(n: number): SimEvent[];
}

/** A running game, the general picked, no volleys (ag.cd huge), no wave, no enemies. */
export function rig(seed = 7, volleys = false): Rig {
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
  let n = 0;
  while ((s.enemies.length < 1 || s.phase !== 'running') && n++ < 5000) step(s);
  const tpl = s.enemies[0];
  s.wave = [];
  s.waveSpawned = 0;
  s.delayed = [];
  s.enemies = [];
  s.ag!.sh = [];
  s.ag!.zn = [];
  if (!volleys) s.ag!.cd = 1e9;
  const ev: SimEvent[] = [];
  return {
    s,
    ev,
    add(x, y, hp = 1e7) {
      const e: Enemy = { ...tpl, id: s.nextId++, tier: 'normal', hp, maxHp: hp, x, y, dist: 5, slowTicks: 0, slow: 0, stunTicks: 1e9 };
      s.enemies.push(e);
      return e;
    },
    run(k) {
      const out: SimEvent[] = [];
      for (let i = 0; i < k; i++) out.push(...step(s));
      return out;
    },
  };
}

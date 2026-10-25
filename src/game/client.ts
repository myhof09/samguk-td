// Local client: owns the sim, the command queue and view-only state.
// A future lockstep layer would replace `flush()` with "send + wait for the tick's
// merged command list" — the sim itself does not change.

import type { Difficulty } from '../../config/balance';
import { botCommand, createSim, seatTeam, step, TPS, type Command, type Seat, type SimEvent, type SimState } from '../sim';

export const TICK_MS = 1000 / TPS;

export interface LogLine {
  text: string;
  cls: string;
  at: number;
}

export class Client {
  sim!: SimState;
  seed = 0;
  seat: Seat = 1;
  selected: number | null = null;
  speed = 1;
  paused = false;
  auto: [boolean, boolean] = [false, false];
  acc = 0;
  log: LogLine[] = [];
  private queue: Command[] = [];
  private listeners: ((ev: SimEvent[]) => void)[] = [];

  constructor(seed: number, difficulty: Difficulty = 'normal') {
    this.reset(seed, difficulty);
  }

  reset(seed: number, difficulty: Difficulty = 'normal') {
    this.seed = seed >>> 0;
    this.sim = createSim(this.seed, difficulty);
    this.queue = [];
    this.selected = null;
    this.acc = 0;
    this.log = [];
  }

  get team() {
    return seatTeam(this.seat);
  }

  send(cmd: Command) {
    this.queue.push(cmd);
  }

  onEvents(fn: (ev: SimEvent[]) => void) {
    this.listeners.push(fn);
  }

  addLog(text: string, cls = '') {
    this.log.push({ text, cls, at: performance.now() });
    if (this.log.length > 8) this.log.shift();
  }

  /** Fraction of the next tick already elapsed (for render interpolation). */
  alpha(): number {
    return this.paused ? 0 : this.acc / TICK_MS;
  }

  /**
   * Drive the sim from a timer, not from the render loop, so it keeps ticking
   * when frames are throttled (background tab) — required for lockstep later.
   */
  start() {
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      this.update(now - last);
      last = now;
    }, TICK_MS / 2);
  }

  /** Advance by real elapsed ms. Returns the fraction of the next tick already elapsed (for interpolation). */
  update(deltaMs: number): number {
    if (this.paused) return 0;
    this.acc += Math.min(deltaMs, 1000) * this.speed;
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 100) {
      this.acc -= TICK_MS;
      steps++;
      const cmds = this.queue;
      this.queue = [];
      if (this.sim.tick % 5 === 0) {
        for (const team of [0, 1] as const) {
          if (!this.auto[team]) continue;
          const c = botCommand(this.sim, team);
          if (c) cmds.push(c);
        }
      }
      const ev = step(this.sim, cmds);
      if (ev.length) for (const fn of this.listeners) fn(ev);
    }
    if (steps >= 100) this.acc = 0;
    return this.acc / TICK_MS;
  }
}

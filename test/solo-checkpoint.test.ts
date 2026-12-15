// 1인 rooms with checkpoints (2026-12-10): the device runs the game; the room only seals what the player reports - a
// command at its exact tick, progress every ~3 s (NET.leadProgMs) and the state hash every NET.hashEvery ticks. A full
// bot game played "on the device", its commands sealed the room's way (with a reconnect mid-game: the room seals the
// pending commands before the resume), then replayed from the room's log by the offline checker's own script
// (scripts/replay-run.ts, the rules the rankings are verified by): the same end state and an accepted claim.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';
import { NET, soloTickLimit } from '../src/net/protocol';
import { packLog } from '../src/net/replay';
import { botCommand, createSim, hashState, step, type Command } from '../src/sim';

const ROOT = path.resolve(import.meta.dirname, '..');
const clkOf = (s: { tick: number; duelT?: number }) => s.tick + (s.duelT ?? 0);
type Cmd = Record<string, unknown> & { t: string };

/** The room's side of a 1인 game: pending commands, sealed up to what the player reported. */
class RoomLog {
  upTo = -1;
  pending: [number, Cmd][] = [];
  log: [number, Cmd][] = [];
  msgs = 0;
  cmd(tick: number, c: Cmd) {
    this.msgs++;
    expect(tick).toBeGreaterThan(this.upTo); // (never in the sealed past: the room would drop it)
    this.pending.push([tick, c]);
  }
  seal(to: number) {
    if (to <= this.upTo) return;
    this.log.push(...this.pending.filter(([t]) => t <= to));
    this.pending = this.pending.filter(([t]) => t > to);
    this.upTo = to;
  }
  /** A reconnect: the pending commands sealed first (worker sendResume), then the log up to there is resent. */
  resume() {
    if (this.pending.length) this.seal(Math.max(...this.pending.map(([t]) => t)));
    return { upTo: this.upTo, cmds: [...this.log] };
  }
}

it('a full 1인 game sealed by checkpoints replays to the device result (server rules)', async () => {
  const seed = 4242;
  const dev = createSim(seed, 'solo');
  const room = new RoomLog();
  const progTicks = Math.round((NET.leadProgMs / 1000) * 20 * NET.speedBase); // NET.leadProgMs at x1.3 in ticks
  let lastProg = 0;
  let resumed = false;
  while ((dev.phase === 'prep' || dev.phase === 'running') && dev.round < 60) {
    const t = clkOf(dev);
    const cmds: Command[] = [];
    if (t % 5 === 0) {
      const c = botCommand(dev, 0, 1);
      if (c) {
        cmds.push(c);
        room.cmd(t, JSON.parse(JSON.stringify(c)));
      }
    }
    step(dev, cmds);
    const ran = clkOf(dev); // (every tick below this has run on the device)
    if (ran % NET.hashEvery === 0) {
      room.msgs++;
      room.seal(ran - 1); // (a hash seals like progress)
      lastProg = ran;
    } else if (ran - lastProg >= progTicks) {
      room.msgs++;
      room.seal(ran - 1);
      lastProg = ran;
    }
    if (!resumed && dev.round >= 20 && cmds.length && room.pending.length) {
      // reconnect mid-game, right after a command not yet sealed by a checkpoint: the resume brings it (the room seals
      // the pending commands first), and a fresh device copy from the resume is the same game as the one that dropped
      resumed = true;
      const r = room.resume();
      expect(r.upTo).toBe(t); // (sealed to the command just run)
      const again = createSim(seed, 'solo');
      const at = new Map<number, Command[]>();
      for (const [tk, c] of r.cmds) at.set(tk, [...(at.get(tk) ?? []), { ...c, seat: 1 } as unknown as Command]);
      while (clkOf(again) <= r.upTo) step(again, at.get(clkOf(again)) ?? []);
      expect(hashState(again)).toBe(hashState(dev));
    }
  }
  const ticks = clkOf(dev);
  room.seal(ticks - 1); // (the game's end: the last progress)
  expect(room.pending).toEqual([]);
  expect(resumed).toBe(true);

  // the room's log, replayed: the device's own end state
  const rep = createSim(seed, 'solo');
  const at = new Map<number, Command[]>();
  for (const [tk, c] of room.log) at.set(tk, [...(at.get(tk) ?? []), { ...c, seat: 1 } as unknown as Command]);
  while (clkOf(rep) < ticks) step(rep, at.get(clkOf(rep)) ?? []);
  expect(hashState(rep)).toBe(hashState(dev));

  // the offline checker (the ranking's verification) accepts the device's claim from that log
  const entry = { id: 'x', seed, easy: false, ticks, log: await packLog(room.log as never), at: 10 * 3600_000, t0: 0, lv: 4, claim: { round: dev.round, won: false, conquered: false, dmg: dev.dmg.total[0], kills: dev.kills[0] } };
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'scripts', 'replay-run.ts')], { cwd: ROOT, input: JSON.stringify([entry]), encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(0);
  const [res] = JSON.parse(r.stdout) as { ok: boolean; why: string }[];
  expect(res.ok, res.why).toBe(true);
  // messages: one per command plus a checkpoint every NET.leadProgMs (3 s: the room must not leave memory) or hash
  const checkpoints = room.msgs - room.log.length;
  expect(checkpoints).toBeLessThanOrEqual(Math.ceil(ticks / progTicks) + Math.ceil(ticks / NET.hashEvery) + 2);
  console.log(`1인 bot game to round ${dev.round}: ${ticks} ticks, ${room.log.length} commands, ${checkpoints} checkpoints`);
}, 120_000);

/** A device's ticks over real time: frames every 16 ms at `speed` (x the 20 ticks/s), none while in the background,
 *  and on coming back the whole lost time made up in ONE burst (the worst case: the real client drops it). Returns
 *  whether any checkpoint (every 10 s of real time and right after the burst) went over the room's limit. */
function flagged(speed: number, bg?: { at: number; ms: number }): boolean {
  let ticks = 0;
  let next = 10_000;
  for (let ms = 0; ms <= 300_000; ms += 16) {
    const away = bg && ms >= bg.at && ms < bg.at + bg.ms;
    if (away) continue;
    if (bg && ms - 16 < bg.at + bg.ms && ms >= bg.at + bg.ms) {
      ticks += (bg.ms / 1000) * 20 * speed; // the burst
      if (ticks > soloTickLimit(ms)) return true;
    }
    ticks += 0.016 * 20 * speed;
    if (ms >= next) {
      next += 10_000;
      if (ticks > soloTickLimit(ms)) return true;
    }
  }
  return ticks > soloTickLimit(300_000);
}

it('1인 speed check: cumulative from the start - a background catch-up passes, a sped-up client is flagged', () => {
  const x1 = NET.speedBase;
  const x2 = 2 * NET.speedBase; // 2배속
  expect(flagged(x1)).toBe(false);
  expect(flagged(x2)).toBe(false);
  expect(flagged(x1, { at: 60_000, ms: 60_000 })).toBe(false); // 60 s in the background, then all at once
  expect(flagged(x2, { at: 60_000, ms: 60_000 })).toBe(false);
  expect(flagged(x2 * 1.15)).toBe(true); // 15% past 2배속
  expect(flagged(x2 * 2)).toBe(true);
});

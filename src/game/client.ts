// Client: owns the sim, feeds it commands and holds view-only state.
// Solo: commands go to a local queue and run on the next tick.
// Net (lockstep): commands go to the room tagged with (tick + inputDelay); the room seals
// ticks and broadcasts the ordered commands; every client runs the same sim on them and may
// only simulate ticks the room has sealed (<= upTo).

import { CHAMPIONS } from '../../config/duel';
import type { GameEvents, GameSummary } from '../net/records';
import { SETS } from '../net/achieve';
import { BALANCE, GENERALS } from '../../config/balance';
import { GameStats } from './gamestats';
import { packState } from '../net/snapshot';
import { isMove, NET, PAUSE_NO_MOVE, type ChatLine, type TurnCmd } from '../net/protocol';
import { td } from '../i18n';
import type { RoomLink } from '../net/link';
import { ticker } from '../net/ticker';
import { hexBotCommand } from '../sim/hexbot';
import { botCommand, canStandOn, clockOf, geoOf, getDef, createSim, forceDuel, hashState, isClear, modeOf, oneRoad, seatTeam, smartBotCommand, step, TPS, type Command, type GameMode, type Seat, type SimEvent, type SimState } from '../sim';
import type { LogEntry } from '../net/replay';

export const TICK_MS = 1000 / TPS;
// Playback of sealed ticks (turns come with every command and, while nobody acts, every NET.heartbeatMs: one beat
// brings BEAT ticks at x1, twice that at x2):
// - more than CATCH_UP_AT (+ 2 beats) ticks behind the sealed tick: run faster than real time (late join, a stall)
// - my own command sealed ahead of the sim: run OWN_RATE x until it has run (it shows ~one round trip after the press)
// - few ticks left: slow down smoothly to LOW_RATE instead of stopping dead at the end of the sealed ticks
// - more than HIGH_TICKS (+ 1 beat) left: a little faster (HIGH_RATE), so the lag behind the room stays small
const BEAT = Math.ceil(NET.heartbeatMs / TICK_MS);
const CATCH_UP_AT = 6;
const OWN_RATE = 3;
const LOW_TICKS = 3;
const LOW_RATE = 0.7;
const HIGH_TICKS = 3;
const HIGH_RATE = 1.25;
const MAX_STEPS = 4000; // per update call (catching up: also limited to CATCH_UP_MS)
const CATCH_UP_MS = 8; // replaying a late join / reconnect: at most this much sim work per update (the page stays smooth)
const QUIET_BEHIND = 60; // no visual events while this far behind (fast-forward)
const CATCHING_UP = 40; // this far behind: catching up (no events at all, commands wait, 따라잡는 중 n%)
const SHOW_BEHIND_S = 3; // 따라잡는 중 shows only this many seconds of play behind (a spectator: beyond its buffer)
const STALL_MS = 5000; // catching up without progress this long: ask the room for the log again
const ENDED_OVERRUN = 400; // my sim ended this many sealed ticks ago and the room plays on (x1): a wrong replay
// Spectators (turns come in batches, NET.specBatchMs; a 1인 room's when its player reports, NET.leadProgSpecMs): play
// SPEC_BUFFER batch intervals behind the sealed edge, a little faster or slower (SPEC_RATE) to keep that buffer, so the
// view never stops between batches. Far behind (a late join): the usual fast catch-up. A device that cannot keep up
// (still far behind after SPEC_SLOW_MS) plays without effects until it is back (no jumps).
const SPEC_BUFFER = 1.6;
const SPEC_RATE: [number, number] = [0.8, 1.4];
const SPEC_SLOW_MS = 6000;
const SPEC_OK_MS = 5000;

export interface LogLine {
  text: string;
  cls: string;
  at: number;
}

/** A team's generals on the field: def key -> how many (the records keep each game's end lineup). */
/** 업적: what turned on for a team in the game (조합 and the named sets, 진영 통일, the first 합성's round). */
function eventsOf(s: SimState, t: number): GameEvents {
  const on = (v: number[] | undefined) => (v?.[t] ?? 0) >= 1;
  const c = [...Object.entries(s.combo ?? {}).filter(([, v]) => on(v)).map(([id]) => id), ...SETS.filter((k) => on(s[k]))];
  const realm = s.mode === 'vs' ? s.realmVs?.[t] : s.realm;
  const r = BALANCE.realm.kingdoms.filter((_, i) => (realm?.[i] ?? 0) >= 1);
  return { c, r: [...r], m: s.mergeR?.[t] ?? 0, ...(s.my?.ids[t]?.length ? { y: [...s.my.ids[t]], yn: s.my.made[t] } : {}) };
}

function lineCount(s: SimState, t: number): Record<string, number> {
  const n: Record<string, number> = {};
  for (const u of s.units) if (u.team === t && u.cell >= 0 && u.def.startsWith('g:')) n[u.def] = (n[u.def] ?? 0) + 1;
  return n;
}

export class Client {
  sim!: SimState;
  /** The input clock (src/sim clockOf): commands, logs, sealed turns and checks are stamped with it (일기토 frames
   *  count; the world's tick stands still in a duel). */
  get clk(): number {
    return clockOf(this.sim);
  }
  seed = 0;
  /** 1인 on this device: every command with its tick (and the start hold) for the record's offline check (null = not logged). */
  inLog: LogEntry[] | null = null;
  private logHold = 0;
  seat: Seat = 1;
  /** ?coop4: the 4-player co-op map (practice: bots play the other three zones); ?vs: 2인 경쟁 practice (a smart bot
   *  plays the other side). */
  mode: GameMode =
    typeof location !== 'undefined' && new URLSearchParams(location.search).has('coop4') ? 4 : typeof location !== 'undefined' && new URLSearchParams(location.search).has('vs') ? 'vs' : typeof location !== 'undefined' && new URLSearchParams(location.search).has('solo') ? 'solo' : typeof location !== 'undefined' && new URLSearchParams(location.search).has('hex') ? 'hex' : 2;
  /** 난이도 쉬움 (a room's: from its start message; alone: this player's choice, src/game/difficulty.ts). */
  easy = false;
  /** 오늘의 도전 room game: the sim's keyed rolls (from the start message). */
  daily = false;
  /** 4-player map: the camera shows the whole map instead of my zone. */
  view4All = false;
  /** 관전 팀 보기: bumped on every pick (the camera fits that team's zone, also when it is the same team again). */
  teamViewSeq = 0;
  /** Phones, ☰ 메뉴 > 전체 보기: bumped on every press (the camera shows the whole map). */
  viewAllSeq = 0;
  /** Portrait phones (the duel tray's drag): the arena cell under a screen point (css px), -1 if none; set by the scene. */
  duelCellAtScreen?: (x: number, y: number) => number;
  selected: number | null = null;
  /** End-of-game summary data (src/game/gamestats.ts), gathered per round. */
  stats!: GameStats;
  /** 합성 by hand: null = off; else the unit ids picked so far (src/game/merge.ts). */
  mergePick: number[] | null = null;
  /** 축성: wall mode (a tap on an empty hex builds a wall; the HUD's 성벽 button). */
  wallMode = false;
  detail = false; // the selected unit's full info card is open (정보 button, right-click, long press; never a plain click)
  speed = NET.speedBase; // real-time factor (NET.speedBase = x1 on the speed buttons)
  paused = false;
  /** Alone while still in the match queue (onestore): prep does not end before then (performance.now; sim.prepHold). */
  holdUntil = 0;
  auto: boolean[] = [false, false];
  acc = 0;
  log: LogLine[] = [];
  // net mode
  net: RoomLink | null = null;
  netStarted = false;
  upTo = -1;
  // spectators: the time between turn batches (smoothed), the players' agreed hashes to check, the effects-off mode
  private specGapMs = NET.specBatchMs;
  private specTurnAt = 0;
  private checks = new Map<number, string>();
  /** A spectator's device could not keep up: effects are off until it is live again. */
  lite = false;
  /** Spectators: the players' hashes checked so far (scripts/specrate.ts). */
  checked = 0;
  private liteSince = 0;
  private loadedAt = 0;
  private specFar = CATCHING_UP; // a spectator this far behind is catching up (twice its buffer + 60 ticks)
  private specTarget = 0; // a spectator's playback buffer (ticks): within it, the view is live
  desyncs = 0;
  chat: ChatLine[] = []; // room chat (last NET.chatKeep lines)
  private cmdLog = new Map<number, Command[]>();
  private ownTo = -1; // the latest tick with my own sealed command (playback hurries until the sim has run it)
  private snapRound = 0; // host: the round of the last snapshot sent
  /** A server notice (서버 패치 예고) shown as a banner until `until`. */
  notice: { text: string; until: number } | null = null;
  /** Catch-up (late join / reconnect) started at this tick: for the 따라잡는 중 percentage. */
  catchFrom = 0;
  /** My commands sent to the room and not run yet: view-only (instant feedback); the sim changes only when sealed. */
  pendingCmds: { cmd: Command; at: number }[] = [];
  private endSent = false;
  private vsSent = false; // 2인 경쟁: my result report went to the room
  vsMe = -1; // 2인 경쟁: my team in this game (kept after a fallen player stands up to watch)
  private queue: Command[] = [];
  private listeners: ((ev: SimEvent[]) => void)[] = [];
  private timer: { stop: () => void } | null = null;
  /** The session asks the room for the whole log again (catch-up stalled, or the replay ended a running game). */
  onStall: ((why: string) => void) | null = null;
  private progressTick = -1;
  private progressAt = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number, daily = false) {
    this.seed = seed >>> 0;
    this.daily = daily;
    this.sim = createSim(this.seed, this.mode, this.easy, daily);
    if (this.stats) this.stats.reset(this.sim);
    else this.stats = new GameStats(this.sim);
    this.mergePick = null;
    this.wallMode = false;
    if (this.mode === 4) this.auto = [false, true, true, true];
    if (this.mode === 'vs') this.auto = [false, true]; // 2인 경쟁 practice: a smart bot is the other player
    if (oneRoad(this.mode)) this.auto = [false]; // 1인 / 축성: just me
    this.queue = [];
    this.selected = null;
    this.acc = 0;
    this.log = [];
    this.cmdLog.clear();
    this.inLog = !this.net && oneRoad(this.mode) ? [] : null;
    this.logHold = 0;
    this.ownTo = -1;
    this.snapRound = 0;
    this.catchFrom = 0;
    this.pendingCmds = [];
    this.upTo = -1;
    this.endSent = false;
    this.vsSent = false;
    this.vsMe = -1;
    // practice (no room, 2-player map): one player -> individual upgrades at the base prices, decided at the start
    if (!this.net && this.mode === 2) this.queue.push({ t: 'upmode', seat: 1, solo: true });
  }

  /** End-of-game summary for the records (deterministic state: the same on every client). */
  summary(): GameSummary {
    const s = this.sim;
    // 궁합: each team's generals on the field at the end
    const field = s.teams.map((_, t) => [...new Set(s.units.filter((u) => u.team === t && u.cell >= 0 && u.def.startsWith('g:')).map((u) => u.def))].sort());
    return { round: s.round, won: isClear(s), ...(s.phase === 'won' || s.conq !== undefined ? { conquered: true, ...(s.conq !== undefined ? { cq: s.conq } : {}) } : {}), ...(s.easy ? { easy: true } : {}), ...(s.qinBeaten ? { qin: true } : {}), ...(s.wukongBeaten ? { wukong: true } : {}), ...(s.chiyouBeaten ? { chiyou: true } : {}), ...(s.mongolBeaten ? { mongol: true } : {}), kills: s.kills, dmg: s.dmg, stats: s.stats, rt: s.roundTick, up: s.teams.map((T) => [...T.upgrades]), field, line: s.teams.map((_, t) => lineCount(s, t)), awk: s.teams.map((T) => [...(T.awakened ?? [])]), ev: s.teams.map((_, t) => eventsOf(s, t)), ...(s.vsWinner !== undefined ? { vs: { winner: s.vsWinner } } : {}), ...(s.duels || s.duelT ? { duel: { ...(s.duels ?? { n: 0, w: 0, d: 0 }), f: s.duelT ?? 0, ...(s.items ? { s: s.items.seen, g: s.items.got } : {}) } } : {}) };
  }

  get team() {
    return seatTeam(this.seat);
  }

  get isNet() {
    return this.net !== null;
  }

  /** In a room without a seat: watching only (no commands, no hashes). */
  get spectating() {
    return !!this.net && !this.net.seated;
  }

  /** The game is decided in my sim (the castle fell, or 완전 정복): no tick runs after this. */
  get simEnded(): boolean {
    return this.sim.phase === 'lost' || this.sim.phase === 'won';
  }

  /** Ticks still to replay before the view is live (late join / reconnect). Nothing once my sim ended: the ticks the
   * room seals until it hears of the end change nothing. */
  get behind() {
    return this.net && this.netStarted && !this.simEnded ? Math.max(0, this.upTo - this.clk) : 0;
  }

  /** Replaying a late join / reconnect: far behind the room. */
  get catchingUp(): boolean {
    return this.behind > (this.spectating ? this.specFar : CATCHING_UP); // (a spectator plays a buffer behind on purpose)
  }

  /** Ticks a spectator stays behind on purpose (its buffer); 0 for players. */
  private get buffer(): number {
    return this.spectating ? this.specTarget : 0;
  }

  /** The 따라잡는 중 banner: catching up and still more than SHOW_BEHIND_S of play behind the live edge less the
   * buffer. A spectator inside its buffer is live (it plays a little behind on purpose, the edge moves on). */
  get catchUpShown(): boolean {
    return this.catchingUp && this.behind - this.buffer > SHOW_BEHIND_S * TPS * (this.net?.speed ?? 1);
  }

  /** 따라잡는 중 progress (0..1) from where the catch-up started to the buffer's edge (not the moving live edge). */
  get catchUpProgress(): number {
    const span = this.upTo - this.buffer - this.catchFrom;
    return span > 0 ? Math.min(1, Math.max(0, (this.clk - this.catchFrom) / span)) : 1;
  }

  /** 1인 room, my seat: my client leads the game (runs it at its own pace; the room records and relays it). */
  get leads(): boolean {
    return !!this.net && this.netStarted && oneRoad(this.mode) && this.net.seated;
  }

  send(cmd: Command) {
    if (this.spectating || this.catchingUp) return; // no input while catching up
    if ((this.paused || this.net?.paused) && isMove(cmd)) return this.addLog(td(PAUSE_NO_MOVE), 'warn');
    if (this.leads && this.clk > this.upTo) return void this.queue.push(cmd); // (sent with its tick when it runs)
    if (this.net) {
      this.net.sendCmd(cmd, this.clk + NET.inputDelay, this.sim.round);
      this.pendingCmds.push({ cmd, at: performance.now() });
    }
    else this.queue.push(cmd);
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
    if (this.paused || (this.net && (this.net.paused || this.clk > this.upTo))) return 0;
    return Math.min(1, this.acc / TICK_MS);
  }

  /**
   * Drive the sim from a timer, not from the render loop, so it keeps ticking when frames are throttled: a Web
   * Worker's timer (src/net/ticker.ts), since a background tab throttles page timers to once a second or less (a
   * hidden host would report the game's end late; a hidden late joiner would not catch up).
   */
  start() {
    if (this.timer) return;
    let last = performance.now();
    this.timer = ticker(16, () => {
      const now = performance.now();
      this.update(now - last);
      last = now;
    }); // about one display frame: catch-up gets ~8 ms of sim work per frame (CATCH_UP_MS)
  }

  stop() {
    this.timer?.stop();
    this.timer = null;
  }

  /** Advance by real elapsed ms. */
  update(deltaMs: number) {
    if (this.net) return this.updateNet(deltaMs);
    if (this.paused) return;
    if (this.sim.prepHold || this.holdUntil) {
      if (performance.now() < this.holdUntil && this.sim.phase === 'prep') this.sim.prepHold = true;
      else ((this.holdUntil = 0), delete this.sim.prepHold);
    }
    this.acc += Math.min(deltaMs, 1000) * (this.sim.duel ? NET.speedBase : this.speed); // (일기토: always x1)
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 100) {
      this.acc -= TICK_MS;
      steps++;
      const cmds = this.queue;
      this.queue = [];
      if (!this.sim.duel && this.clk % 5 === 0) { // (일기토: no bot commands)
        for (let team = 0; team < this.sim.teams.length; team++) {
          if (!this.auto[team]) continue;
          const c = this.sim.mode === 'hex' ? hexBotCommand(this.sim, team, team + 1) : this.sim.mode !== undefined ? smartBotCommand(this.sim, team, team + 1) : botCommand(this.sim, team);
          if (c) cmds.push(c);
        }
      }
      if (this.inLog) {
        // the replay needs exactly what this step got: the start hold's state and the commands, at this tick
        const hold = this.sim.prepHold ? 1 : 0;
        if (hold !== this.logHold) this.inLog.push([this.clk, { t: '_hold', on: hold }]);
        this.logHold = hold;
        for (const c of cmds) {
          const { seat: _seat, ...rest } = c as Command & { seat?: Seat };
          this.inLog.push([this.clk, rest as LogEntry[1]]);
        }
      }
      const ev = step(this.sim, cmds);
      this.stats.step(this.sim, ev);
      this.emit(ev);
    }
    if (steps >= 100) this.acc = 0;
  }

  /**
   * 일기토 test (dev only: ?solo&duel[=swarm|champ|mix][&n=1..5][&round=30][&champ=<id>]): the smart bot plays to that
   * round in a moment (no duels of its own, the castle kept standing), then a duel opens; when it is over, the next one
   * opens 3 s later (the same settings). The game does not record anything (no token, no log).
   */
  duelTest(p: URLSearchParams) {
    const kind = (['swarm', 'champ', 'mix'] as const).find((k) => k === p.get('duel'));
    const n = Math.max(1, Math.min(5, Number(p.get('n')) || 3));
    const round = Math.max(21, Math.min(109, Number(p.get('round')) || 35));
    const s = this.sim;
    this.inLog = null;
    delete s.duelSeed;
    while (s.round < round) {
      const cmds = !s.duel && s.tick % 5 === 0 ? s.teams.map((_, t) => smartBotCommand(s, t, t + 1)).filter((c): c is Command => !!c) : [];
      step(s, cmds);
      if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
      delete s.duelAt; // (only the test's own duels)
    }
    let k = 0;
    const open = () => {
      if (this.sim !== s || s.duel) return;
      s.castleHp = BALANCE.castle.hp;
      const ev: SimEvent[] = [];
      const kinds = ['swarm', 'champ', 'mix'] as const;
      forceDuel(s, s.mode === 'solo' ? n : Math.min(2, n), kind ?? kinds[k++ % 3], p.get('champ') ?? CHAMPIONS.filter((c) => c.theme === s.faction)[k % 5]?.id, k, ev);
      this.emit(ev);
    };
    setTimeout(open, 1500); // (the scene listens by then: the banner and the sting)
    this.onEvents((ev) => {
      if (ev.some((e) => e.e === 'duelEnd')) setTimeout(open, 3000);
      if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
    });
  }

  /**
   * 신화 test (dev only: ?solo&myth[=<general ids, comma separated>][&round=40]): the smart bot plays to that round in a
   * moment (the castle kept standing), then those mythics stand on the field (default: six of them) and 4 항우 go
   * to the barracks, so the pick window opens. Nothing is recorded (no token, no log).
   */
  mythTest(p: URLSearchParams) {
    const round = Math.max(5, Math.min(109, Number(p.get('round')) || 40));
    const s = this.sim;
    this.inLog = null;
    delete s.duelSeed;
    while (s.round < round) {
      const c = s.tick % 5 === 0 ? smartBotCommand(s, 0, 1) : undefined;
      step(s, c ? [c] : []);
      if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
    }
    const want = (p.get('myth') || 'guanyu,lubu,zhouyu,yisunsin,kenshin,gwanggaeto').split(',');
    const geo = geoOf(s);
    for (const id of want) {
      const g = GENERALS.ancient.find((x) => x.id === id);
      if (!g) continue;
      const def = getDef(`g:${g.name}`);
      const cell = [...Array(geo.cellCount).keys()].find((c) => !s.units.some((u) => u.team === 0 && u.cell === c) && canStandOn(def, c, geo));
      if (cell === undefined) continue;
      s.units.push({ id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: s.round, myth: 1 });
    }
    s.units = s.units.filter((u) => u.slot < 4); // (room for the 4)
    ['항우', '항우', '항우', '항우'].forEach((n, i) => {
      s.units = s.units.filter((u) => u.slot !== i);
      s.units.push({ id: s.nextId++, team: 0, def: `g:${n}`, cell: -1, slot: i, cooldown: 0, born: s.round });
    });
    this.onEvents(() => {
      if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
    });
  }

  private emit(ev: SimEvent[]) {
    if (ev.length) for (const fn of this.listeners) fn(ev);
  }

  // ---------------------------------------------------------------- lockstep

  attach(link: RoomLink) {
    this.net = link;
    this.paused = false;
    this.speed = NET.speedBase;
  }

  /** Room started the game: everyone builds the same sim from the shared seed. */
  netStart(seed: number, mode: GameMode = 2, easy = false, daily = false) {
    this.mode = mode;
    this.easy = easy;
    this.reset(seed, daily);
    this.auto = this.sim.teams.map(() => false); // a room game: no local bots
    this.stats.seed = seed >>> 0;
    this.netStarted = true;
  }

  netTurn(upTo: number, cmds: TurnCmd[], ck?: [number, string]) {
    const known = this.upTo; // (a spectator's batch can repeat turns it already has: after a seat change, a resume)
    if (this.spectating) {
      const now = performance.now();
      if (this.specTurnAt) this.specGapMs = this.specGapMs * 0.8 + Math.min(5000, now - this.specTurnAt) * 0.2;
      this.specTurnAt = now;
      if (ck && ck[0] > this.clk) this.checks.set(ck[0], ck[1]);
    }
    for (const [tick, cmd] of cmds) {
      if (tick <= known) continue;
      if (this.leads && tick < this.clk) continue; // (my own, already run)
      this.pushCmd(tick, cmd);
      // my own command (2 players: one seat per team): hurry to it so the result shows right away
      if (!this.spectating && cmd.seat === this.seat) this.ownTo = Math.max(this.ownTo, tick);
    }
    this.upTo = Math.max(this.upTo, upTo);
  }

  /** Load an authoritative state (desync repair) or replay from the seed (null: late join / reconnect). */
  netLoad(state: SimState | null, seed: number, cmds: TurnCmd[], upTo?: number, mode?: GameMode, easy?: boolean, daily?: boolean) {
    if (mode) this.mode = mode;
    if (easy !== undefined) this.easy = easy;
    if (daily !== undefined) this.daily = daily;
    this.progressTick = -1;
    this.sim = state ?? createSim(seed, this.mode, this.easy, this.daily);
    if (state) this.stats.resync(state, seed);
    else this.stats.reset(this.sim);
    this.mode = modeOf(this.sim);
    this.seed = seed;
    this.stats.seed = seed >>> 0;
    const from = this.clk;
    for (const t of [...this.cmdLog.keys()]) if (t >= from) this.cmdLog.delete(t);
    this.checks.clear();
    this.loadedAt = performance.now();
    for (const [tick, cmd] of cmds) if (tick >= from) this.pushCmd(tick, cmd);
    if (upTo !== undefined) this.upTo = Math.max(this.upTo, upTo);
    this.netStarted = true;
    this.selected = null;
    this.catchFrom = this.clk;
    this.snapRound = this.sim.round;
  }

  private pushCmd(tick: number, cmd: Command) {
    let list = this.cmdLog.get(tick);
    if (!list) this.cmdLog.set(tick, (list = []));
    list.push(cmd);
  }

  private updateNet(deltaMs: number) {
    const net = this.net!;
    if (!this.netStarted) return;
    if (this.leads && this.clk > this.upTo) return this.updateLead(deltaMs); // (after a reconnect: the log first)
    const left = this.upTo - this.clk + 1; // sealed ticks not run yet
    const beat = BEAT * net.speed; // ticks one heartbeat seals
    // spectators: a buffer of SPEC_BUFFER batch intervals, the speed nudged toward it (never a stop while it lasts)
    const spec = this.spectating;
    const target = spec ? Math.min(8 * TPS * net.speed, Math.max(10, ((SPEC_BUFFER * this.specGapMs) / 1000) * TPS * net.speed)) : 0;
    const far = spec ? 2 * target + 60 : CATCH_UP_AT + 2 * beat;
    const rate = spec
      ? Math.min(SPEC_RATE[1], Math.max(SPEC_RATE[0], 1 + (0.6 * (left - target)) / target))
      : this.clk <= this.ownTo
        ? OWN_RATE
        : left < LOW_TICKS
          ? LOW_RATE + ((1 - LOW_RATE) * left) / LOW_TICKS
          : left > HIGH_TICKS + beat
            ? HIGH_RATE
            : 1;
    if (spec) ((this.specFar = Math.max(CATCHING_UP, far)), (this.specTarget = target), this.slowCheck(left, target, far));
    if (!net.paused) this.acc += Math.min(deltaMs, 1000) * net.speed * rate;
    let steps = 0;
    const t0 = performance.now();
    while (this.clk <= this.upTo && steps < MAX_STEPS && (steps < 50 || performance.now() - t0 < CATCH_UP_MS)) {
      const behind = this.upTo - this.clk;
      if (this.acc >= TICK_MS) this.acc -= TICK_MS;
      else if (behind < far && !net.paused) break; // paused: finish the already sealed ticks
      steps++;
      const tick = this.clk;
      const cmds = this.cmdLog.get(tick) ?? [];
      if (this.pendingCmds.length && cmds.length) {
        const ran = new Set(cmds.filter((x) => x.seat === this.seat).map((x) => JSON.stringify(x)));
        this.pendingCmds = this.pendingCmds.filter((p) => !ran.delete(JSON.stringify(p.cmd)));
      }
      const ev = step(this.sim, cmds);
      this.stats.step(this.sim, ev);
      if (behind < (spec ? far : QUIET_BEHIND) && !this.lite) this.emit(ev); // catching up / fast-forward / a slow device: no effects, no sounds
      if (this.checks.size) this.check();
      this.afterTick();
    }
    // a command the room never sealed (connection trouble) stops showing as pending after a while
    if (this.pendingCmds.length && performance.now() - this.pendingCmds[0].at > 3000) this.pendingCmds = this.pendingCmds.filter((p) => performance.now() - p.at <= 3000);
    // waiting for the room: do not bank time (it would make a burst later)
    if (this.clk > this.upTo) this.acc = Math.min(this.acc, TICK_MS);
    this.watchdog(net.speed);
  }

  /** A spectator: the players' agreed hash at this tick differs from mine -> the latest snapshot again. */
  private check() {
    const h = this.checks.get(this.clk);
    for (const t of this.checks.keys()) if (t <= this.clk) this.checks.delete(t);
    if (h === undefined) return;
    this.checked++;
    if (h === hashState(this.sim)) return;
    this.desyncs++;
    this.onStall?.('desync');
  }

  /** A spectator's device that cannot keep up: effects off while far behind for SPEC_SLOW_MS, back on when live. */
  private slowCheck(left: number, target: number, far: number) {
    const now = performance.now();
    const slow = left > far && now - this.loadedAt > 20_000; // (the first 20 s after a join / resync: its replay, not a slow device)
    if (this.lite ? left > target * 1.5 : !slow) this.liteSince = 0;
    else if (!this.liteSince) this.liteSince = now;
    else if (now - this.liteSince > (this.lite ? SPEC_OK_MS : SPEC_SLOW_MS)) ((this.lite = !this.lite), (this.liteSince = 0));
  }

  /** The room ended the game: run every tick it sealed (quietly) so this device's sim and stats are at the end. */
  finishSealed() {
    if (!this.net || !this.netStarted) return;
    let n = 0;
    while (this.clk <= this.upTo && !this.simEnded && n++ < 200_000) {
      const cmds = this.cmdLog.get(this.clk) ?? [];
      const ev = step(this.sim, cmds);
      this.stats.step(this.sim, ev);
    }
    this.stats.save(this.seed);
  }

  private lastProg = 0;
  /** 1인 room, my seat: run like a game on this device; every command goes to the room with the tick it ran on. */
  private updateLead(deltaMs: number) {
    const net = this.net!;
    if (!net.paused && !this.simEnded) this.acc += Math.min(deltaMs, 1000) * (this.sim.duel ? NET.speedBase : net.speed); // (일기토: always x1)
    let steps = 0;
    while (this.acc >= TICK_MS && steps < 100 && !this.simEnded) {
      this.acc -= TICK_MS;
      steps++;
      const tick = this.clk;
      const cmds = this.queue;
      this.queue = [];
      for (const cmd of cmds) net.send({ t: 'cmd', cmd, tick, r: this.sim.round });
      const ev = step(this.sim, cmds);
      this.stats.step(this.sim, ev);
      this.emit(ev);
      this.upTo = this.clk - 1;
      this.afterTick();
    }
    if (steps >= 100) this.acc = 0;
    // my progress: the room seals up to it (also while paused: it keeps the room's pause timer going)
    const now = performance.now();
    if (now - this.lastProg >= (net.spectators > 0 ? NET.leadProgSpecMs : NET.leadProgMs)) {
      this.lastProg = now;
      net.send({ t: 'prog', tick: this.clk - 1, r: this.sim.round });
    }
  }

  /**
   * Safety net: catching up without progress for STALL_MS (paused rooms excepted), or my sim ended a game the room keeps
   * sealing far past the end (a wrong replay: the room would have ended it within seconds) -> the log again.
   */
  private watchdog(speed: number) {
    const now = performance.now();
    if (this.clk !== this.progressTick || this.net?.paused) {
      this.progressTick = this.clk;
      this.progressAt = now;
      return;
    }
    const overrun = this.simEnded && this.upTo - this.clk > ENDED_OVERRUN * speed;
    if ((this.catchingUp || overrun) && now - this.progressAt > STALL_MS) {
      this.progressAt = now;
      this.onStall?.(overrun ? 'ended early' : 'no progress');
    }
  }

  private afterTick() {
    const net = this.net!;
    const t = this.clk;
    if (!net.seated) return; // spectators only watch
    if (t % NET.hashEvery === 0) {
      const h = hashState(this.sim);
      // 1인 rooms: my summary rides along (no extra message): the record if I leave mid-game (the same rule as 1인 alone)
      net.send({ t: 'hash', tick: t, h, r: this.sim.round, ...(oneRoad(this.mode) && t % NET.soloSumEvery === 0 ? { sum: this.summary() } : {}) });
      // every few rounds the host also sends the whole state (compressed): late joiners replay from there
      if (net.isHost && this.sim.phase === 'running' && this.sim.round >= this.snapRound + NET.snapEveryRounds) {
        this.snapRound = this.sim.round;
        const json = JSON.stringify(this.sim);
        void packState(json).then((data) => net.send({ t: 'snapshot', tick: t, h, data }));
      }
    }
    // 2인 경쟁: the first castle fell -> every player reports the result now (the winner may play on, or leave)
    if (!this.vsSent && this.sim.vsWinner !== undefined) {
      this.vsSent = true;
      net.send({ t: 'summary', sum: this.summary() });
    }
    if (net.isHost && !this.endSent && (this.sim.phase === 'won' || this.sim.phase === 'lost')) {
      this.endSent = true;
      if (this.leads) net.send({ t: 'prog', tick: t - 1, r: this.sim.round }); // (the room has every tick of the result)
      net.send({ t: 'end', won: isClear(this.sim), conquered: this.sim.phase === 'won' || this.sim.conq !== undefined, round: this.sim.round, castleHp: this.sim.castleHp, sum: this.summary() });
    }
  }

  /** Host answers a snapshot request with its current state. */
  sendSnapshot() {
    this.net?.send({ t: 'snap', tick: this.clk, state: JSON.stringify(this.sim) });
  }
}

// 1인 기록 검증: re-simulate ranking candidates (stdin: VerifyEntry[] as JSON) with THIS checkout's sim and print one
// result per entry (stdout: JSON). Self-contained (only ../src/sim): scripts/verify.ts copies it into an older build's
// checkout when that build's sim differs from today's.
//   ok      the claimed result can be reached: round / damage / kills less than 10% above the replay at the claimed
//           tick, a claimed 완전 정복 really happened, and the game took long enough in real time (2.6x at most)
import { text } from 'node:stream/consumers';
import { createSim, isClear, step, type Command } from '../src/sim';

type LogCmd = Record<string, unknown> & { t: string; on?: number };
interface Entry {
  id: string;
  seed: number;
  easy: boolean;
  daily?: true;
  aug?: true;
  ticks: number;
  log: string;
  at: number;
  t0: number;
  claim: { round: number; won: boolean; conquered: boolean; dmg: number; kills: number };
  lv?: number;
}

const MAX_SPEED = 2.6; // 2배속 (2 x NET.speedBase)
const TPS = 20;
const MARGIN = 1.1; // a claim this far above the replay is rejected; smaller differences pass
const overBy = (claim: number, replay: number) => claim > replay && claim >= replay * MARGIN;
// the input clock (log v2, 2026-11-17): the world's ticks plus the 일기토 frames (the world stands still in a duel). An
// older build's sim has no duels (duelT absent): the plain tick, as before
const clk = (s: { tick: number; duelT?: number }) => s.tick + (s.duelT ?? 0);

async function unpack(text: string): Promise<[number, LogCmd][]> {
  const bin = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const rows = JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()) as [number, LogCmd][];
  let t = 0;
  return rows.map(([d, c]) => [(t += d), c]);
}

async function check(e: Entry): Promise<{ id: string; ok: boolean; why: string }> {
  let log: [number, LogCmd][];
  try {
    log = await unpack(e.log);
  } catch {
    return { id: e.id, ok: false, why: '입력 기록을 읽을 수 없음' };
  }
  const s = createSim(e.seed >>> 0, 'solo', e.easy, !!e.daily, !!e.aug);
  if ((e.lv ?? 1) < 2) delete (s as { duelSeed?: number }).duelSeed; // a log v1 game had no 일기토
  if ((e.lv ?? 1) < 3) delete (s as { mr?: 1 }).mr; // ...a log before v3 no 신화
  if ((e.lv ?? 1) < 4) delete (s as { ir?: 1 }).ir; // ...a log before v4 ends at 110 (no 무한도전)
  const at = new Map<number, LogCmd[]>();
  for (const [t, c] of log) {
    if (t < 0 || t > e.ticks) return { id: e.id, ok: false, why: `기록 범위 밖의 입력 (tick ${t})` };
    at.set(t, [...(at.get(t) ?? []), c]);
  }
  let hold = false;
  while (clk(s) < e.ticks && s.phase !== 'won' && s.phase !== 'lost') {
    const cmds: Command[] = [];
    for (const c of at.get(clk(s)) ?? []) {
      if (c.t === '_hold') hold = c.on === 1;
      else cmds.push({ ...c, seat: 1 } as unknown as Command);
    }
    if (hold) s.prepHold = true;
    else delete s.prepHold;
    step(s, cmds);
  }
  const got = { round: s.round, won: isClear(s), conquered: s.phase === 'won' || (s as { conq?: number }).conq !== undefined, dmg: s.dmg.total[0], kills: s.kills[0] };
  const c = e.claim;
  const why: string[] = [];
  if (overBy(c.round, got.round)) why.push(`라운드 ${c.round} > 재현 ${got.round}`);
  if (overBy(c.dmg, got.dmg)) why.push(`피해량 ${c.dmg} > 재현 ${Math.round(got.dmg)}`);
  if (overBy(c.kills, got.kills)) why.push(`처치 ${c.kills} > 재현 ${got.kills}`);
  if (c.conquered && !got.conquered) why.push('완전 정복 아님');
  const minMs = (Math.max(0, s.tick) / (TPS * MAX_SPEED)) * 1000 * 0.9;
  if (e.at - e.t0 < minMs) why.push(`너무 빠름: ${Math.round((e.at - e.t0) / 1000)}초 < ${Math.round(minMs / 1000)}초`);
  return { id: e.id, ok: !why.length, why: why.join(', ') || `재현 일치 (라운드 ${got.round})` };
}

const input = await text(process.stdin);
const out = [];
for (const e of JSON.parse(input) as Entry[]) out.push(await check(e));
process.stdout.write(JSON.stringify(out));

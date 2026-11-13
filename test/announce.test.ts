// General reveal announcements (src/game/announcePlan.ts): events -> reveals -> queue; the same on every client.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { GENERAL_QUOTES } from '../config/generalQuotes';
import { ANNOUNCE_MS, enqueue, planAnnouncements, quotesDoc, rareTitle, revealsFromEvents, type Announce, type Reveal } from '../src/game/announcePlan';
import { botCommand, createSim, getDef, step, type Command, type SimState } from '../src/sim';

/** A bot game; returns the planned announcements per tick (kept only where there are some). */
function botGame(seed: number, toRound: number): { s: SimState; plans: string[]; reveals: Reveal[]; check: boolean } {
  const s = createSim(seed);
  const plans: string[] = [];
  const reveals: Reveal[] = [];
  let check = true;
  while (s.round < toRound) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0)
      for (const t of [0, 1] as const) {
        const c = botCommand(s, t);
        if (c) cmds.push(c);
      }
    const ev = step(s, cmds);
    const r = revealsFromEvents(ev);
    // every reveal is a general the team really holds right after the step
    for (const x of r) if (!s.units.some((u) => u.team === x.team && u.def === x.def)) check = false;
    // and every draw / merge of a general is revealed
    const want = ev.filter((e) => (e.e === 'draw' && getDef(e.def).tier >= 3) || (e.e === 'merge' && getDef(e.to).tier >= 3)).length;
    if (want !== r.length) check = false;
    reveals.push(...r);
    const p = planAnnouncements(r);
    if (p.length) plans.push(`${s.tick}:${JSON.stringify(p)}`);
    s.castleHp = BALANCE.castle.hp;
    if (s.phase === 'lost') s.phase = 'running';
  }
  return { s, plans, reveals, check };
}

describe('general quotes', () => {
  it('every general has a line; the doc is generated from the config', () => {
    const ids = [...GENERALS.rare, ...GENERALS.legend, ...GENERALS.ancient].map((g) => g.id);
    expect(ids.length).toBe(102); // (항우 2026-10-28; 조선 + 일본 2026-11-01; 24 more 2026-11-14)
    for (const id of ids) {
      expect(GENERAL_QUOTES[id]?.ko.length, id).toBeGreaterThan(4);
      expect(GENERAL_QUOTES[id]?.src.length, id).toBeGreaterThan(2);
    }
    expect(readFileSync(new URL('../docs/generals-quotes.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n')).toBe(quotesDoc());
  });
});

describe('reveal announcements', () => {
  it('match the draws and merges of generals, and are the same on every client', () => {
    const a = botGame(77, 30);
    const b = botGame(77, 30);
    expect(a.check).toBe(true);
    expect(a.reveals.length).toBeGreaterThan(3);
    expect(a.plans).toEqual(b.plans);
  });

  it('folds rares of one team into one banner, legends and ancients each get their own, biggest last', () => {
    const r: Reveal[] = [
      { team: 0, def: 'g:하후돈', tier: 3 },
      { team: 0, def: 'g:관우', tier: 5 },
      { team: 0, def: 'g:허저', tier: 3 },
      { team: 0, def: 'g:장비', tier: 4 },
      { team: 0, def: 'g:감녕', tier: 3 },
      { team: 1, def: 'g:곽가', tier: 3 },
    ];
    const p = planAnnouncements(r);
    expect(p.map((x) => `${x.team}${x.kind}`)).toEqual(['0rare', '0legend', '0ancient', '1rare']);
    expect(rareTitle(p[0].defs)).toBe('희귀 장수 3명: 하후돈, 허저, 감녕');
    expect(rareTitle(p[3].defs)).toBe('곽가');
  });

  it('keeps a big burst short; 짧게 is shorter', () => {
    const many: Reveal[] = [...Array(6)].map((_, i) => ({ team: 0, def: i % 2 ? 'g:유비' : 'g:조조', tier: i % 2 ? 4 : 5 }));
    const p = planAnnouncements(many);
    const total = p.reduce((a, x) => a + x.ms, 0);
    expect(total).toBeLessThanOrEqual(3 * ANNOUNCE_MS.min.legend + 3 * ANNOUNCE_MS.min.ancient);
    for (const x of p) expect(x.ms).toBeGreaterThanOrEqual(ANNOUNCE_MS.min[x.kind]);
    const short = planAnnouncements([{ team: 1, def: 'g:조조', tier: 5 }], true);
    expect(short[0].ms).toBe(ANNOUNCE_MS.short.ancient);
  });

  it('a new rare banner joins one still waiting in the queue', () => {
    const q: Announce[] = [{ kind: 'legend', team: 0, defs: ['g:유비'], ms: 3000 }, { kind: 'rare', team: 0, defs: ['g:허저'], ms: 2000 }];
    enqueue(q, [{ kind: 'rare', team: 0, defs: ['g:감녕'], ms: 2000 }, { kind: 'rare', team: 1, defs: ['g:곽가'], ms: 2000 }]);
    expect(q.length).toBe(3);
    expect(q[1].defs).toEqual(['g:허저', 'g:감녕']);
  });
});

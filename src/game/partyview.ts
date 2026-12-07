// 개인 모드 together (2026-12-04, docs/intent/personal-mode.md): up to 4 players start at once, each in a game of their
// own (a room each: worker Room.startParty). 넘겨 보기: the squares under the round chip (홍 청 황 녹: one per member, in
// the party's order, only when started together) show that member's game. My own game keeps running meanwhile (its
// client ticks by itself: src/game/client.ts start); another member's game is watched through a spectator connection to
// their room (a second Client + Session), drawn by the game scene in place of mine. My game asking for me (일기토,
// 천기누설) brings my own board back.

import type { PartyMember } from '../net/protocol';
import { Session, type SessionOptions } from '../net/session';
import type { RoomLink } from '../net/link';
import { t, tt } from '../i18n';
import { Client } from './client';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

const COLORS = ['red', 'blue', 'gold', 'green'];
const NAMES = ['홍', '청', '황', '녹'];

interface Host {
  own: Client;
  link: () => RoomLink | undefined; // the room I am in (my own game, or one I watch)
  room: () => number;
  options: (room: number) => SessionOptions;
}

let host: Host | null = null;
let showView: ((c: Client) => void) | null = null;
let watching: { room: number; client: Client; session: Session } | null = null;
// 증강 개인 (a 2-player mode): the partner's game, watched all along through a spectator connection to their room, drawn
// live on the right half of my map (src/game/aug-partner.ts) - no squares, no switching the view
let partner: { room: number; client: Client; session: Session; nick: string } | null = null;
const augParty = () => host?.link()?.mode === 'aug';

/** The lobby: who I am and where (once). */
export function mountParty(h: Host) {
  host = h;
  h.own.onEvents((ev) => {
    // my own game wants me (a timed choice): back to my board
    if (watching && ev.some((e) => e.e === 'duelOpen' || (e.e === 'mythDraft' && e.team === h.own.team))) partyView(h.room());
  });
}

/** The game scene: how to draw another client's game (and mine again). */
export function partyScene(fn: (c: Client) => void) {
  showView = fn;
}

/** The party of the room I am in ([] = a game alone). */
export const party = (): PartyMember[] => {
  const p = host?.link()?.party ?? [];
  return p.length > 1 ? p : [];
};

/** The room whose game is on screen. */
export const viewedRoom = (): number => watching?.room ?? host?.room() ?? 0;

/** The squares (under the round chip): one per member; '' when not started together. */
export function partyBar(): string {
  const p = party();
  if (!p.length || augParty()) return '';
  const on = viewedRoom();
  return `<span class="pvbar">${p
    .map((m, i) => `<button class="wbtn sm pvsq ${COLORS[i]}${m.room === on ? ' on' : ''}" data-pv="${m.room}" title="${esc(tt`${m.nick} 님의 판`)}">${t(NAMES[i])}</button>`)
    .join('')}${watching ? `<small class="pvwho">${esc(partyWatching())}</small>` : ''}</span>`;
}

/** Whose game is on screen, for a line under the squares ('' = mine). */
export function partyWatching(): string {
  if (!watching) return '';
  const m = party().find((x) => x.room === watching!.room);
  return m ? tt`${m.nick} 님의 판` : '';
}

/** Show that member's game (my own room: my own game again). */
export function partyView(room: number) {
  if (!host || !showView || augParty()) return;
  if (room === (watching?.room ?? host.room())) return;
  const old = watching;
  watching = null;
  if (room === host.room()) showView(host.own);
  else {
    const c = new Client(0);
    c.mode = 'solo';
    const session = new Session(c, host.options(room), { onStart: () => c.start() });
    c.start();
    watching = { room, client: c, session };
    showView(c);
  }
  old?.session.leave();
}

/** Leaving the room / a new game: my own board, the watching connection closed. */
export function partyReset() {
  if (watching && host && showView) showView(host.own);
  watching?.session.leave();
  watching = null;
  partner?.session.leave();
  partner = null;
}

// dev: window.__augPartner(stateJson) - a partner whose game is a saved state, running here (the perf scripts: both halves late)
let devPartner: { client: Client; nick: string } | null = null;
if (import.meta.env.DEV)
  (window as unknown as { __augPartner: unknown }).__augPartner = (json: string) => {
    const c = new Client(0);
    c.mode = 'solo';
    c.aug = true;
    c.reset(1);
    const st = JSON.parse(json) as Record<string, unknown>;
    const sim = c.sim as unknown as Record<string, unknown>;
    for (const k of Object.keys(sim)) delete sim[k];
    Object.assign(sim, st);
    c.netStarted = true;
    c.onEvents(() => {
      if (c.sim.phase === 'lost') c.sim.phase = 'running';
      c.sim.castleHp = Math.max(c.sim.castleHp, 1);
    });
    c.start();
    devPartner = { client: c, nick: 'partner' };
    return { round: c.sim.round, enemies: c.sim.enemies.length };
  };

/** 증강 개인 together: the partner's game (a mirror of it, kept in step by a spectator connection; null = playing
 *  alone, or not connected yet). Opened on first ask, while my own game runs; it never makes a sound. */
export function augPartner(): { client: Client; nick: string } | null {
  if (devPartner) return devPartner;
  if (!host || !augParty()) return null;
  const other = party().find((m) => m.room !== host!.room());
  if (!other) return null;
  if (partner?.room !== other.room) {
    partner?.session.leave();
    const c = new Client(0);
    c.mode = 'solo';
    const session = new Session(c, host.options(other.room), { onStart: () => c.start() });
    c.start();
    partner = { room: other.room, client: c, session, nick: other.nick };
  }
  return partner.client.netStarted ? partner : null;
}

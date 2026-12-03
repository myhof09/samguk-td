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
  if (!p.length) return '';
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
  if (!host || !showView) return;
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
}

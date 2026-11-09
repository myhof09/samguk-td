// Merge requests from the UI (click again / button / M key): the sim's partner choice (any 2 of the same tier),
// then the command.

import { BALANCE } from '../../config/balance';
import { canMerge, mergeCandidates, mergePickable, mergePickReady, mergePartners, type Unit } from '../sim';
import type { Client } from './client';
import { tt } from '../i18n';

export function requestMerge(client: Client, unitId: number): boolean {
  const s = client.sim;
  const u = s.units.find((x) => x.id === unitId && x.team === client.team);
  if (!u) return false;
  const partners: Unit[] = mergePartners(s, u);
  if (partners.length < BALANCE.merge.count - 1) {
    client.addLog(tt`같은 등급 ${BALANCE.merge.count}명이 필요해요`, 'warn');
    return false;
  }
  client.send({ t: 'merge', seat: client.seat, unit: u.id, with: partners.map((p) => p.id) });
  return true;
}

/**
 * 합성 by drag: a unit dropped on another of mine of the same tier merges them with one more of that tier (the target
 * keeps its place and becomes the result). The 2 partners [dragged, third], or null (no third / not mergeable: the
 * drop swaps as before).
 */
export function dragMergeWith(client: Client, dragId: number, targetId: number): Unit[] | null {
  const s = client.sim;
  const busy = mergeBusy(client);
  const mine = (id: number) => s.units.find((x) => x.id === id && x.team === client.team && !busy.has(x.id));
  const a = mine(dragId);
  const b = mine(targetId);
  if (!a || !b || a === b || !canMerge(s, a)) return null;
  const twins = mergeCandidates(s, b);
  if (!twins.includes(a)) return null;
  const third = mergePartners(s, b).concat(twins).find((o) => o !== a && o !== b && !busy.has(o.id));
  return third ? [a, third] : null;
}

// ---------------------------------------------------------------- 합성 by hand
// 합성 button -> select mode: tap 3 generals / soldiers of one tier (only valid ones can be picked, the rest dim), then
// 확인 sends ONE merge command {unit: first pick, with: the other two} (the first pick keeps its place and becomes
// the result, as in the card's 합성). Tapping elsewhere or 합성 again cancels. The rules are the sim's (mergePickable).

/** Units whose merge is on its way (a room's command not yet run). */
export function mergeBusy(client: Client): Set<number> {
  const busy = new Set<number>();
  for (const { cmd } of client.pendingCmds) if (cmd.t === 'merge') for (const id of [cmd.unit, ...(cmd.with ?? [])]) busy.add(id);
  return busy;
}

/** The units that can be picked now (empty when not in select mode). */
export function mergePickableNow(client: Client): Set<number> {
  return client.mergePick ? mergePickable(client.sim, client.team, client.mergePick, mergeBusy(client)) : new Set();
}

export function enterMerge(client: Client) {
  client.selected = null;
  client.detail = false;
  client.mergePick = [];
}

export function cancelMerge(client: Client) {
  client.mergePick = null;
}

/** A tap on one of my units in select mode: pick / unpick it (only a pickable one is picked). */
export function toggleMergePick(client: Client, unitId: number) {
  const pick = client.mergePick;
  if (!pick) return;
  const i = pick.indexOf(unitId);
  if (i >= 0) {
    pick.splice(i, 1); // (the first one leaving: the next becomes the first; the tier choice stays with the rest)
    return;
  }
  if (pick.length >= BALANCE.merge.count || !mergePickableNow(client).has(unitId)) return;
  pick.push(unitId);
}

export function mergePickReadyNow(client: Client): boolean {
  return !!client.mergePick && mergePickReady(client.sim, client.team, client.mergePick, mergeBusy(client));
}

/** 확인: one merge command for the 3 picked; the picks clear (select mode goes on while sets are left). */
export function confirmMerge(client: Client): boolean {
  const pick = client.mergePick;
  if (!pick || !mergePickReadyNow(client)) return false;
  client.send({ t: 'merge', seat: client.seat, unit: pick[0], with: pick.slice(1) });
  client.mergePick = [];
  return true;
}

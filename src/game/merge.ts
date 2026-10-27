// Merge requests from the UI (click again / button / M key): the sim's partner choice (any 2 of the same tier),
// then the command.

import { BALANCE } from '../../config/balance';
import { mergePartners, type Unit } from '../sim';
import type { Client } from './client';

export function requestMerge(client: Client, unitId: number): boolean {
  const s = client.sim;
  const u = s.units.find((x) => x.id === unitId && x.team === client.team);
  if (!u) return false;
  const partners: Unit[] = mergePartners(s, u);
  if (partners.length < BALANCE.merge.count - 1) {
    client.addLog(`같은 등급 ${BALANCE.merge.count}명이 필요해요`, 'warn');
    return false;
  }
  client.send({ t: 'merge', seat: client.seat, unit: u.id, with: partners.map((p) => p.id) });
  return true;
}

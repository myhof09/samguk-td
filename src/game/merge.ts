// Merge requests from the UI (click again / button / M key): the sim's partner choice, a confirm
// when the three have mixed tiers (the roll starts from the lowest tier), then the command.

import { BALANCE } from '../../config/balance';
import { getDef, mergePartners, type Unit } from '../sim';
import type { Client } from './client';

export function requestMerge(client: Client, unitId: number): boolean {
  const s = client.sim;
  const u = s.units.find((x) => x.id === unitId && x.team === client.team);
  if (!u) return false;
  const partners: Unit[] = mergePartners(s, u);
  if (partners.length < BALANCE.merge.count - 1) {
    client.addLog(`같은 병종 병사 또는 같은 등급 무장 ${BALANCE.merge.count}명이 필요해요`, 'warn');
    return false;
  }
  const tiers = new Set([u, ...partners].map((x) => getDef(x.def).tier));
  if (tiers.size > 1 && !window.confirm('높은 등급이 손해를 볼 수 있어요. (가장 낮은 등급 기준으로 합성)\n합성할까요?')) return false;
  client.send({ t: 'merge', seat: client.seat, unit: u.id, with: partners.map((p) => p.id) });
  return true;
}

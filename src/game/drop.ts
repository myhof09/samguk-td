import { BALANCE } from '../../config/balance';
import { mergeCandidates, mergePickReady, type SimState, type Unit } from '../sim';

/** Preserve the game's existing three-material rule, including locks and reserved materials. */
export function mergeDropIds(s: SimState, source: Unit, target: Unit, busy: ReadonlySet<number>): number[] | null {
  if (source.id === target.id || source.team !== target.team) return null;
  const candidates = mergeCandidates(s, target).filter(u => !busy.has(u.id));
  if (!candidates.some(u => u.id === source.id)) return null;
  const ids = [target.id, source.id, ...candidates.filter(u => u.id !== source.id && u.id !== target.id).map(u => u.id)].slice(0, BALANCE.merge.count);
  return mergePickReady(s, source.team, ids, busy) ? ids : null;
}

export function dropHaptic() {
  if (/Android/i.test(navigator.userAgent) && typeof navigator.vibrate === 'function') navigator.vibrate(12);
}

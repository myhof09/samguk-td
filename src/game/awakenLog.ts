// 무기 각성: which generals this player has ever awakened (the 장수 도감 marks them and shows their weapon art). Kept in
// this browser (no requests) and merged with the record's list (Profile.awk) whenever the records screen loaded it.
import type { Client } from './client';

const KEY = 'samguk.awakened';
let cache: Set<string> | null = null;

export function everAwakened(): Set<string> {
  if (cache) return cache;
  try {
    cache = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    cache = new Set();
  }
  return cache;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify([...everAwakened()]));
  } catch {
    /* (private mode: this session only) */
  }
}

/** An awakening on the field: remembered when it is this player's own general. */
export function rememberAwakened(client: Client, team: number, id: string) {
  if (client.spectating || team !== client.team) return;
  if (everAwakened().has(id)) return;
  everAwakened().add(id);
  save();
}

/** The record's list (general ids), when the records screen fetched it anyway. */
export function noteAwakened(ids: Iterable<string>) {
  let n = 0;
  for (const id of ids) if (!everAwakened().has(id)) (everAwakened().add(id), n++);
  if (n) save();
}

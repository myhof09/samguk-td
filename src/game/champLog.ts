// 일기토 도감: the duel champions this player has met / beaten (1 met, 2 beaten). Kept in this browser (no requests) and
// merged with the record's (Profile.one.champ) whenever the records screen loaded it, like the awakenings (awakenLog.ts).
const KEY = 'samguk.champs';
let cache: Record<string, number> | null = null;

export function champSeen(): Record<string, number> {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    cache = {};
  }
  return cache;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(champSeen()));
  } catch {
    /* (private mode: this session only) */
  }
}

/** A champion met (1) or beaten (2) in my own duel. */
export function rememberChamp(id: string, beaten: boolean) {
  const m = champSeen();
  const v = beaten ? 2 : 1;
  if ((m[id] ?? 0) >= v) return;
  m[id] = v;
  save();
}

/** The record's map, when the records screen fetched it anyway. */
export function noteChamps(rec: Record<string, number> | undefined) {
  if (!rec) return;
  const m = champSeen();
  let n = 0;
  for (const [id, v] of Object.entries(rec)) if ((m[id] ?? 0) < v) ((m[id] = v), n++);
  if (n) save();
}

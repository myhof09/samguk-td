// The lobby profile's avatar: a portrait the player unlocked by playing (a general they put on the field, a boss they
// defeated). Kept on this device only (localStorage): the unlocks are noted from the game's own events (no request),
// my profile is merged in only if it was already loaded this visit (records-ui's cache), and the choice is written
// only when it changes. Generals use their info-card portraits; bosses their own portrait (손오공, 치우천왕) or their
// field sprite from the enemy atlas.

import { BOSS_NAME } from '../../config/bosses';
import { getDef, type SimEvent, type SimState } from '../sim';
import { portraitUrl } from './unitcard';
import { myProfileCache } from './records-ui';

const UNLOCK_KEY = 'samguk-avatars';
const CHOICE_KEY = 'samguk-avatar';
const ATLAS = import.meta.glob('../../art/enemies_atlas.{webp,json}', { eager: true, import: 'default' }) as Record<string, unknown>;
const ATLAS_URL = Object.entries(ATLAS).find(([p]) => p.endsWith('.webp'))?.[1] as string | undefined;
const ATLAS_JSON = Object.entries(ATLAS).find(([p]) => p.endsWith('.json'))?.[1] as
  | { frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>; meta: { size: { w: number; h: number } } }
  | undefined;
const BOSS_PORTRAIT = import.meta.glob('../assets/portraits/boss_{90,100,110}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

function read(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(UNLOCK_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

let known: Set<string> | null = null;
const valid = (id: string) => (id.startsWith('b:') ? !!BOSS_NAME[Number(id.slice(2))] : id.startsWith('g:') && !!safeDef(id)?.skill);
function safeDef(id: string) {
  try {
    return getDef(id);
  } catch {
    return undefined;
  }
}

/** Add unlocks (one write, only when something is new). */
function unlock(ids: string[]) {
  known ??= read();
  const fresh = ids.filter((id) => valid(id) && !known!.has(id));
  if (!fresh.length) return;
  for (const id of fresh) known.add(id);
  try {
    localStorage.setItem(UNLOCK_KEY, JSON.stringify([...known]));
  } catch {
    /* blocked */
  }
}

/** From a game's events: a boss killed (its round's boss) and, at each round start, my generals on the field. */
export function noteAvatarEvents(s: SimState, team: number, ev: SimEvent[]) {
  const ids: string[] = [];
  for (const e of ev) {
    if (e.e === 'kill' && e.tier === 'boss' && e.team === team) ids.push(`b:${Math.min(100, Math.ceil(s.round / 10) * 10)}`);
    else if (e.e === 'round') for (const u of s.units) if (u.team === team && u.cell >= 0 && u.def.startsWith('g:')) ids.push(u.def);
  }
  if (ids.length) unlock(ids);
}

/** Every unlocked avatar: generals first (by name), then bosses by round. */
export function unlockedAvatars(): string[] {
  known ??= read();
  const pr = myProfileCache();
  if (pr) {
    const extra: string[] = [];
    for (const k of [...Object.keys(pr.mains ?? {}), ...Object.keys(pr.gens ?? {})]) extra.push(k.startsWith('g:') ? k : `g:${k}`);
    for (const [r, v] of Object.entries(pr.boss ?? {})) if (v[1] > 0) extra.push(`b:${r}`);
    unlock(extra);
  }
  const all = [...known].filter(valid);
  const gens = all.filter((id) => id.startsWith('g:')).sort();
  const bosses = all.filter((id) => id.startsWith('b:')).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
  return [...gens, ...bosses];
}

export function chosenAvatar(): string {
  try {
    const id = localStorage.getItem(CHOICE_KEY) ?? '';
    return valid(id) ? id : '';
  } catch {
    return '';
  }
}

/** Save the choice (only when it changed). */
export function chooseAvatar(id: string) {
  if (id === chosenAvatar()) return;
  try {
    localStorage.setItem(CHOICE_KEY, id);
  } catch {
    /* blocked */
  }
}

/** An avatar's display name (the general's / boss's Korean name; the caller translates). */
export const avatarName = (id: string): string => (id.startsWith('b:') ? BOSS_NAME[Number(id.slice(2))] ?? '' : safeDef(id)?.name ?? '');

/** The avatar picture (`px` square): a portrait <img>, or the boss's atlas frame as a background crop. */
export function avatarHtml(id: string, px: number): string {
  if (id.startsWith('g:')) {
    const def = safeDef(id);
    const url = def ? portraitUrl(def) : '';
    return url ? `<img class="avimg" src="${url}" alt="" width="${px}" height="${px}">` : '';
  }
  const r = Number(id.slice(2));
  const own = Object.entries(BOSS_PORTRAIT).find(([p]) => p.endsWith(`boss_${r}.webp`))?.[1];
  if (own) return `<img class="avimg" src="${own}" alt="" width="${px}" height="${px}">`;
  const f = ATLAS_JSON?.frames[`boss_${r}`] ?? ATLAS_JSON?.frames[`boss_${r}_0`];
  if (!f || !ATLAS_URL || !ATLAS_JSON) return '';
  const k = px / f.frame.w;
  const { w, h } = ATLAS_JSON.meta.size;
  return `<span class="avimg avboss" style="width:${px}px;height:${px}px;background:url('${ATLAS_URL}') ${-f.frame.x * k}px ${-f.frame.y * k}px / ${w * k}px ${h * k}px no-repeat"></span>`;
}

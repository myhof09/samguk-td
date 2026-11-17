// 일기토 items (config/items.ts) on screen: the effect line, a unit card / tooltip row, the icon (art/items), and this browser's 도감 (seen as a prize / got), merged with the record's (AchState.items /
// itemSeen) whenever the 업적 window loaded it. No requests of its own.
import { DUEL_ITEM, ITEM_BY_ID, ITEM_GRADES, type ItemDef } from '../../config/items';
import { getDef, itemOf, type Unit } from '../sim';
import ICONS from '../../art/items/items.json';
const ICON_URL = Object.values(import.meta.glob('../../art/items/items.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)[0];
import { t, td, tt } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const GRADE_COLOR = ['#c8c0b0', '#5aa0e8', '#c070f0', '#f0b030'];

/** An item's effect at strength k (its general's: cavalry x1.5, owner x1.3). */
export function itemEffect(it: ItemDef, k = 1): string {
  const v = it.v * k;
  const p = +(v * 100).toFixed(1);
  switch (it.stat) {
    case 'atk': return tt`공격력 +${p}%`;
    case 'aspd': return tt`공격 속도 +${p}%`;
    case 'crit': return tt`치명타 확률 +${p}%p`;
    case 'critDmg': return tt`치명타 피해 +${p}%`;
    case 'range': return tt`사거리 +${+v.toFixed(2)}칸`;
    case 'skillCd': return tt`스킬 쿨타임 -${p}%`;
    case 'skillDmg': return tt`스킬 피해 +${p}%`;
    case 'amp': return tt`때린 적이 받는 피해 +${p}% (${DUEL_ITEM.ampSec}초)`;
    case 'killHaste': return tt`처치하면 ${it.sec ?? 2}초간 공격 속도 +${p}%`;
    case 'eliteDmg': return tt`정예·전설·보스에게 피해 +${p}%`;
    case 'farDmg': return tt`${DUEL_ITEM.far}칸 넘게 떨어진 적에게 피해 +${p}%`;
    case 'nearDmg': return tt`${DUEL_ITEM.near}칸 안의 적에게 피해 +${p}%`;
    case 'firstHit': return tt`적마다 첫 타격 피해 +${p}%`;
    case 'slowDmg': return tt`감속된 적에게 피해 +${p}%`;
    case 'splash': return tt`공격이 주변 ${DUEL_ITEM.splashR}칸에 ${p}% 범위 피해`;
    case 'hp': return tt`일기토 체력 +${p}%`;
    case 'guard': return tt`일기토에서 받는 피해 -${p}%`;
    case 'ccRes': return tt`기절·봉인 시간 -${p}%`;
    case 'move': return tt`일기토 이동 속도 +${p}%`;
    case 'aura': return tt`주변 ${DUEL_ITEM.auraR}칸 아군 공격 속도 +${p}%`;
    case 'bossDmg': return tt`보스에게 피해 +${p}%`;
    case 'skillHaste': return tt`스킬을 쓰면 ${it.sec ?? 3}초간 공격 속도 +${p}%`;
  }
}

/** The rules that come with a horse / gear (one short line). */
export function itemRule(it: ItemDef): string {
  return it.kind === 'horse' ? t('말: 기병으로도 계산 (상성은 유리한 쪽) · 기병이 타면 효과 1.5배') : t('마구: 병종은 그대로');
}

/** An item's icon (art/items, a CSS sprite of the atlas) on its grade's colour; without the art: 馬 / 具. */
export function itemIcon(it: ItemDef, size = 28): string {
  const f = ICONS.frames[it.id as keyof typeof ICONS.frames] as { x: number; y: number; w: number; h: number } | undefined;
  if (!f || !ICON_URL) return `<span class="itemicon g${it.grade}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.6)}px">${it.kind === 'horse' ? '馬' : '具'}</span>`;
  const k = size / f.h;
  return `<span class="itemicon art g${it.grade}" style="width:${size}px;height:${size}px;background-image:url(${ICON_URL});background-size:${ICONS.size.w * k}px ${ICONS.size.h * k}px;background-position:${-f.x * k + (size - f.w * k) / 2}px ${-f.y * k}px"></span>`;
}

export const itemName = (it: ItemDef) => `${td(it.name)} <small class="ig${it.grade}">${t(ITEM_GRADES[it.grade])}</small>`;

/** A unit's item on its info card / tooltip ('' when none). */
export function itemRow(u: Unit, short = false): string {
  const o = itemOf(u);
  if (!o) return '';
  const owner = o.it.owners?.includes(getDef(u.def).name);
  return `<div class="${short ? 'tipitem' : 'uitem'}">${itemIcon(o.it, short ? 20 : 26)}<div><b>${itemName(o.it)}</b>${owner ? `<em class="iowner">${t('주인을 알아본 명마')}</em>` : ''}<p>${esc(itemEffect(o.it, o.k))}</p>${short ? '' : `<small>${esc(itemRule(o.it))}</small>`}</div></div>`;
}

// ---------------------------------------------------------------- this browser's 도감
const KEY = 'samguk.items';
let cache: Record<string, number> | null = null;
export function itemSeen(): Record<string, number> {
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
    localStorage.setItem(KEY, JSON.stringify(itemSeen()));
  } catch {
    /* (private mode: this session only) */
  }
}
/** An item seen as a prize (1) or got (2) in my own duel. */
export function rememberItem(id: string, got: boolean) {
  if (!ITEM_BY_ID[id]) return;
  const m = itemSeen();
  const v = got ? 2 : 1;
  if ((m[id] ?? 0) >= v) return;
  m[id] = v;
  save();
}
/** The record's lists (AchState), when the 업적 window loaded them. */
export function noteItems(got: string[] | undefined, seen: string[] | undefined) {
  const m = itemSeen();
  let n = 0;
  for (const id of seen ?? []) if (ITEM_BY_ID[id] && !m[id]) ((m[id] = 1), n++);
  for (const id of got ?? []) if (ITEM_BY_ID[id] && m[id] !== 2) ((m[id] = 2), n++);
  if (n) save();
}

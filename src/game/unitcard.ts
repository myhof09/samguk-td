// Unit info card (the selected unit): portrait | header, stat rows, counters, skill box | action buttons.
// Portraits: generals and soldiers = head and shoulders from the GPT cutouts (art/portraits/build_portraits.py ->
// src/assets/portraits); without one (old builds) soldiers =
// their pixel sprite at 3x, nearest-neighbor, framed in the tier color (a general
// without a portrait falls back to the pixel sprite).

import { MYTH_PORTRAIT } from './mythart';
import { MYTH, MYTH_SKILL } from '../../config/mythic';
import { itemRow } from './items-ui';
import { BALANCE, CATEGORIES, FIRST_GENERAL_TIER, TIERS, type Category } from '../../config/balance';
import { awakeOn, allyBuffs, buffGiven, comboOn, combosOf, critBonus, fiveBuff, PROC_CRIT, procCritParts, counterIndex, cooldownTicks, fiveOn, getDef, guardOn, isCenterCell, kingdomCount, oathOn, realmOn, synergy, tigerOn, unitRangeOf, TPS, unitAttack, type SimState, type Unit, type UnitDef } from '../sim';
import { augRange } from '../sim/aug';
import { augGeneralHtml } from './aug-card';
import { COMBO_EFFECT } from './combofx';
import { GENERALS as GENERAL_LIST } from '../../config/balance';

const GENERAL_NAME: Record<string, string> = Object.fromEntries(Object.values(GENERAL_LIST).flat().map((g) => [g.id, g.name]));
import { GENERAL_INFO } from './generalInfo';
import { flagHtml } from './kingdoms';
import { fmtDmg } from './records-ui';
import { CATEGORY_KO, TIER_KO } from './scene';
import { weaponIconUrl, weaponOf } from './weaponArt';
import { awakenNums, awakenPlain, awakenTrigger } from './weaponText';
import { t, td, tt } from '../i18n';

const PORTRAITS = import.meta.glob('../assets/portraits/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const GENERALS = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SOLDIERS = import.meta.glob('../../art/sprites/soldiers/*_[0-9].png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const find = (urls: Record<string, string>, file: string) => Object.entries(urls).find(([p]) => p.endsWith(`/${file}`))?.[1] ?? '';

// ---------------------------------------------------------------- icons (inline SVG, currentColor)
const svg = (body: string) => `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
export const ICON = {
  attack: svg('<path d="M2 14 L9 7 M7 5 L11 1 L15 1 L15 5 L11 9 M5 9 L7 11 M3 11 L5 13" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
  range: svg('<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.4" fill="none"/><circle cx="8" cy="8" r="3" stroke="currentColor" stroke-width="1.4" fill="none"/><circle cx="8" cy="8" r="1" fill="currentColor"/>'),
  speed: svg('<path d="M4 2 H12 M4 14 H12 M5 2 C5 6 11 10 11 14 M11 2 C11 6 5 10 5 14" stroke="currentColor" stroke-width="1.4" fill="none"/>'),
  melee: svg('<path d="M8 1.5 L14 4 V8 C14 11.5 11 14 8 15 C5 14 2 11.5 2 8 V4 Z" stroke="currentColor" stroke-width="1.4" fill="none"/>'),
  ranged: svg('<path d="M2 14 L13 3 M9 3 H13 V7 M2 11 L5 14" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>'),
  upgrade: svg('<path d="M8 2 L13 8 H10 V14 H6 V8 H3 Z" fill="currentColor"/>'),
  merge: svg('<circle cx="4" cy="5" r="2.2" fill="currentColor"/><circle cx="12" cy="5" r="2.2" fill="currentColor"/><circle cx="8" cy="12" r="2.6" fill="currentColor"/>'),
  lock: svg('<rect x="3" y="7" width="10" height="7.5" rx="1.2" fill="currentColor"/><path d="M5 7 V5 C5 2.5 11 2.5 11 5 V7" stroke="currentColor" stroke-width="1.6" fill="none"/>'),
  sell: svg('<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" fill="none"/><rect x="6.5" y="6.5" width="3" height="3" fill="currentColor"/>'),
  store: svg('<path d="M2 7 L8 2 L14 7 V14 H2 Z" stroke="currentColor" stroke-width="1.4" fill="none"/><rect x="6.5" y="9.5" width="3" height="4.5" fill="currentColor"/>'),
  dps: svg('<path d="M9 1 L3 9 H8 L7 15 L13 6 H8 Z" fill="currentColor"/>'),
  crit: svg('<path d="M8 1 L9.8 6.2 L15 6.2 L10.8 9.4 L12.4 14.6 L8 11.4 L3.6 14.6 L5.2 9.4 L1 6.2 L6.2 6.2 Z" fill="currentColor"/>'),
};
export const CATEGORY_ICON: Record<Category, string> = {
  sword: svg('<path d="M3 13 L12 4 L14 2 L13 5 L4 14 Z M2.5 10.5 L5.5 13.5 M3 15 L1.5 13.5" stroke="currentColor" stroke-width="1.4" fill="currentColor"/>'),
  spear: svg('<path d="M2 14 L11 5" stroke="currentColor" stroke-width="1.6"/><path d="M10 3 L14 2 L13 6 L11 7 L9 5 Z" fill="currentColor"/>'),
  cavalry: svg('<path d="M3 14 V9 L5 5 L9 4 L12 2 L13 4 L14 7 L12 8 L11 7 L9 9 V14 M6 9 V14" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round"/>'),
  bow: svg('<path d="M5 2 C13 4 13 12 5 14" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M5 2 V14 M2 8 H13 M11 6 L13 8 L11 10" stroke="currentColor" stroke-width="1.2" fill="none"/>'),
  strategist: svg('<rect x="3" y="2" width="10" height="12" rx="1" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M5.5 5 H10.5 M5.5 8 H10.5 M5.5 11 H8.5" stroke="currentColor" stroke-width="1.2"/>'),
};

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const catSpan = (c: Category) => `<span class="cat cat-${c}">${CATEGORY_ICON[c]}${CATEGORY_KO[c]}</span>`;

/** 진영 시너지 line of a general: its kingdom's count on this team's field and the bonus (from 5). */
function synergyRow(s: SimState, u: Unit, d: UnitDef): string {
  const S = BALANCE.synergy;
  if (d.faction && S.anyKingdom.includes(d.faction)) return t(`<div class="usyn on">모든 진영 시너지에 +1명으로 셉니다</div>`);
  if (!d.faction || !S.kingdoms.includes(d.faction)) return '';
  const n = kingdomCount(s, u.team, d.faction);
  const on = n >= S.from;
  const pct = Math.round(n * S.perGeneral * 100);
  const what = { atk: tt`공격력 +${pct}%`, speed: tt`공격 속도 +${pct}%`, skill: tt`스킬 쿨다운·발동률 +${pct}%`, crit: tt`치명타 ${pct}% (${S.critMult}배)`, range: tt`사거리 +${pct}%`, hunt: tt`희귀 이상 적에게 피해 +${pct}%` }[S.effect[d.faction]];
  return tt`<div class="usyn ${on ? 'on' : ''}">${flagHtml(d.faction)}${esc(td(d.faction))} 시너지: 필드 ${n}명${on ? tt` → 적용 중, 맵 전체 ${what}` : tt` (${S.from}명부터)`}</div>`;
}

/** The general's own 오호대장군 buff, in words. */
export function fiveBuffText(skill: string): string {
  const F = BALANCE.five;
  const pct = (v: number) => `+${+(v * 100).toFixed(1)}%`;
  if (F.atk[skill]) return tt`공격력 ${pct(F.atk[skill])}`;
  if (F.crit[skill]) return tt`치명타 확률 ${pct(F.crit[skill])}`;
  if (F.speed[skill]) return tt`공격 속도 ${pct(F.speed[skill])}`;
  if (F.range[skill]) return tt`사거리 ${pct(F.range[skill])}`;
  return '';
}

/** The trio / five events a general belongs to: one line, on or how many are there (관우 and 장비: two in one line). */
function eventRow(s: SimState, u: Unit, d: UnitDef): string {
  const skill = d.skill ?? '';
  const here = (gens: string[]) => gens.filter((g) => s.units.some((o) => o.team === u.team && o.cell >= 0 && getDef(o.def).skill === g)).length;
  const pct = (v: number) => +(v * 100).toFixed(1);
  const parts: { on: boolean; text: string }[] = [];
  const O = BALANCE.oath;
  if (O.generals.includes(skill)) parts.push(oathOn(s, u) ? { on: true, text: tt`❀ 도원결의: 공격력 +${pct(O.atk)}%` } : { on: false, text: tt`도원결의 ${here(O.generals)}/3` });
  const G = BALANCE.guard;
  if (G.generals.includes(skill)) parts.push(guardOn(s, u) ? { on: true, text: tt`⚔ 악래와 호치: 공격 속도 +${pct(G.speed)}%` } : { on: false, text: tt`악래와 호치 ${here(G.generals)}/3 (조조·전위·허저 모이면 공격 속도 +${pct(G.speed)}%)` });
  const T = BALANCE.tiger;
  if (T.generals.includes(skill)) parts.push(tigerOn(s, u) ? { on: true, text: tt`🐯 강동의 호랑이: 치명타 확률 +${pct(T.crit)}%` } : { on: false, text: tt`강동의 호랑이 ${here(T.generals)}/3 (손견·손책·손권 모이면 치명타 확률 +${pct(T.crit)}%)` });
  const F = BALANCE.five;
  if (F.generals.includes(skill)) parts.push(fiveOn(s, u) ? { on: true, text: tt`五 오호대장군: ${fiveBuffText(skill)}` } : { on: false, text: tt`오호대장군 ${here(F.generals)}/5 (${fiveBuffText(skill)})` });
  // 소속 조합: the combinations he belongs to, members on this field (the missing ones on hover)
  for (const id of combosOf(skill)) {
    const c = BALANCE.combos[id];
    const ms = c.members as readonly string[];
    const n = here([...ms]);
    const missing = ms.filter((m) => !s.units.some((o) => o.team === u.team && o.cell >= 0 && getDef(o.def).skill === m)).map((m) => td(getDef(`g:${GENERAL_NAME[m]}`).name));
    parts.push(
      comboOn(s, u.team, id)
        ? { on: true, text: tt`<span title="${esc(COMBO_EFFECT[id])}">조합 ${td(c.name)} 발동</span>` }
        : { on: false, text: tt`<span title="${esc(missing.length ? tt`없는 장수: ${missing.join(', ')}` : '')}">조합 ${td(c.name)} ${n}/${ms.length}</span>` },
    );
  }
  if (!parts.length) return '';
  // the events that are on first; a lone event that is off keeps its longer hint
  parts.sort((a, b) => Number(b.on) - Number(a.on));
  return `<div class="usyn ev ${parts.some((p) => p.on) ? 'on' : ''}">${parts.map((p) => p.text).join(' · ')}</div>`;
}

/** 손책 / 황충: the crit chance of their skill now - base, then each bonus in green ("치명타 확률 53% = 45% +3% 오 시너지 +5% 강동의 호랑이"). */
export function procCritLine(s: SimState, u: Unit, html = true): string {
  if (!PROC_CRIT.includes(getDef(u.def).skill ?? '')) return '';
  const p = procCritParts(s, u);
  const pc = (v: number) => `${+(v * 100).toFixed(1)}%`;
  const plus = p.bonus.map((b) => (html ? ` <b class="pbon">+${pc(b.v)}</b> ${esc(b.what)}` : ` +${pc(b.v)} ${b.what}`)).join('');
  return tt`현재 치명타 확률 ${pc(p.total)}${p.bonus.length ? ` = ${pc(p.base)}${plus}` : ''}${p.total >= 1 ? t(' (최대 100%)') : ''}`;
}

const SKILL_NAME = (skill: string) => splitSkill(GENERAL_INFO[GENERAL_NAME[skill]]?.skill ?? '').name;
const BUFF_WHAT = { atk: t('피해'), speed: t('공격 속도') };

/** Buffs from other generals' skills on this unit ("+15% 유비 인덕"), and what this general gives others right now. */
function buffRows(s: SimState, u: Unit): string {
  const pc = (v: number) => `+${Math.round(v * 100)}%`;
  const got = allyBuffs(s, u).map((b) => `<b class="pbon">${pc(b.v)}${b.what === 'speed' ? t(' 공속') : ''}</b> ${esc(GENERAL_NAME[b.skill])} ${esc(SKILL_NAME(b.skill))}`);
  const give = buffGiven(s, u);
  const parts = got.length ? [tt`받는 버프: ${got.join(' · ')}`] : [];
  if (give) {
    const what = `${BUFF_WHAT[give.what]} <b class="pbon">${pc(give.v)}</b>`;
    parts.push(
      give.skill === 'caocao' && !give.active
        ? tt`${esc(SKILL_NAME(give.skill))} 대기: 발동하면 구역 아군 ${give.n}명 ${what} (${BALANCE.skills.caocao.seconds}초)`
        : tt`${esc(SKILL_NAME(give.skill))}: 지금 아군 ${give.n}명에게 ${what}`,
    );
  }
  if (!parts.length) return '';
  // one line (the card keeps its height); the whole text on hover
  const html = parts.join(' │ ');
  return `<div class="usyn buffs ${got.length || (give?.n && give.active) ? 'on' : ''}" title="${esc(html.replace(/<[^>]+>/g, ''))}">${html}</div>`;
}

/** ★ per tier (일반 1 … 전설 5), 고대 = crown. */
function tierMark(tier: number): string {
  if (tier >= 6) return `<span class="tmark tier-6">✦♛</span>`; // 신화
  if (tier >= 5) return `<span class="tmark tier-5">♛</span>`;
  return `<span class="tmark tier-${tier}">${'★'.repeat(tier + 1)}</span>`;
}

/** "간웅의 호령 (30초마다): ..." -> name, trigger, description. */
export function splitSkill(text: string): { name: string; when: string; desc: string } {
  const m = /^(.*?) \(([^)]*)\): (.*)$/.exec(text);
  if (m) return { name: m[1], when: m[2], desc: m[3] };
  const i = text.indexOf(': ');
  return i > 0 ? { name: text.slice(0, i), when: '', desc: text.slice(i + 2) } : { name: '', when: '', desc: text };
}

/** Strongest and weakest target for this category (counter cycle). */
export function counterLine(c: Category): { good: Category; bad: Category } {
  const by = (i: number) => CATEGORIES.find((t) => counterIndex(c, t) === i)!;
  return { good: by(1), bad: by(4) };
}

/** The card's text column for a unit. */
type Part = { what: string; v: number };

/** The bonuses on this unit right now, per stat (the sim's own factors, read for the card; skills' own procs aside). */
function bonusParts(s: SimState, u: Unit): { atk: Part[]; speed: Part[]; range: Part[]; crit: Part[] } {
  const syn = synergy(s);
  const R = BALANCE.realm;
  const ally = allyBuffs(s, u).map((b) => ({ what: `${GENERAL_NAME[b.skill]} ${SKILL_NAME(b.skill)}`, v: b.v, kind: b.what }));
  const on = (p: Part[]) => p.filter((x) => x.v > 0);
  return {
    atk: on([
      ...ally.filter((b) => b.kind === 'atk'),
      { what: t('촉 시너지'), v: syn.atk },
      { what: t('도원결의'), v: oathOn(s, u) ? BALANCE.oath.atk : 0 },
      { what: t('오호대장군'), v: fiveBuff(s, u, BALANCE.five.atk) },
      { what: R.names['촉'], v: realmOn(s, '촉') ? R.atk : 0 },
      { what: t('무기 각성'), v: awakeOn(s, u, getDef(u.def)) ? BALANCE.awaken.atk[TIERS[getDef(u.def).tier] as 'rare'] : 0 },
      { what: t('각성 장수의 기운'), v: u.awkBuff?.atk ?? 0 },
    ]),
    speed: on([
      ...ally.filter((b) => b.kind === 'speed'),
      { what: t('위 시너지'), v: syn.speed },
      { what: t('악래와 호치'), v: guardOn(s, u) ? BALANCE.guard.speed : 0 },
      { what: t('오호대장군'), v: fiveBuff(s, u, BALANCE.five.speed) },
      { what: R.names['위'], v: realmOn(s, '위') ? R.speed : 0 },
      { what: t('각성 장수의 기운'), v: u.awkBuff?.haste ?? 0 },
    ]),
    range: on([{ what: t('오호대장군'), v: fiveBuff(s, u, BALANCE.five.range) }]),
    crit: on([
      { what: t('군웅 시너지'), v: syn.crit },
      { what: t('강동의 호랑이'), v: tigerOn(s, u) ? BALANCE.tiger.crit : 0 },
      { what: t('오호대장군'), v: fiveBuff(s, u, BALANCE.five.crit) },
      { what: R.names['군웅'], v: realmOn(s, '군웅') ? R.crit : 0 },
    ]),
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sum = (p: Part[]) => p.reduce((a, b) => a + b.v, 0);
const prod = (p: Part[]) => p.reduce((a, b) => a * (1 + b.v), 1);
/** The green +% next to a value; the sources on hover / tap (title). */
const bonus = (p: Part[]) => (p.length ? ` <em class="pbon" title="${esc(p.map((b) => `+${pct(b.v)} ${b.what}`).join(' · '))}">+${pct(sum(p))}</em>` : '');

/** 무기 각성: the general's weapon (big icon, name, awakened skill and its effect, 각성 전 / 각성 완료). */
function weaponRow(s: SimState, u: Unit, d: ReturnType<typeof getDef>): string {
  const w = d.tier >= FIRST_GENERAL_TIER ? weaponOf(d.skill) : undefined;
  if (!w) return '';
  const on = awakeOn(s, u, d);
  const bonus = Math.round(BALANCE.awaken.atk[TIERS[d.tier] as 'rare'] * 100);
  return (
    `<div class="uweapon ${on ? 'woke' : ''}"><img class="uwicon" src="${weaponIconUrl(w.id)}" alt="">` +
    `<div class="uwtext"><div class="uwhead"><b>${esc(td(w.weapon))}</b> <small>${esc(w.hanja ?? '')}</small><span class="uwstate">${on ? t('각성 완료') : t('각성 전')}</span></div>` +
    `<div class="uwskill"><b>${esc(w.skill)}</b> <small>${esc(awakenTrigger(w))}</small></div>` +
    tt`<p>${esc(awakenPlain(w.fx))}</p><p class="uwnums">${esc(awakenNums(w.fx))} · 공격력 +${bonus}%</p></div></div>`
  );
}

export function unitCardHtml(s: SimState, u: Unit, opt: { mergeable: number; locked: boolean; lockLeft: number; mine: boolean }): string {
  if (s.ag && u.id === s.ag.unit) return augGeneralHtml(s, u);
  const d = getDef(u.def);
  const group = BALANCE.upgrades.groupOfTier[d.tier];
  const level = s.teams[u.team].upgrades[group];
  const cnt = counterLine(d.category);
  const pctOf = (i: number) => Math.round((BALANCE.counter[i] - 1) * 100);
  const info = d.skill ? GENERAL_INFO[d.name] : undefined;
  const sk = info ? splitSkill(info.skill) : null;
  const team = u.team === 0 ? t('<span class="teamA">홍군</span>') : t('<span class="teamB">청군</span>');
  const chip = (icon: string, text: string, cls = '') => `<span class="uchip ${cls}">${icon}${text}</span>`;
  const b = bonusParts(s, u);
  const atk = unitAttack(s, u, d);
  const secs = cooldownTicks(d) / TPS;
  const crit = PROC_CRIT.includes(d.skill ?? '') ? 0 : Math.min(1, critBonus(s, u));
  const dps = (atk * prod(b.atk) * prod(b.speed) * (1 + crit * (BALANCE.synergy.critMult - 1))) / secs;
  const stat = (icon: string, label: string, value: string, p: Part[] = [], cls = '') =>
    `<div class="usrow ${cls}">${icon}<i>${label}</i><b>${value}${bonus(p)}</b></div>`;
  const pc = procCritLine(s, u);
  return (
    `<div class="uhead">${nameHead(d, 'u', !!u.myth)}<span class="uteam">${u.keep ? tt`${ICON.lock}잠김 · ` : ''}${team}</span></div>` +
    typeLine(d, level > 0 ? chip(ICON.upgrade, tt`강화 Lv${level}`, 'uplv') : '') +
    `<div class="ubody"><div class="ulist">` +
    stat(ICON.attack, t('공격력'), fmtDmg(Math.round(atk)), b.atk) +
    stat(ICON.speed, t('공격 속도'), tt`${secs.toFixed(2)}초`, b.speed) +
    stat(ICON.range, t('사거리'), tt`${+(s.ag ? augRange(s) : unitRangeOf(s, u, d)).toFixed(2)}칸`, b.range) +
    (crit > 0 ? stat(ICON.crit, t('치명타'), tt`${pct(crit)} (${BALANCE.synergy.critMult}배)`, []) : '') +
    stat(ICON.dps, t('초당 피해'), fmtDmg(Math.round(dps)), [], 'dps') +
    `</div><div class="uside">` +
    tt`<div class="ucounter"><span class="cgood">강한 상대 ▲ ${catSpan(cnt.good)} <b>+${pctOf(1)}%</b></span><span class="cbad">약한 상대 ▼ ${catSpan(cnt.bad)} <b>${pctOf(4)}%</b></span>` +
    (isCenterCell(u.cell) ? tt`<span class="cat-strategist">중앙: 통로만 공격${opt.locked ? tt` · 고정 ${opt.lockLeft}초` : ''}</span>` : '') +
    `</div>` +
    (sk ? `<div class="uskill"><div class="uskhead"><b>${esc(sk.name)}</b>${sk.when ? ` <small>${esc(sk.when)}</small>` : ''}</div><p>${esc(sk.desc)}</p>${pc ? `<p class="pcrit" title="${esc(procCritLine(s, u, false))}">${pc}</p>` : ''}</div>` : '') +
    synergyRow(s, u, d) +
    eventRow(s, u, d) +
    buffRows(s, u) +
    `</div></div>` +
    mythRow(s, u) +
    weaponRow(s, u, d) +
    itemRow(u)
  );
}

/** 신화: its mythic skill and where it stands now (관우's gates, 광개토대왕's lines, 여포's stolen skill, 제갈량's draws,
 *  항우's berserk round). */
function mythRow(s: SimState, u: Unit, short = false): string {
  if (!u.myth) return '';
  const d = getDef(u.def);
  const id = d.skill ?? '';
  const sk = MYTH_SKILL[id];
  if (!sk) return '';
  const now: string[] = [];
  if (id === 'guanyu') now.push(tt`관문 ${u.mGate ?? 0}/${MYTH.guanyu.gates} · 강화 ${u.mLvl ?? 0}/${MYTH.guanyu.levels}단계`);
  if (id === 'gwanggaeto') now.push(tt`영토 앞뒤 ${Math.min(MYTH.gwanggaeto.max, MYTH.gwanggaeto.start + (u.mL ?? 0))}칸`);
  if (id === 'zhugeliang') now.push(tt`남은 천기누설 ${s.my?.charges[u.team] ?? 0}번`);
  if (u.mAwk) now.push(t('신화 각성'));
  return `<div class="${short ? 'tipskill' : 'uskill'} umyth"><div class="uskhead"><b class="tier-6">${esc(t(sk.name))}</b> <small>${t('신화 스킬')}</small></div><p>${esc(t(sk.text))}</p>${now.length ? `<p class="dim">${esc(now.join(' · '))}</p>` : ''}</div>`;
}

/** A unit's numbers now: attack per hit, seconds per attack, crit chance (2x crits), DPS (skills' own procs aside). */
export function unitNumbers(s: SimState, u: Unit) {
  const d = getDef(u.def);
  const b = bonusParts(s, u);
  const atk = unitAttack(s, u, d);
  const secs = cooldownTicks(d) / TPS;
  const crit = PROC_CRIT.includes(d.skill ?? '') ? 0 : Math.min(1, critBonus(s, u));
  const dps = (atk * prod(b.atk) * prod(b.speed) * (1 + crit * (BALANCE.synergy.critMult - 1))) / secs;
  return { d, b, atk, secs, crit, dps };
}

/** One short skill line: the text without its parenthetical notes (their numbers are in the live rows). */
export function shortSkill(desc: string): string {
  return desc.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

/** A stat row: label | value (right-aligned) | the green bonus (its own column, so the values line up). */
const tipRow = (label: string, value: string, more = '', cls = '') => `<div class="tiprow ${cls}"><i>${label}</i><b>${value}</b><span>${more}</span></div>`;

/** The header of the tooltip and the card: the name and the grade stars (nothing else on this line). */
function nameHead(d: UnitDef, cls: string, myth = false): string {
  const tier = myth ? 6 : d.tier;
  return `<b class="${cls}name tier-${tier}">${esc(td(d.name))}</b><span class="${cls}tier tier-${tier}" title="${myth ? t('신화') : TIER_KO[d.tier]}">${tierMark(tier)}</span>`;
}

/** The second line, each part its own box in a row (wraps whole parts, never overlaps): a general's kingdom flag and
 *  name, then the category icon and name, then near / far ("[촉] 촉 · 기병 · 근접"; soldiers: no kingdom). */
function typeLine(d: UnitDef, extra = ''): string {
  const melee = BALANCE.units.byCategory[d.category].melee;
  const sep = '<i class="usep">·</i>';
  const fac = d.faction ? `<span class="ufac">${flagHtml(d.faction, 'xs')}<b>${esc(t(d.faction))}</b></span>${sep}` : '';
  return `<div class="utype">${fac}<span class="cat cat-${d.category}">${CATEGORY_ICON[d.category]}${CATEGORY_KO[d.category]}</span>${sep}<span class="urange">${melee ? t('근접') : t('원거리')}</span>${extra}</div>`;
}

/** Hover tooltip of a unit (general or soldier, board or barracks): header, type, live numbers, skill, weapon. */
export function unitTipHtml(s: SimState, u: Unit): string {
  if (s.ag && u.id === s.ag.unit) return augGeneralHtml(s, u); // 증강 개인: its own numbers, none of the normal game's lines
  const { d, b, atk, secs, crit, dps } = unitNumbers(s, u);
  const info = d.skill ? GENERAL_INFO[d.name] : undefined;
  const sk = info ? splitSkill(info.skill) : null;
  const pct = (v: number) => +(v * 100).toFixed(1);
  const rows: string[] = [tipRow(t('공격력'), fmtDmg(Math.round(atk)), bonus(b.atk)), tipRow(t('공격 속도'), tt`${secs.toFixed(2)}초`, bonus(b.speed))];
  if (PROC_CRIT.includes(d.skill ?? '')) {
    const p = procCritParts(s, u);
    rows.push(tipRow(t('현재 치명타 확률'), `${+(p.base * 100).toFixed(1)}%`, p.bonus.length ? ` <em class="pbon">+${+((p.total - p.base) * 100).toFixed(1)}%</em>` : ''));
  } else if (crit > 0) rows.push(tipRow(t('치명타 확률'), `${pct(crit)}%`));
  rows.push(tipRow(t('초당 피해'), fmtDmg(Math.round(dps)), '', 'dps'));
  // the weapon once it has awakened (its awakened skill in one line)
  const w = d.tier >= FIRST_GENERAL_TIER && awakeOn(s, u, d) ? weaponOf(d.skill) : undefined;
  const ev: string[] = [];
  if (oathOn(s, u)) ev.push(tt`❀ 도원결의 공격력 +${pct(BALANCE.oath.atk)}%`);
  if (guardOn(s, u)) ev.push(tt`⚔ 악래와 호치 공격 속도 +${pct(BALANCE.guard.speed)}%`);
  if (tigerOn(s, u)) ev.push(tt`🐯 강동의 호랑이 치명타 +${pct(BALANCE.tiger.crit)}%`);
  if (fiveOn(s, u)) ev.push(tt`五 오호대장군 ${fiveBuffText(d.skill ?? '')}`);
  return (
    `<div class="tiphead">${nameHead(d, 't', !!u.myth)}</div>` +
    mythRow(s, u, true) +
    typeLine(d) +
    `<div class="tiprows">${rows.join('')}</div>` +
    (sk ? `<div class="tipskill"><b>${esc(sk.name)}</b>${sk.when ? `<small>${esc(sk.when)}</small>` : ''}<p>${esc(shortSkill(sk.desc))}</p></div>` : '') +
    (w ? `<div class="tipweapon"><img src="${weaponIconUrl(w.id)}" alt=""><b>${esc(td(w.weapon))}</b><small>${esc(td(w.skill))}</small></div>` : '') +
    itemRow(u, true) +
    (ev.length ? `<div class="tipev">${ev.map((e) => `<span>${e}</span>`).join('')}</div>` : '')
  );
}

const BOSS_PORTRAIT: Record<string, string> = { 손오공: 'boss_90', 치우천왕: 'boss_100', 염라대왕: 'boss_110' };
const ENEMY_TIER_KO: Record<string, string> = { normal: t('일반'), rare: t('희귀'), elite: t('정예'), legend: t('전설'), boss: t('보스') };

/** Hover tooltip of an enemy or a boss: name, tier, category; HP, speed, castle damage; the category that beats it. */
export function enemyTipHtml(e: { tier: string; category: Category; faction: number; hp: number; maxHp: number; leak?: number }, name: string, speed: number): string {
  const beat = CATEGORIES.find((c) => counterLine(c).good === e.category)!;
  const pct = Math.round((BALANCE.counter[1] - 1) * 100);
  const hpPct = Math.max(0, Math.min(1, e.hp / e.maxHp));
  // a boss with an info-card portrait (손오공 / 치우천왕: src/assets/portraits/boss_90.webp / boss_100.webp)
  const port = e.tier === 'boss' ? find(PORTRAITS, `${BOSS_PORTRAIT[name] ?? '-'}.webp`) : '';
  return (
    (port ? `<img class="tipport" src="${port}" alt="">` : '') +
    `<div class="tiphead"><b class="tname etier-${e.tier}">${esc(name)}</b><span class="ttier etier-${e.tier}">${ENEMY_TIER_KO[e.tier] ?? ''}</span></div>` +
    `<div class="tiptags">${catSpan(e.category)}<span>${esc(td(BALANCE.factions[e.faction % BALANCE.factions.length]))}</span></div>` +
    `<div class="tiphp"><span style="width:${(hpPct * 100).toFixed(1)}%"></span></div>` +
    `<div class="tiprows">` +
    tipRow(t('체력'), `${fmtDmg(Math.ceil(e.hp))} / ${fmtDmg(Math.ceil(e.maxHp))}`) +
    tipRow(t('이동 속도'), tt`${speed.toFixed(2)}칸/초`) +
    tipRow(t('성 피해'), `${e.leak ?? BALANCE.castle.damageByEnemyTier[e.tier as keyof typeof BALANCE.castle.damageByEnemyTier] ?? 1}`) +
    tipRow(t('강한 병종'), `${catSpan(beat)} <em class="pbon">+${pct}%</em>`) +
    `</div>`
  );
}

/** A general's portrait image (the pixel sprite when it has none; '' = neither; 신화: its mythic portrait). */
export function portraitUrl(def: UnitDef, myth = false): string {
  if (myth && def.skill && MYTH_PORTRAIT[def.skill]) return MYTH_PORTRAIT[def.skill];
  return def.skill ? find(PORTRAITS, `${def.skill}.webp`) || find(GENERALS, `${def.skill}.png`) : '';
}

// ---------------------------------------------------------------- portrait (canvas, redrawn only when the def changes)
const images = new Map<string, HTMLImageElement>();
function image(url: string, then: () => void): HTMLImageElement | null {
  let im = images.get(url);
  if (!im) {
    im = new Image();
    im.src = url;
    images.set(url, im);
  }
  if (im.complete && im.naturalWidth) return im;
  im.addEventListener('load', then, { once: true });
  return null;
}

/** Head-and-shoulders window of a pixel sprite: the top row and the center of the head's columns. */
function headOf(im: HTMLImageElement): { top: number; cx: number } {
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const g = c.getContext('2d')!;
  g.drawImage(im, 0, 0);
  const a = g.getImageData(0, 0, c.width, c.height).data;
  const opaque = (x: number, y: number) => a[(y * c.width + x) * 4 + 3] > 0;
  // the head top: the first row with a long opaque run (spear tips, plumes and bow ends are only a few pixels wide)
  const run = (y: number) => {
    let best = 0;
    let cur = 0;
    for (let x = 0; x < c.width; x++) best = Math.max(best, (cur = opaque(x, y) ? cur + 1 : 0));
    return best;
  };
  let top = 0;
  while (top < c.height - 1 && run(top) < 9) top++;
  // its center: the middle of the long runs in the next rows
  const mids: number[] = [];
  for (let y = top; y < Math.min(c.height, top + 12); y++) {
    let s = -1;
    for (let x = 0; x <= c.width; x++) {
      const on = x < c.width && opaque(x, y);
      if (on && s < 0) s = x;
      if (!on && s >= 0) {
        if (x - s >= 9) mids.push((s + x - 1) / 2);
        s = -1;
      }
    }
  }
  mids.sort((p, q) => p - q);
  return { top, cx: mids.length ? mids[mids.length >> 1] : c.width / 2 };
}

export function drawPortrait(canvas: HTMLCanvasElement, def: UnitDef, myth = false) {
  const g = canvas.getContext('2d')!;
  const W = canvas.width;
  const redraw = () => drawPortrait(canvas, def, myth);
  g.clearRect(0, 0, W, W);
  const concept = (myth && MYTH_PORTRAIT[def.skill ?? '']) || find(PORTRAITS, def.skill ? `${def.skill}.webp` : `${def.category}_${def.tier}.webp`); // generals and soldiers (신화: its own)
  if (concept) {
    const im = image(concept, redraw);
    if (!im) return;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, W, W);
    return;
  }
  const url = def.skill ? find(GENERALS, `${def.skill}.png`) : find(SOLDIERS, `${def.category}_${def.tier}.png`);
  const im = url ? image(url, redraw) : null;
  if (!im) return;
  // 3x, nearest-neighbor, the head near the top
  const k = 3 * (W / 88);
  const h = headOf(im);
  g.imageSmoothingEnabled = false;
  g.drawImage(im, Math.round(W / 2 - h.cx * k), Math.round(W * 0.08 - h.top * k), im.naturalWidth * k, im.naturalHeight * k);
}

// 증강 개인: the general's tooltip / card - its own numbers from the augment engine (never the normal game's attack / speed /
// range / skill / upgrade lines): name and portrait, its traits, one arrow's hit, volleys a second, arrows a volley, crit
// chance and damage, reach, the target mode, the cards picked, the damage dealt so far (synergies / combos: the HUD's list).
import { AUG_GENERALS } from '../../config/augment';
import { augStats } from '../sim/aug';
import { getDef, type SimState, type Unit } from '../sim';
import { lang, t, td, tt } from '../i18n';
import { arrowPhrase } from './aug-nums';
import { blockText } from './aug-text';
import { fmtDmg } from './records-ui';
import { portraitUrl } from './unitcard';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const row = (label: string, value: string, cls = '') => `<div class="tiprow ${cls}"><i>${label}</i><b>${value}</b><span></span></div>`;
const num = (v: number, d = 1) => `${+v.toFixed(d)}`;

/** The augment general's tooltip HTML (for the general `u` of an augment game). */
export function augGeneralHtml(s: SimState, u: Unit): string {
  const ag = s.ag!;
  const g = AUG_GENERALS.find((x) => x.name === ag.gen);
  const st = augStats(s);
  const url = portraitUrl(getDef(u.def));
  const tgt = [t('맨 앞'), t('체력 높은 적'), t('보스')][ag.tgt] ?? '';
  const rows = [
    row(t('화살 한 발 피해'), fmtDmg(Math.round(st.hit))),
    row(t('초당 발사 횟수'), tt`${num(st.volleys, 2)}번 / 초`),
    row(t('발사당 화살 수'), arrowPhrase(st.arrows, 'total', lang)), // (no decimal: "1발, 4번마다 1발 더")
    row(t('치명타 확률'), `${num(st.crit * 100)}%`),
    row(t('치명타 피해'), `${Math.round(st.critMult * 100)}%`), // (a multiplier of the hit, as a percent: 235%)
    row(t('사거리'), tt`${num(st.reach, 1)}칸`),
    row(t('공격 대상'), tgt),
    row(t('고른 증강'), tt`${ag.cards.length}개`),
    row(t('누적 피해'), fmtDmg(Math.round(s.dmg.total[0] ?? 0)), 'dps'),
  ];
  return (
    `<div class="tiphead"><b class="tname">${esc(td(ag.gen))}</b></div>` +
    (url ? `<div class="augtipface"><img src="${url}" alt="" draggable="false"></div>` : '') +
    (g ? `<div class="augsyntrait">${g.trait.map((b) => `<span>${esc(blockText(b))}</span>`).join('')}</div>` : '') +
    `<div class="tiprows">${rows.join('')}</div>`
  );
}

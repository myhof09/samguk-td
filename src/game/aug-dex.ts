// 증강 개인 synergy UI pieces: the HUD's tag progress rows (with the tiers' texts on tap / hover), the "조합 발견!" banner
// (an augCombo event: once, a short banner; calm with 효과 줄이기 / reduced motion) and the combo 도감 (all named combos:
// the found ones - this game's ag.combos plus the player's ever-found list from the titles system - with their two blocks'
// icons and effect; the rest ???).
import { AUG_COMBOS, AUG_SYNERGY, AUG_TAGS, type AugTag } from '../../config/augment';
import { nextNeed, tierOf } from '../sim/aug/synergy';
import { t, tt } from '../i18n';
import { comboLines, comboName, fxLine, TAG_ICON, tagName, tierBlocks } from './aug-syn';
import { cardIcon } from './augicons';
import { prefs } from './prefs';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const calm = () => prefs.reduceFx || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** The tag progress rows of the picked list: "불꽃 3/4", the tier as pips; `open`: the tag whose tier texts show. */
export function synRowsHtml(counts: Record<string, number>, syn: Record<string, number>, open: string): string {
  const tags = AUG_TAGS.filter((g) => (counts[g] ?? 0) > 0).sort((a, b) => (syn[b] ?? 0) - (syn[a] ?? 0) || counts[b] - counts[a]);
  return tags
    .map((tag) => {
      const n = counts[tag];
      const tier = syn[tag] ?? tierOf(tag, n);
      const need = nextNeed(tag, n);
      const tiers = AUG_SYNERGY[tag].tiers;
      const lines = tiers.map((x, k) => ({ need: x.need, on: k < tier, text: tierBlocks(tag, k).map(fxLine).join(', ') }));
      const pips = tiers.map((_, k) => `<i class="${k < tier ? 'on' : ''}"></i>`).join('');
      const title = lines.map((l) => `${l.need}: ${l.text}`).join('\n');
      const row = `<button class="tile augsynr tg-${tag} t${tier}${open === tag ? ' open' : ''}" data-tag="${tag}" title="${esc(title)}">${cardIcon(TAG_ICON[tag], 128)}<b>${esc(tagName(tag))}</b><span class="augpips">${pips}</span><em>${need ? `${n}/${need}` : `${n} ★`}</em></button>`;
      const detail = open === tag ? `<div class="augsynd">${lines.map((l) => `<p class="${l.on ? 'on' : ''}"><b>${esc(tt`${l.need}장`)}</b> ${esc(l.text)}</p>`).join('')}</div>` : '';
      return row + detail;
    })
    .join('');
}

/** "조합 발견!": one banner per found combo, and "시너지 발동!" for a tag's new tier (2026-12-09, the user: a tier went up
 *  with only a sound) - queued; off-screen-safe: centred, width capped to the screen. */
export class ComboBanner {
  el = document.createElement('div');
  private queue: (string | { tag: AugTag; tier: number })[] = [];
  private busy = false;
  constructor() {
    this.el.className = 'augcombo';
    this.el.style.display = 'none';
  }
  show(id: string | { tag: AugTag; tier: number }) {
    if (typeof id !== 'string') {
      // (a later tier of the same tag replaces a waiting one: two cards at once announce only the top tier)
      const i = this.queue.findIndex((q) => typeof q !== 'string' && q.tag === id.tag);
      if (i >= 0) this.queue[i] = id;
      else if (this.queue.length < 4) this.queue.push(id);
    } else if (this.queue.length < 4) this.queue.push(id);
    if (!this.busy) this.next();
  }
  private next() {
    const id = this.queue.shift();
    if (id === undefined) return void (this.busy = false);
    this.busy = true;
    const quiet = calm();
    let syn = '';
    if (typeof id !== 'string') {
      const lines = tierBlocks(id.tag, id.tier - 1).map(fxLine);
      this.el.innerHTML = `<span class="augcbi tg-${id.tag}">${cardIcon(TAG_ICON[id.tag], 128)}</span><small>${esc(t('시너지 발동!'))}</small><b>${esc(tt`${tagName(id.tag)} ${id.tier}단계`)}</b>${lines.map((l) => `<span class="augcbl">${esc(l)}</span>`).join('')}`;
      syn = ' syn';
    } else {
      const c = AUG_COMBOS.find((x) => x.id === id);
      if (!c) return void this.next();
      this.el.innerHTML = `<span class="augcbi">${cardIcon(c.needs[0], 128)}<em>+</em>${cardIcon(c.needs[1], 128)}</span><small>${esc(t('조합 발견!'))}</small><b>${esc(comboName(c))}</b><span class="augcbl">${esc(comboLines(c)[0] ?? '')}</span>`;
    }
    this.el.className = `augcombo${syn}${quiet ? ' calm' : ''}`;
    this.el.style.display = '';
    void this.el.offsetWidth; // (restart the animation)
    this.el.classList.add('show');
    setTimeout(() => {
      this.el.style.display = 'none';
      this.el.classList.remove('show');
      this.next();
    }, quiet ? 1800 : 2600);
  }
}

/** The combo 도감. */
export class ComboDex {
  el = document.createElement('div');
  private list = document.createElement('div');
  private head = document.createElement('b');
  private key = '';
  constructor() {
    this.el.className = 'augdex';
    this.el.style.display = 'none';
    const top = document.createElement('div');
    top.className = 'augdext';
    const close = document.createElement('button');
    close.className = 'wbtn sm';
    close.textContent = t('닫기');
    close.onclick = () => this.close();
    top.append(this.head, close);
    this.list.className = 'augdexl';
    this.el.append(top, this.list);
  }
  get isOpen() {
    return this.el.style.display !== 'none';
  }
  open() {
    this.el.style.display = '';
    this.key = '';
  }
  close() {
    this.el.style.display = 'none';
  }
  /** `found`: combo ids found (this game + ever). */
  update(found: Set<string>) {
    if (!this.isOpen) return;
    const key = [...found].sort().join(',');
    if (key === this.key) return;
    this.key = key;
    const n = AUG_COMBOS.filter((c) => found.has(c.id)).length;
    this.head.textContent = `${t('조합 도감')} · ${tt`찾은 조합 ${n}/${AUG_COMBOS.length}`}`;
    this.list.innerHTML = AUG_COMBOS.map((c) =>
      found.has(c.id)
        ? `<div class="augdexr found"><span class="augcbi">${cardIcon(c.needs[0], 128)}<em>+</em>${cardIcon(c.needs[1], 128)}</span><span><b>${esc(comboName(c))}</b>${comboLines(c).map((l) => `<small>${esc(l)}</small>`).join('')}</span></div>`
        : `<div class="augdexr" title="${esc(t('아직 찾지 못한 조합'))}"><span class="augcbi"><i class="augq">?</i><em>+</em><i class="augq">?</i></span><span><b>???</b></span></div>`,
    ).join('');
  }
}


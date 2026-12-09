// 증강 개인: the card panel, the mode's only popup. Opens on an offer (ag.off), waves keep running.
// Every card has ONE fixed layout, the same on silver, gold and prism: the content sits in the silver frame's safe box
// (art/ui/aug/frames.json, the largest), and inside it fixed slots - the big icon on a faint code-drawn emblem, the name
// (one line), the tag chips, the description (3 lines at most, numbers coloured), a thin quest bar (quest cards). Where
// the gold / prism corner art reaches into that box a dark veil fades it (~18 %). Only the frame and the icon colour
// differ by rarity (silver-white / gold / an animated rainbow on prism, plus a soft rainbow glow drawn in code; both off
// with 효과 줄이기 and prefers-reduced-motion). Under each card a 리롤 button: the card flips (~0.4 s, the back shows the
// rarity frame) to another card of the same rarity. PC: 3 cards side by side; phone portrait: a swipe row with the
// centred card larger. With 원하는 카드 (ag.q.wish) a searchable list of every card left.
import { AUG, type AugCard, type AugRarity, type AugTag } from '../../config/augment';
import { synApply, wouldRaise } from '../sim/aug/synergy';
import { TAG_ICON, tagName } from './aug-syn';
import { AUG_CARD, AUG_CARDS, augGrantable } from '../sim/aug';
import { step, TPS } from '../sim';
import { t, tt } from '../i18n';
import type { Client } from './client';
import { cardIcon, RARITY_CLASS } from './augicons';
import { cardText, NUM_A, NUM_B, questOf } from './aug-text';
import { prefs } from './prefs';
import FRAMES from '../../art/ui/aug/frames.json';
import frameSilver from '../../art/ui/aug/frame_silver.webp?url';
import frameGold from '../../art/ui/aug/frame_gold.webp?url';
import framePrism from '../../art/ui/aug/frame_prism.webp?url';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const FRAME_URL: Record<AugRarity, string> = { silver: frameSilver, gold: frameGold, prism: framePrism };

/** The common content box (the silver frame's safe box), in % of the card: [left, top, width, height]. */
const [FW, FH] = FRAMES.size;
const SAFE = FRAMES.frames.silver.safe;
const BOX = `--bx:${((SAFE[0] / FW) * 100).toFixed(3)}%;--by:${((SAFE[1] / FH) * 100).toFixed(3)}%;--bw:${((SAFE[2] / FW) * 100).toFixed(3)}%;--bh:${((SAFE[3] / FH) * 100).toFixed(3)}%`;

/** A quest card's progress [now, goal] (null: no bar). Shared with the HUD's picked list. */
export function questProgress(id: string, n: number | undefined, q: Record<string, number>, sn: Record<string, number>): [number, number] | null {
  switch (id) {
    case 'hundred': return [q.hits ?? 0, sn.hundred ?? n ?? 600];
    case 'seven': return [q.bossKills ?? 0, 7];
    case 'samgo': return [q.skips ?? 0, sn.samgo ?? n ?? 1];
    case 'critquest': return [q.crits ?? 0, sn.critquest ?? n ?? 300];
    case 'roundquest': return [q.cleanRounds ?? 0, sn.roundquest ?? n ?? 5];
    default: return null; // 만인적: no bar
  }
}

/** A text line with its filled numbers (cardText's marks; the sign / % / × next to them too) in a coloured span. */
const RE_NUM = new RegExp(`([+\\-−×x]?)${NUM_A}([^${NUM_B}]*)${NUM_B}(%?)`, 'g');
const numHtml = (s: string) => esc(s).replace(RE_NUM, '<span class="augn">$1$2$3</span>').replace(/[\u0001\u0002]/g, '');

/** The refresh glyph of the reroll buttons. */
const REROLL_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M13.6 1.8v3.6H10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** A tag chip: the tag's icon and short name; with a hint (the card raises the tag's tier) "불꽃 3→4", highlighted. */
export function tagChip(tag: AugTag, hint?: { from: number; to: number }): string {
  return `<span class="augchip tg tg-${tag}${hint ? ' up' : ''}">${cardIcon(TAG_ICON[tag], 128)}<span>${esc(tagName(tag))}${hint ? ` ${hint.from}→${hint.to}` : ''}</span></span>`;
}

/** One card's front face (HTML); `held`: the picked cards (the tier hints). */
export function cardHtml(c: AugCard, q?: Record<string, number>, sn?: Record<string, number>, held?: string[]): string {
  const tx = cardText(c, true);
  const qb = questOf(c);
  const main = (qb ?? c.b[0]).id;
  const up = new Map((held ? wouldRaise(c, held) : []).filter((r) => r.up).map((r) => [r.tag, r]));
  const chips = [...(qb ? [`<span class="augchip q">${esc(t('퀘스트'))}</span>`] : []), ...(c.tags ?? []).map((tag) => tagChip(tag, up.get(tag)))].join('');
  const lines = [...(tx.quest ? [`<em>${esc(t('퀘스트'))}</em> ${numHtml(tx.quest)}`] : []), ...tx.reward.split('\n').map((l, i) => (tx.quest && i === 0 ? `<em>${esc(t('보상'))}</em> ` : '') + numHtml(l))];
  const pg = qb && q && sn ? questProgress(qb.id, qb.n, q, sn) : null;
  const name = tx.name.replace(/[\u0001\u0002]/g, '');
  return (
    `<span class="augfr"></span><span class="augveil"></span>` +
    `<span class="augbody"><span class="augemb">${cardIcon(main)}</span>` +
    `<b class="augname"><span>${esc(name)}</span></b>` +
    `<span class="augchips">${chips}</span>` +
    `<span class="augdesc">${lines.map((l) => `<span>${l}</span>`).join('')}</span>` +
    `<span class="augqbar">${pg ? `<i style="width:${Math.min(100, (pg[0] / pg[1]) * 100).toFixed(0)}%"></i>` : ''}</span></span>`
  );
}

/** The icon gradients (SVG icons stroke with them: url(#augGold) / url(#augPrism)). Once per page. */
const DEFS =
  '<svg class="augdefs" width="0" height="0" aria-hidden="true"><defs>' +
  '<linearGradient id="augSilver" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="16"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#aeb9c6"/></linearGradient>' +
  '<linearGradient id="augGold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="16"><stop offset="0" stop-color="#fff2b8"/><stop offset=".5" stop-color="#f2c444"/><stop offset="1" stop-color="#b07812"/></linearGradient>' +
  '<linearGradient id="augPrism" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="16" y2="16"><stop offset="0" stop-color="#ff6b8a"/><stop offset=".25" stop-color="#ffd86b"/><stop offset=".5" stop-color="#6bffb0"/><stop offset=".75" stop-color="#6bb8ff"/><stop offset="1" stop-color="#c77bff"/></linearGradient>' +
  '</defs></svg>';

function kitBtn(): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'wbtn sm';
  return b;
}

const reducedMotion = () => prefs.reduceFx || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

interface Slot {
  wrap: HTMLDivElement;
  card: HTMLButtonElement;
  flip: HTMLSpanElement;
  front: HTMLSpanElement;
  back: HTMLSpanElement;
  rr: HTMLButtonElement;
  id: string;
}

/** A card as the pick panel shows it (the same design, the card's current numbers and quest progress), as a free-standing element:
 *  the tooltip of a picked augment. `cw` is its width in css px. */
export function cardFaceEl(c: AugCard, q: Record<string, number>, sn: Record<string, number>, held: string[], cw: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'augslot mid';
  const card = document.createElement('div');
  card.className = `augcard tile ${RARITY_CLASS[c.r]}${questOf(c) ? ' quest' : ''}`;
  card.setAttribute('style', `${BOX};--cw:${cw}px;--fr:url("${FRAME_URL[c.r]}")`);
  const flip = document.createElement('span');
  flip.className = 'augflip';
  const front = document.createElement('span');
  front.className = 'augfront';
  front.innerHTML = cardHtml(c, q, sn, held);
  flip.append(front);
  card.append(flip);
  wrap.append(card);
  return wrap;
}

export class AugCards {
  el = document.createElement('div');
  private row = document.createElement('div');
  private bar = document.createElement('i');
  private rrInfo = document.createElement('span');
  private skip = kitBtn();
  private slots: Slot[] = [];
  private offN = -1;
  // 원하는 카드 (wish): a searchable list of every card not picked yet
  private wish = document.createElement('div');
  private wishQ = document.createElement('input');
  private wishL = document.createElement('div');
  private wishKey = '';

  constructor(private client: Client) {
    this.el.className = 'augcards';
    this.el.style.display = 'none';
    this.row.className = 'augrow';
    // phone: the row snaps so the card swiped to ends centred (CSS scroll-snap, and this for a browser whose momentum scroll
    // stops between two cards: once it rests, ease to the nearest card)
    let rest = 0;
    this.row.addEventListener(
      'scroll',
      () => {
        this.markMid();
        clearTimeout(rest);
        rest = window.setTimeout(() => this.snapMid(), 140);
      },
      { passive: true },
    );
    const timer = document.createElement('div');
    timer.className = 'augtimer';
    timer.append(this.bar);
    const tools = document.createElement('div');
    tools.className = 'augtools';
    this.rrInfo.className = 'augrrinfo';
    this.skip.textContent = t('건너뛰기');
    this.skip.title = t('삼고초려: 이번 선택을 건너뜁니다');
    this.skip.onclick = () => this.pick(-1);
    tools.append(this.rrInfo, this.skip);
    this.wish.className = 'augwish';
    const wt = document.createElement('b');
    wt.textContent = t('원하는 카드: 가질 카드를 하나 고르세요');
    this.wishQ.className = 'augwishq';
    this.wishQ.maxLength = 20;
    this.wishQ.placeholder = t('카드 이름으로 찾기');
    this.wishQ.oninput = () => (this.wishKey = '');
    this.wishL.className = 'augwishl';
    this.wish.append(wt, this.wishQ, this.wishL);
    const defs = document.createElement('div');
    defs.innerHTML = DEFS;
    this.el.append(defs.firstChild!, this.wish, this.row, timer, tools);
    document.addEventListener('keydown', (e) => {
      if (this.el.style.display === 'none' || e.ctrlKey || e.metaKey || e.altKey || e.target === this.wishQ) return;
      if (e.key >= '1' && e.key <= '9') this.pick(Number(e.key) - 1);
    });
    if (import.meta.env.DEV) this.devHooks();
  }

  private pick(i: number) {
    const off = this.client.sim.ag?.off;
    if (!off || (i >= 0 && i >= off.c.length)) return;
    this.client.send({ t: 'augPick', seat: this.client.seat, i });
  }

  private slot(i: number): Slot {
    return (this.slots[i] ??= this.makeSlot(i));
  }

  private makeSlot(i: number): Slot {
    const wrap = document.createElement('div');
    wrap.className = 'augslot';
    const card = document.createElement('button');
    card.className = 'augcard tile';
    card.setAttribute('style', BOX);
    card.onclick = () => {
      // phone: a tap on a side card brings it to the centre first; the centred (big) one is picked by the next tap
      if (document.documentElement.classList.contains('phonecam') && !wrap.classList.contains('mid')) return void wrap.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      this.pick(i);
    };
    const flip = document.createElement('span');
    flip.className = 'augflip';
    const front = document.createElement('span');
    front.className = 'augfront';
    const back = document.createElement('span');
    back.className = 'augback';
    flip.append(front, back);
    const kbd = document.createElement('kbd');
    kbd.textContent = String(i + 1);
    card.append(flip, kbd);
    const rr = document.createElement('button');
    rr.className = 'wbtn sm augrrbtn';
    rr.innerHTML = `${REROLL_SVG}<span>${esc(t('리롤'))}</span>`;
    rr.title = t('이 카드 다시 뽑기');
    rr.onclick = (e) => {
      e.stopPropagation();
      this.client.send({ t: 'augReroll', seat: this.client.seat, i });
    };
    wrap.append(card, rr);
    return { wrap, card, flip, front, back, rr, id: '' };
  }

  /** Fill a slot with a card (no animation). */
  private fill(s: Slot, c: AugCard) {
    const ag = this.client.sim.ag!;
    s.id = c.id;
    s.card.className = `augcard tile ${RARITY_CLASS[c.r]}${questOf(c) ? ' quest' : ''}`;
    s.card.style.setProperty('--fr', `url("${FRAME_URL[c.r]}")`);
    s.front.innerHTML = cardHtml(c, ag.q, ag.sn, ag.cards);
    s.card.classList.toggle('raise', s.front.querySelector('.augchip.up') !== null);
    s.back.innerHTML = '<span class="augfr"></span><span class="augbackemb"></span>';
    const fit = () => (fitName(s.front), fitDesc(s.front));
    fit();
    // (again once laid out and once the card font is in: measured before, a long name / text kept its full size)
    requestAnimationFrame(fit);
    void document.fonts?.ready.then(fit);
  }

  /** A rerolled card: flip to the back (the rarity frame), swap, flip to the new front; instant with 효과 줄이기. */
  private flipTo(s: Slot, c: AugCard) {
    if (reducedMotion() || typeof s.flip.animate !== 'function') return this.fill(s, c);
    s.id = c.id;
    const ease = { duration: 200, easing: 'ease-in' };
    // (3D only while it turns: .flipping; at rest no transform is left on the card - its text stays crisp)
    const flat = () => s.flip.classList.remove('flipping');
    s.flip.classList.add('flipping');
    s.flip.animate([{ transform: 'perspective(900px) rotateY(0deg)' }, { transform: 'perspective(900px) rotateY(180deg)' }], ease).finished.then(
      () => {
        if (s.id !== c.id) return flat();
        this.fill(s, c);
        s.flip.animate([{ transform: 'perspective(900px) rotateY(180deg)' }, { transform: 'perspective(900px) rotateY(360deg)' }], { duration: 200, easing: 'ease-out' }).finished.then(flat, flat);
      },
      () => (flat(), this.fill(s, c)),
    );
  }

  /** Phone: ease the card nearest the row's centre to the exact centre (a scroll that came to rest between cards). */
  private snapMid() {
    const mid = this.slots.find((s) => s.wrap.classList.contains('mid'));
    if (!mid || !mid.wrap.isConnected) return;
    const r = this.row.getBoundingClientRect();
    const b = mid.wrap.getBoundingClientRect();
    const off = b.left + b.width / 2 - (r.left + r.width / 2);
    if (Math.abs(off) > 2) this.row.scrollBy({ left: off, behavior: 'smooth' });
  }

  /** Phone: the card nearest the row's centre is the large one. */
  private markMid() {
    const r = this.row.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    let best: Slot | undefined;
    let bd = Infinity;
    for (const s of this.slots) {
      if (!s.wrap.isConnected) continue;
      const b = s.wrap.getBoundingClientRect();
      const d = Math.abs(b.left + b.width / 2 - cx);
      if (d < bd) ((bd = d), (best = s));
    }
    for (const s of this.slots) s.wrap.classList.toggle('mid', s === best);
  }

  /** 원하는 카드: the cards still to be had, filtered by the search box (name or effect text), strongest rarity first. */
  private wishList() {
    const ag = this.client.sim.ag!;
    const q = this.wishQ.value.trim().toLowerCase();
    const key = `${ag.q.wish}:${ag.cards.length}:${q}`;
    if (key === this.wishKey) return;
    this.wishKey = key;
    const order = { prism: 0, gold: 1, silver: 2 } as const;
    const list = AUG_CARDS.filter((c) => augGrantable(ag, c))
      .map((c) => ({ c, tx: cardText(c) }))
      .filter(({ tx }) => !q || tx.name.toLowerCase().includes(q) || tx.reward.toLowerCase().includes(q))
      .sort((a, b) => order[a.c.r] - order[b.c.r] || (a.tx.name < b.tx.name ? -1 : a.tx.name > b.tx.name ? 1 : 0))
      .slice(0, 40);
    this.wishL.replaceChildren(
      ...list.map(({ c, tx }) => {
        const b = document.createElement('button');
        b.className = `wbtn sm augwishc ${RARITY_CLASS[c.r]}`;
        b.textContent = tx.name;
        b.title = tx.reward;
        b.onclick = () => this.client.send({ t: 'augWish', seat: this.client.seat, card: c.id });
        return b;
      }),
    );
  }

  /** Every refresh. */
  update(on: boolean) {
    const ag = this.client.sim.ag;
    const off = on ? ag?.off : undefined;
    const wish = on && !!ag && (ag.q.wish ?? 0) > 0;
    this.wish.style.display = wish ? '' : 'none';
    if (wish) this.wishList();
    else if (this.wishQ.value) ((this.wishQ.value = ''), (this.wishKey = ''));
    for (const x of [this.row, this.bar.parentElement!, this.skip.parentElement!]) x.style.display = off ? '' : 'none';
    if (!ag || (!off && !wish)) {
      this.el.style.display = 'none';
      this.offN = -1;
      return;
    }
    this.el.style.display = '';
    this.el.classList.toggle('calm', prefs.reduceFx);
    if (!off) return;
    const fresh = off.n !== this.offN || this.row.children.length !== off.c.length;
    if (fresh) {
      this.offN = off.n;
      this.row.replaceChildren(...off.c.map((_, i) => this.slot(i).wrap));
      off.c.forEach((id, i) => this.fill(this.slots[i], AUG_CARD[id]));
      // phone: the middle card in view
      requestAnimationFrame(() => {
        this.slots[1]?.wrap.scrollIntoView({ inline: 'center', block: 'nearest' });
        this.markMid();
      });
    } else off.c.forEach((id, i) => this.slots[i].id !== id && this.flipTo(this.slots[i], AUG_CARD[id]));
    // the clock follows off.at (a flip pushes it on: the sim stops the pick clock for AUG.flipTicks)
    const left = off.b ? 1 : Math.min(1, Math.max(0, 1 - (this.client.sim.tick - off.at) / (AUG.pickSeconds * TPS))); // (a bought offer has no clock)
    this.bar.style.width = `${(left * 100).toFixed(1)}%`;
    this.el.classList.toggle('low', left < 0.25);
    const noRr = ag.rr <= 0 || !!off.three;
    for (const s of this.slots) s.rr.disabled = noRr;
    this.rrInfo.textContent = tt`남은 리롤 ${ag.rr}/${AUG.rerolls}`;
    this.skip.style.display = (ag.st.samgo ?? 0) > 0 ? '' : 'none';
  }

  /** DEV only: window.__augOffer('gold' | 'mix') opens an offer of one rarity (screenshots); window.__augFit() lists the cards
   * whose text does not fit (name needs shrinking below 85 %, description over 3 lines). */
  private devHooks() {
    const w = window as unknown as Record<string, unknown>;
    w.__augOffer = (r: AugRarity | 'mix' | 'hint', ids?: string[]) => {
      const s = this.client.sim;
      if (!s.ag) return 'no aug game';
      const of = (x: AugRarity) => AUG_CARDS.filter((c) => c.r === x && !s.ag!.cards.includes(c.id));
      // 'hint': one card of each rarity that raises a tag's tier (the "불꽃 3→4" hint)
      const raise = (x: AugRarity) => of(x).find((c) => wouldRaise(c, s.ag!.cards).some((u) => u.up)) ?? of(x)[7];
      const pickIds = ids ?? (r === 'mix' || r === 'hint' ? (['silver', 'gold', 'prism'] as const).map((x) => (r === 'hint' ? raise(x) : of(x)[7]).id) : [0, 1, 2].map((k) => of(r as AugRarity)[Math.floor(((k + 1) * of(r as AugRarity).length) / 4)].id));
      if (r === 'mix' || r === 'hint') r = 'silver';
      s.ag.off = { c: pickIds, at: s.tick + 60 * TPS, n: (s.ag.off?.n ?? 900) + 1, r, seen: [...pickIds] };
      return pickIds;
    };
    // window.__augZones(): the live zones (kind, place) - checking the drawn allies / traps / planted arrows
    w.__augZones = () => this.client.sim.ag?.zn.map((z) => `${z.k}@${z.x.toFixed(1)},${z.y.toFixed(1)}`);
    // window.__augHold({ fire: 3, frost: 2 }) or (['s001', ...]): picked cards for a screenshot (the synergy engine runs)
    w.__augHold = (spec: string[] | Record<string, number>) => {
      const s = this.client.sim;
      if (!s.ag) return 'no aug game';
      const ids = Array.isArray(spec) ? spec : Object.entries(spec).flatMap(([tag, n]) => AUG_CARDS.filter((c) => c.tags?.[0] === tag && !questOf(c) && !s.ag!.cards.includes(c.id)).slice(0, n).map((c) => c.id));
      s.ag.cards.push(...ids);
      synApply(s, []);
      return { ids, syn: s.ag.syn, combos: s.ag.combos };
    };
    // window.__augLoad(json): this game becomes a saved sim state (scripts/aug-perf.ts --save: a late heavy round) and
    // the castle never falls (FPS tests on a phone viewport; a test, never recorded)
    w.__augLoad = (json: string) => {
      const c = this.client;
      const st = JSON.parse(json) as Record<string, unknown>;
      const s = c.sim as unknown as Record<string, unknown>;
      for (const k of Object.keys(s)) delete s[k];
      Object.assign(s, st);
      c.inLog = null;
      c.stats.resync(c.sim);
      c.onEvents(() => {
        if (c.sim.phase === 'lost') c.sim.phase = 'running';
        c.sim.castleHp = Math.max(c.sim.castleHp, 1);
      });
      return { round: c.sim.round, enemies: c.sim.enemies.length, cards: c.sim.ag?.cards.length };
    };
    // window.__augPause(on): the sim stands still, the screen keeps drawing (the drawing's own cost)
    w.__augPause = (on: boolean) => void (this.client.paused = on);
    // window.__augBench(n, show): n sim steps of this game right here - the sim's own cost on this device, and with show
    // the events handed to the screen too (their cost apart: drawMs)
    w.__augBench = (n = 20, show = false) => {
      const c = this.client as unknown as { sim: Client['sim']; emit(ev: unknown[]): void; stats: { step(s: unknown, ev: unknown[]): void } };
      let sim = 0;
      let draw = 0;
      let ev = 0;
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        const e = step(c.sim, []);
        const t1 = performance.now();
        if (show) (c.stats.step(c.sim, e), c.emit(e));
        draw += performance.now() - t1;
        sim += t1 - t0;
        ev += e.length;
      }
      return { msPerTick: +(sim / n).toFixed(1), drawMsPerTick: +(draw / n).toFixed(1), eventsPerTick: Math.round(ev / n) };
    };
    w.__augFit = () => {
      const probe = this.makeSlot(9);
      probe.wrap.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden';
      this.el.append(probe.wrap);
      const name: string[] = [];
      const desc: string[] = [];
      for (const c of AUG_CARDS) {
        probe.card.className = `augcard tile ${RARITY_CLASS[c.r]}`;
        probe.front.innerHTML = cardHtml(c);
        const scale = fitName(probe.front);
        if (scale < 0.85) name.push(`${c.id}(${Math.round(scale * 100)}%) ${cardText(c).name}`);
        const d = probe.front.querySelector('.augdesc') as HTMLElement;
        if (!fitDesc(probe.front)) desc.push(`${c.id} ${Math.ceil(d.scrollHeight / parseFloat(getComputedStyle(d).lineHeight) - 0.1)}줄: ${[...d.children].map((x) => x.textContent).join(' / ')}`);
      }
      const cardWidth = probe.card.getBoundingClientRect().width;
      probe.wrap.remove();
      return { cardWidth, name, desc };
    };
  }
}

/** The effect text stays in its 3-line box: a longer one gets a little smaller and tighter (the box keeps its height; at
 *  least 78 %) - returns the scale used, 0 when it still does not fit. */
function fitDesc(face: HTMLElement): number {
  const d = face.querySelector('.augdesc') as HTMLElement | null;
  if (!d) return 1;
  d.style.fontSize = '';
  d.style.lineHeight = '';
  d.style.height = '';
  if (!d.clientHeight || d.scrollHeight <= d.clientHeight + 1) return 1;
  d.style.height = `${d.clientHeight}px`;
  const base = parseFloat(getComputedStyle(d).fontSize);
  for (const k of [0.92, 0.85, 0.78]) {
    d.style.fontSize = `${(base * k).toFixed(2)}px`;
    d.style.lineHeight = '1.36';
    if (d.scrollHeight <= d.clientHeight + 1) return k;
  }
  return 0;
}

/** The name stays one line: a long one shrinks to fit (returns the scale used). */
function fitName(face: HTMLElement): number {
  const b = face.querySelector('.augname') as HTMLElement | null;
  const sp = b?.firstElementChild as HTMLElement | null;
  if (!b || !sp) return 1;
  sp.style.fontSize = '';
  const w = sp.scrollWidth;
  const room = b.clientWidth;
  if (!room || w <= room) return 1;
  const k = Math.max(0.72, room / w); // (below that: the ellipsis, .augname > span)
  sp.style.fontSize = `${(k * 100).toFixed(1)}%`;
  return k;
}

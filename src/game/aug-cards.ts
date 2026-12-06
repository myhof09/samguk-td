// 증강 개인: the card panel, the mode's only popup. Opens on an offer (ag.off), waves keep running. Our own style from the
// ui-kit components (no outside art): general portrait top left, quest badge top right (quest cards), the main block's
// icon with its label, name, element chips, quest / reward text, a rarity frame (silver / gold / animated prism), a
// countdown bar, 리롤, and 건너뛰기 only with 삼고초려; with 원하는 카드 (ag.q.wish) a searchable list of every card left.
import { AUG, AUG_BLOCK, type AugCard } from '../../config/augment';
import { AUG_CARD, AUG_CARDS, augGrantable } from '../sim/aug';
import { getDef, TPS } from '../sim';
import { t } from '../i18n';
import type { Client } from './client';
import { augIcon, RARITY_CLASS } from './augicons';
import { cardText, labelOf, questOf } from './aug-text';
import { portraitUrl } from './unitcard';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
export const ELEM_NAME: Record<string, string> = { fire: '불꽃', frost: '서리', poison: '독', bolt: '번개' };

/** One card's inner HTML (also used by the picked list's tooltip). */
export function cardHtml(c: AugCard, gen: string): string {
  const tx = cardText(c);
  const q = questOf(c);
  const main = AUG_BLOCK[(q ?? c.b[0]).id];
  const url = gen ? portraitUrl(getDef(`g:${gen}`)) : '';
  const tags = (c.tags ?? []).map((e) => `<span class="augchip el-${e}">${esc(t(ELEM_NAME[e]))}</span>`).join('');
  const lines = tx.reward.split('\n').map((l) => `<div>${esc(l)}</div>`).join('');
  return (
    `<div class="augtop">${url ? `<img class="augpor" src="${url}" alt="" draggable="false">` : '<i></i>'}${q ? `<span class="augq">${esc(t('퀘스트'))}</span>` : ''}</div>` +
    `<div class="augmid">${augIcon(main.icon)}<small>[${esc(labelOf(c))}]</small></div>` +
    `<b class="augname">${esc(tx.name)}</b>${tags ? `<div class="augchips">${tags}</div>` : ''}` +
    `<div class="augtext">${tx.quest ? `<div class="augqt"><em>${esc(t('퀘스트'))}</em> ${esc(tx.quest)}</div>` : ''}${tx.quest ? `<em>${esc(t('보상'))}</em>` : ''}${lines}</div>`
  );
}

function smallBtn(): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'wbtn sm';
  return b;
}

export class AugCards {
  el = document.createElement('div');
  private row = document.createElement('div');
  private bar = document.createElement('i');
  private reroll = smallBtn();
  private skip = smallBtn();
  private key = '';
  // 원하는 카드 (wish): a searchable list of every card not picked yet
  private wish = document.createElement('div');
  private wishQ = document.createElement('input');
  private wishL = document.createElement('div');
  private wishKey = '';

  constructor(private client: Client) {
    this.el.className = 'augcards';
    this.el.style.display = 'none';
    this.row.className = 'augrow';
    const timer = document.createElement('div');
    timer.className = 'augtimer';
    timer.append(this.bar);
    const tools = document.createElement('div');
    tools.className = 'augtools';
    this.reroll.onclick = () => this.client.send({ t: 'augReroll', seat: this.client.seat, i: 1 }); // (one button for now: the middle card; per-card buttons come with the panel redesign)
    this.skip.textContent = t('건너뛰기');
    this.skip.title = t('삼고초려: 이번 선택을 건너뜁니다');
    this.skip.onclick = () => this.pick(-1);
    tools.append(this.reroll, this.skip);
    this.wish.className = 'augwish';
    const wt = document.createElement('b');
    wt.textContent = t('원하는 카드: 가질 카드를 하나 고르세요');
    this.wishQ.className = 'augwishq';
    this.wishQ.maxLength = 20;
    this.wishQ.placeholder = t('카드 이름으로 찾기');
    this.wishQ.oninput = () => (this.wishKey = '');
    this.wishL.className = 'augwishl';
    this.wish.append(wt, this.wishQ, this.wishL);
    this.el.append(this.wish, this.row, timer, tools);
    document.addEventListener('keydown', (e) => {
      if (this.el.style.display === 'none' || e.ctrlKey || e.metaKey || e.altKey || e.target === this.wishQ) return;
      if (e.key >= '1' && e.key <= '9') this.pick(Number(e.key) - 1);
    });
  }

  private pick(i: number) {
    const off = this.client.sim.ag?.off;
    if (!off || (i >= 0 && i >= off.c.length)) return;
    this.client.send({ t: 'augPick', seat: this.client.seat, i });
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
    for (const x of [this.row, this.bar.parentElement!, this.reroll.parentElement!]) x.style.display = off ? '' : 'none';
    if (!ag || (!off && !wish)) {
      this.el.style.display = 'none';
      this.key = '';
      return;
    }
    this.el.style.display = '';
    if (!off) return;
    const key = `${off.n}:${off.c.join(',')}`;
    if (key !== this.key) {
      this.key = key;
      this.row.replaceChildren(
        ...off.c.map((id, i) => {
          const c = AUG_CARD[id];
          const b = document.createElement('button');
          b.className = `augcard tile ${RARITY_CLASS[c.r]}${questOf(c) ? ' quest' : ''}`;
          b.innerHTML = cardHtml(c, ag.gen) + `<kbd>${i + 1}</kbd>`;
          b.onclick = () => this.pick(i);
          return b;
        }),
      );
      // phone: the middle card in view
      requestAnimationFrame(() => (this.row.children[1] as HTMLElement | undefined)?.scrollIntoView({ inline: 'center', block: 'nearest' }));
    }
    const left = Math.max(0, 1 - (this.client.sim.tick - off.at) / (AUG.pickSeconds * TPS));
    this.bar.style.width = `${(left * 100).toFixed(1)}%`;
    this.el.classList.toggle('low', left < 0.25);
    this.reroll.textContent = `${t('리롤')} ${ag.rr}`;
    this.reroll.disabled = ag.rr <= 0 || !!off.three;
    this.skip.style.display = (ag.st.samgo ?? 0) > 0 ? '' : 'none';
  }
}

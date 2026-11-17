// 일기토 (1인): the panel over the map while a duel is on (what comes, the picks, 시작 / 거절, the time) and the view's
// helpers for it. Stage 1: placeholder looks (the map shows the generals walking and the enemies through the scene's
// own drawing; src/game/scene.ts asks here where a duel general stands).
import type { Client } from './client';
import { championById, DUEL } from '../../config/duel';
import { ITEM_BY_ID } from '../../config/items';
import { itemEffect, itemIcon, itemName, itemRule } from './items-ui';
import { DUEL_CELLS, getDef, itemOf, type Duel, type DuelFighter, type SimState } from '../sim';
import { t, td, tt } from '../i18n';

const TPS = 20;
const KIND: Record<string, string> = { swarm: '군졸 무리', champ: '단일 장수', mix: '호위병 + 장수' };
const CAT: Record<string, string> = { sword: '검', spear: '창', cavalry: '기병', bow: '궁', strategist: '책략' };

/** The duel general drawn for a field unit (enter / fight / exit), or undefined (on its own cell). */
export function duelFighter(s: SimState, unit: number): DuelFighter | undefined {
  const d = s.duel;
  if (!d || d.phase === 'place') return undefined;
  return d.side.find((f) => f.u === unit);
}

/** While placing: the duel cell (tiles) a field unit was dragged to, or undefined. */
export function placedAt(s: SimState, unit: number): { x: number; y: number } | undefined {
  const d = s.duel;
  if (!d || d.phase !== 'place') return undefined;
  const i = d.place.indexOf(unit);
  return i >= 0 ? DUEL_CELLS[i] : undefined;
}

/** The duel cell under a map point (tiles), or -1. */
export function duelCellAt(x: number, y: number): number {
  return DUEL_CELLS.findIndex((p) => Math.abs(p.x - x) <= 0.5 && Math.abs(p.y - y) <= 0.5);
}

export function champName(d: Duel): string {
  return (d.champs ?? (d.champ ? [d.champ] : []))
    .map((id) => championById(id))
    .filter((c) => !!c)
    .map((c) => td(c!.name))
    .join(' · ');
}

/** The panel: one DOM box at the top of the map (the shared button styles). */
export class DuelPanel {
  private box: HTMLDivElement;
  private info: HTMLDivElement;
  private go: HTMLButtonElement;
  private no: HTMLButtonElement;
  private shown = '';

  constructor(private client: Client) {
    this.box = document.createElement('div');
    this.box.className = 'duel-panel';
    this.box.hidden = true;
    this.info = document.createElement('div');
    this.go = document.createElement('button');
    this.go.className = 'wbtn primary sm';
    this.go.textContent = t('시작');
    this.no = document.createElement('button');
    this.no.className = 'wbtn sm';
    this.no.textContent = t('거절');
    const row = document.createElement('div');
    row.className = 'duel-btns';
    row.append(this.go, this.no);
    this.box.append(this.info, row);
    document.body.append(this.box);
    this.go.onclick = () => this.client.send({ t: 'duelStart', seat: this.client.seat });
    this.no.onclick = () => this.client.send({ t: 'duelDecline', seat: this.client.seat });
  }

  /** 일기토 opens: the ink banner (一騎討, the matchup) for a moment over the map. */
  banner() {
    const d = this.client.sim.duel;
    if (!d) return;
    document.querySelector('.duel-band')?.remove();
    const b = document.createElement('div');
    b.className = 'duel-band';
    const it = ITEM_BY_ID[d.item];
    b.innerHTML = `<div class="dh">一騎討</div><div class="dk">${tt`일기토! ${d.n} 대 ${d.n}`}</div><div class="dm">${t(KIND[d.kind])}${d.champ ? ` · ${champName(d)}` : ''} · ${t(CAT[d.cat])}</div>${it ? `<div class="dm">${tt`보상: ${itemName(it)}`}</div>` : ''}`;
    document.body.append(b);
    setTimeout(() => b.remove(), 2700);
  }

  /** The outcome as a card in the middle for a few seconds: the prize, who got it and what it does (or why nobody
   *  did); a loss: the generals are stunned for a while. */
  result(o: { won: boolean; item?: string; unit?: number; replaced?: string }) {
    document.querySelector('.duel-result')?.remove();
    const s = this.client.sim;
    const it = o.item ? ITEM_BY_ID[o.item] : undefined;
    const u = o.unit !== undefined ? s.units.find((x) => x.id === o.unit) : undefined;
    const box = document.createElement('div');
    box.className = `duel-result ${o.won ? 'won' : 'lost'}`;
    if (!o.won) box.innerHTML = `<b>${t('패배…')}</b><p>${tt`장수들이 ${DUEL.stunSeconds}초 동안 공격하지 못해요`}</p>`;
    else if (it && u) {
      const k = itemOf({ ...u, item: it.id })?.k ?? 1;
      const owner = it.owners?.includes(getDef(u.def).name);
      const old = o.replaced ? ITEM_BY_ID[o.replaced] : undefined;
      box.innerHTML = `<b>${t('승리!')}</b><div class="drow">${itemIcon(it, 56)}<div><span class="dlabel">${t('장비 획득')}</span><strong>${itemName(it)}</strong><span class="dwho">${tt`${td(getDef(u.def).name)}에게`}</span></div></div><p>${itemEffect(it, k)}</p><small>${itemRule(it)}</small>${owner ? `<p class="downer">${tt`${td(it.name)}${t('이(가) 주인을 알아봅니다!')}`}</p>` : ''}${old ? `<small>${tt`원래 장비 ${td(old.name)}와 바꿨어요`}</small>` : ''}`;
    } else if (it) box.innerHTML = `<b>${t('승리!')}</b><div class="drow">${itemIcon(it, 56)}<div><span class="dlabel">${t('장비 획득')}</span><strong>${itemName(it)}</strong></div></div><p>${t('모든 장수가 더 좋은 장비를 갖고 있어 도감에만 기록돼요')}</p>`;
    else box.innerHTML = `<b>${t('승리!')}</b>`;
    document.body.append(box);
    setTimeout(() => box.remove(), o.won ? 4500 : 3000);
  }

  /** Every frame: the text only when it changed. */
  update() {
    const d = this.client.sim.duel;
    if (!d) {
      if (!this.box.hidden) ((this.box.hidden = true), (this.shown = ''));
      return;
    }
    const placed = d.place.filter((u) => u >= 0).length;
    const head = tt`일기토! ${d.n} 대 ${d.n}`;
    const it = ITEM_BY_ID[d.item];
    const foe = `${t(KIND[d.kind])}${d.champ ? ` · ${champName(d)}` : ''} · ${t(CAT[d.cat])}${it ? ` · ${tt`보상: ${itemName(it)}`}` : ''}`;
    let line = '';
    if (d.phase === 'place') line = tt`장수를 오른쪽 칸으로 끌어다 놓으세요 ${placed}/${d.n} · ${Math.max(0, Math.ceil(DUEL.placeSeconds - d.t / TPS))}초`;
    else if (d.phase === 'fight') line = tt`남은 시간 ${Math.max(0, Math.ceil(DUEL.fightSeconds - d.t / TPS))}초`;
    else if (d.phase === 'exit') line = d.won ? t('승리!') : t('패배…');
    const key = `${head}|${foe}|${line}|${d.phase}|${placed}`;
    if (key === this.shown) return;
    this.shown = key;
    this.box.hidden = false;
    this.info.innerHTML = `<b>${head}</b><span>${foe}</span><i>${line}</i>`;
    const placing = d.phase === 'place';
    this.go.hidden = !placing;
    this.no.hidden = !placing;
    this.go.disabled = placed !== d.n;
  }
}

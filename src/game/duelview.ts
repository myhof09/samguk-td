// 일기토 (1인): the panel over the map while a duel is on (what comes, the picks, 시작 / 거절, the time) and the view's
// helpers for it. Stage 1: placeholder looks (the map shows the generals walking and the enemies through the scene's
// own drawing; src/game/scene.ts asks here where a duel general stands).
import type { Client } from './client';
import { championById, DUEL } from '../../config/duel';
import { ITEM_BY_ID } from '../../config/items';
import { itemEffect, itemIcon, itemName, itemRule } from './items-ui';
import { arenaFor, fieldGenerals, getDef, itemOf, type Duel, type DuelFighter, type SimState } from '../sim';
import { portraitUrl } from './unitcard';
import { PHONE_CAM } from './res';
import { shortName } from './names';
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
  return i >= 0 ? arenaFor(d.a).cells[i] : undefined;
}

/** The duel cell under a map point (tiles), or -1. */
export function duelCellAt(s: SimState, x: number, y: number): number {
  return arenaFor(s.duel?.a).cells.findIndex((p) => Math.abs(p.x - x) <= 0.5 && Math.abs(p.y - y) <= 0.5);
}

/** The prize this player plays for (2인 / 4인: each their own). */
export const prizeOf = (d: Duel, team: number) => d.items?.[team] ?? d.item;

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
    // portrait phones: the placing tray - my field's generals (portrait, grade, name) over the bottom bar; a tap puts one
    // on the next free arena cell (again: takes it back), a drag drops it on the arena cell under the finger
    this.tray = document.createElement('div');
    this.tray.className = 'duel-tray';
    this.tray.hidden = true;
    document.getElementById('hud')?.append(this.tray);
    this.tray.addEventListener('pointerdown', (e) => this.trayDown(e));
    this.go.onclick = () => this.client.send({ t: 'duelStart', seat: this.client.seat });
    this.no.onclick = () => this.client.send({ t: 'duelDecline', seat: this.client.seat });
  }

  private tray: HTMLDivElement;
  private trayKey = '';
  private drag: { id: number; x: number; y: number; ghost?: HTMLImageElement; moved: boolean } | null = null;

  /** The tray's generals and their places (portrait phones, while placing). */
  private trayUpdate(d: Duel) {
    const s = this.client.sim;
    const team = this.client.team;
    const on = PHONE_CAM && d.phase === 'place' && !this.client.spectating && (!d.q || (d.q[team] ?? 0) > 0);
    this.tray.hidden = !on;
    if (!on) return void (this.trayKey = '');
    const gens = fieldGenerals(s, team);
    const key = gens.map((u) => `${u.id}:${u.def}:${d.place.indexOf(u.id)}`).join(',');
    if (key === this.trayKey) return;
    this.trayKey = key;
    this.tray.innerHTML = gens
      .map((u) => {
        const def = getDef(u.def);
        const placed = d.place.includes(u.id);
        return `<div class="dtile ptier-${u.myth ? 6 : def.tier}${placed ? ' placed' : ''}" data-u="${u.id}" role="button"><img src="${portraitUrl(def, !!u.myth)}" alt="" draggable="false"><b>${shortName(def.name)}</b>${placed ? '<i>✓</i>' : ''}</div>`;
      })
      .join('');
  }

  private trayDown(e: PointerEvent) {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('.dtile');
    if (!tile) return;
    e.preventDefault();
    this.drag = { id: Number(tile.dataset.u), x: e.clientX, y: e.clientY, moved: false };
    const move = (ev: PointerEvent) => {
      const g = this.drag;
      if (!g) return;
      if (!g.moved && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) > 8) {
        g.moved = true;
        g.ghost = document.createElement('img');
        g.ghost.className = 'duel-ghost';
        g.ghost.src = tile.querySelector('img')!.src;
        document.body.append(g.ghost);
      }
      if (g.ghost) g.ghost.style.transform = `translate(${ev.clientX - 28}px, ${ev.clientY - 56}px)`;
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const g = this.drag;
      this.drag = null;
      g?.ghost?.remove();
      if (!g) return;
      const d = this.client.sim.duel;
      if (!d || d.phase !== 'place') return;
      if (g.moved) {
        // dropped on the arena: that cell (the general is drawn above the finger: the cell under the ghost's feet)
        const cell = this.client.duelCellAtScreen?.(ev.clientX, ev.clientY - 20) ?? -1;
        if (cell >= 0) this.client.send({ t: 'duelPlace', seat: this.client.seat, unit: g.id, cell });
        return;
      }
      // a tap: placed - back off the arena; else the next free cell
      if (d.place.includes(g.id)) return void this.client.send({ t: 'duelPlace', seat: this.client.seat, unit: g.id, cell: -1 });
      const free = d.place.findIndex((v) => v < 0);
      if (free >= 0) this.client.send({ t: 'duelPlace', seat: this.client.seat, unit: g.id, cell: free });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /** 일기토 opens: the ink banner (一騎討, the matchup) for a moment over the map. */
  /** The scene draws another game now (개인 모드 넘겨 보기): this panel's DOM goes. */
  destroy() {
    this.box.remove();
    this.tray.remove();
  }

  banner() {
    const d = this.client.sim.duel;
    if (!d) return;
    document.querySelector('.duel-band')?.remove();
    const b = document.createElement('div');
    b.className = 'duel-band';
    const it = ITEM_BY_ID[prizeOf(d, this.client.team)];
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
      if (!this.tray.hidden) this.tray.hidden = true;
      return;
    }
    this.trayUpdate(d);
    const team = this.client.team;
    const s = this.client.sim;
    // 2인 / 4인: my own generals and quota; who is ready / said no
    const placed = d.place.filter((u) => u >= 0 && (!d.q || s.units.find((o) => o.id === u)?.team === team)).length;
    const need = d.q ? (d.q[team] ?? 0) : d.n;
    const players = d.q ? d.q.filter((n) => n > 0).length : 1;
    const ready = d.ready ? d.ready.filter((r, t) => r && d.q![t]).length : 0;
    const nos = d.no ? d.no.filter((r, t) => r && d.q![t]).length : 0;
    const head = tt`일기토! ${d.n} 대 ${d.n}`;
    const it = ITEM_BY_ID[prizeOf(d, team)];
    // (the prize in its own tag: phones show only it, style.css)
    const foe = `${t(KIND[d.kind])}${d.champ ? ` · ${champName(d)}` : ''} · ${t(CAT[d.cat])}${it ? ` · <em class="dprize">${tt`보상: ${itemName(it)}`}</em>` : ''}`;
    let line = '';
    const left = Math.max(0, Math.ceil(DUEL.placeSeconds - d.t / TPS));
    if (d.phase === 'place' && !d.q) line = tt`장수를 오른쪽 칸으로 끌어다 놓으세요 ${placed}/${d.n} · ${left}초`;
    else if (d.phase === 'place') line = need ? tt`내 장수를 가운데 전장의 칸으로 끌어다 놓으세요 ${placed}/${need} · 준비 ${ready}/${players}${nos ? tt` · 거절 ${nos}` : ''} · ${left}초` : tt`이번 일기토는 다른 사람들이 싸워요 · ${left}초`;
    else if (d.phase === 'fight') line = tt`남은 시간 ${Math.max(0, Math.ceil(DUEL.fightSeconds - d.t / TPS))}초`;
    else if (d.phase === 'exit') line = d.won ? t('승리!') : t('패배…');
    // phones: the same in a few characters (one slim line over the top bar)
    const short =
      d.phase === 'place'
        ? `${need ? `${placed}/${need} · ` : ''}${d.q && need ? `✓${ready}/${players} · ` : ''}${tt`${left}초`}`
        : d.phase === 'fight'
          ? tt`${Math.max(0, Math.ceil(DUEL.fightSeconds - d.t / TPS))}초`
          : line;
    const mine = d.q && need > 0 && d.phase === 'place';
    const key = `${head}|${foe}|${line}|${short}|${d.phase}|${placed}|${mine ? `${d.ready![team]}${d.no![team]}` : ''}`;
    if (key === this.shown) return;
    this.shown = key;
    this.box.hidden = false;
    this.info.innerHTML = `<b>${head}</b><span>${foe}</span><i class="dlong">${line}</i><i class="dshort">${short}</i>`;
    const placing = d.phase === 'place' && (!d.q || need > 0);
    this.go.hidden = !placing;
    this.no.hidden = !placing;
    this.go.disabled = placed !== need || !!(d.q && d.ready![team]);
    this.no.disabled = !!(d.q && d.no![team]);
    this.go.textContent = d.q ? (d.ready![team] ? t('준비 완료') : t('준비')) : t('시작');
  }
}

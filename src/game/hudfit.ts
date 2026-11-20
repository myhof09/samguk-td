// HUD layout guard: no HUD panel covers a board cell, barracks slot, shared cell or road (the scene's playRects), on
// any map, team side, camera (4-player zoom and pan) or screen size. All in stage px (the 1200x720 box that is scaled
// as a whole, src/game/stage.ts), so one layout fits every window.
//  - The info card (wave lines / the selected unit) keeps its place above my bar and takes the height and width that
//    are free there; what does not fit scrolls (the unit) or is cut from the bottom (the newest event lines). Too
//    little room: it folds to its tab.
//  - The side panels (damage meter, 공동 창고, the other teams, chat) go to the first free spot of a few stacks (top
//    and bottom of the far side, top of the near side); with no free spot a panel folds to a tab in the top strip,
//    and the tab shows it on top until clicked again.

import { PHONE_CAM, STAGE_WIDTH } from './res';

export interface PlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const STAGE_W = 1200; // (phones in the onestore edition: wider, STAGE_WIDTH)
export const STAGE_H = 720;
const GAP = 4;

/** The scene's input areas in stage px (set by the game scene, src/game/scene.ts playRects). */
let playRects: () => PlayRect[] = () => [];
export const setPlayRects = (f: () => PlayRect[]) => (playRects = f);
/** The scene's input areas now (src/game/stage.ts: how far the phone side columns may reach over the map). */
export const currentPlayRects = () => playRects();


const overlaps = (a: PlayRect, b: PlayRect, pad = 1) => a.x + pad < b.x + b.w && a.x + a.w - pad > b.x && a.y + pad < b.y + b.h && a.y + a.h - pad > b.y;
const rectOf = (el: HTMLElement): PlayRect => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const shown = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.style.display !== 'none' && getComputedStyle(el).display !== 'none';

/** Free height above `bottom` for a column [x, x + w): up to the lowest play rect above it. */
export function freeHeight(rects: PlayRect[], x: number, w: number, bottom: number, top = 0): number {
  let limit = top;
  for (const r of rects) if (r.x < x + w - 1 && r.x + r.w > x + 1 && r.y < bottom - 1) limit = Math.max(limit, r.y + r.h);
  return bottom - limit - GAP;
}

export interface SidePanel {
  el: () => HTMLElement | null; // looked up each time (some are mounted later or only on the 4-player map)
  tab: string; // the fold tab's label
}

export interface HudFit {
  run(): void;
  tabs: HTMLElement; // the top strip (fold tabs); the caller may add its own buttons (2배속)
  closePeek(): void; // the panel opened from its tab closes (phones: one panel / card / pop-up at a time)
}

export function mountHudFit(
  hud: HTMLElement,
  opt: {
    card: HTMLElement;
    far: () => 'left' | 'right'; // the side away from my bar (2-player team B: left)
    fixed: () => (HTMLElement | null)[]; // panels that stay where they are (top bar, my bar, dev strip)
    panels: SidePanel[];
    foldAll?: () => boolean; // every panel folds to its tab (phones: the tabs sit in the top bar, src/game/ui.ts)
    cardPeek?: () => boolean; // the folded card's 정보 tab was clicked: it opens over the map up to the top bar
    onPeek?: () => void; // a panel was opened from its tab (phones: the other pop-ups close)
  },
): HudFit {
  const tabs = document.createElement('div');
  tabs.className = 'hudtabs';
  hud.append(tabs);
  const tabBtn = new Map<SidePanel, HTMLButtonElement>();
  let peek: SidePanel | null = null;
  for (const p of opt.panels) {
    const b = document.createElement('button');
    b.className = 'wbtn hudtab';
    b.textContent = `${p.tab} ▾`;
    b.style.display = 'none';
    b.onclick = () => {
      peek = peek === p ? null : p;
      if (peek) opt.onPeek?.();
      run();
    };
    tabs.append(b);
    tabBtn.set(p, b);
  }

  /** The info card: as tall and wide as the free room above my bar allows (cardFit). */
  function fitCard(rects: PlayRect[]) {
    const card = opt.card;
    card.style.maxHeight = card.style.height = '';
    card.style.width = '';
    card.classList.remove('nofit', 'short', 'peek');
    if (!shown(card)) return;
    if (PHONE_CAM) return; // (phones: the card lies over the board at the top, its CSS size; src/style.css html.phonecam)
    const unit = card.classList.contains('unitmode');
    const bottom = card.offsetTop + card.offsetHeight;
    const right = opt.far() === 'left'; // anchored at the right edge (2-player team B)
    const want = card.offsetWidth; // the CSS width of this mode
    const edge = right ? STAGE_WIDTH - (card.offsetLeft + card.offsetWidth) : card.offsetLeft;
    // widest first; the width that leaves the most height wins when none fits the whole card
    let best = { w: want, h: -1 };
    for (const w of [want, 560, 512, 456, 400].filter((w) => w <= want)) {
      const h = freeHeight(rects, right ? STAGE_WIDTH - edge - w : edge, w, bottom);
      if (h > best.h + 8) best = { w, h };
      if (h >= card.scrollHeight) break;
    }
    if (best.w !== want) card.style.width = `${best.w}px`;
    const fit = cardFit(unit, best.h, card.scrollHeight);
    if (fit.fold && opt.cardPeek?.()) {
      // opened by hand over the map (same place, up to the top bar) until its tab is clicked again
      const top = Math.max(42, ...opt.fixed().filter(shown).filter((e) => e.offsetTop < 60).map((e) => e.offsetTop + e.offsetHeight + GAP));
      card.style.width = '';
      card.style.maxHeight = `${bottom - top}px`;
      card.classList.add('peek');
      return;
    }
    card.style.maxHeight = `${fit.maxHeight}px`;
    if (fit.height !== null) card.style.height = `${fit.height}px`;
    card.classList.toggle('short', fit.short);
    if (fit.fold) card.classList.add('nofit'); // folds to its tab (style.css)
  }

  function run() {
    const rects = playRects();
    fitCard(rects);
    const placed: PlayRect[] = opt.fixed().filter(shown).map(rectOf);
    if (shown(opt.card)) placed.push(rectOf(opt.card));
    // the tab strip: top of the far side, under the top bar
    const far = opt.far();
    const foldAll = opt.foldAll?.() ?? false;
    tabs.style.left = foldAll ? '' : far === 'left' ? '8px' : '';
    tabs.style.right = foldAll ? '' : far === 'left' ? '' : '8px';
    const top0 = Math.max(42, ...opt.fixed().filter(shown).filter((e) => e.offsetTop < 60).map((e) => e.offsetTop + e.offsetHeight + GAP));
    tabs.style.top = foldAll ? '' : `${top0}px`;
    const tabsRect = () => rectOf(tabs);
    // stacks: [side, from the top (cursor y) or from the bottom (cursor = distance from the bottom)]
    const near = far === 'left' ? 'right' : 'left';
    const stacks = [
      { side: far, top: true, at: 0 },
      { side: far, top: false, at: 8 },
      { side: near, top: true, at: top0 },
    ];
    let folded = 0;
    for (const p of opt.panels) {
      const el = p.el();
      const btn = tabBtn.get(p)!;
      if (!el || !el.isConnected || el.style.display === 'none') {
        btn.style.display = 'none';
        if (peek === p) peek = null;
        continue;
      }
      el.classList.remove('hudfold', 'hudpeek');
      for (const k of ['left', 'right', 'top', 'bottom'] as const) el.style[k] = '';
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      let spot: PlayRect | null = null;
      for (const st of foldAll ? [] : stacks) {
        const x = st.side === 'left' ? 8 : STAGE_WIDTH - 8 - w;
        const y = st.top ? (st.at || tabsRect().y + tabsRect().h + GAP) : STAGE_H - st.at - h;
        const r = { x, y, w, h };
        if (y < 0 || y + h > STAGE_H) continue;
        if (rects.some((q) => overlaps(q, r)) || placed.some((q) => overlaps(q, r, 0))) continue;
        spot = r;
        if (st.top) st.at = y + h + GAP;
        else st.at += h + GAP;
        break;
      }
      if (spot) {
        el.style.left = `${spot.x}px`;
        el.style.top = `${spot.y}px`;
        el.style.right = el.style.bottom = 'auto';
        placed.push(spot);
        btn.style.display = 'none';
        if (peek === p) peek = null;
      } else {
        folded++;
        btn.style.display = '';
        btn.classList.toggle('on', peek === p);
        btn.textContent = `${p.tab} ${peek === p ? '▴' : '▾'}`;
        el.classList.add(peek === p ? 'hudpeek' : 'hudfold');
        if (peek === p && !foldAll) {
          // on top, under the tab strip (opened by hand: it may cover the map until closed)
          el.style.top = `${tabsRect().y + tabsRect().h + GAP}px`;
          el.style.left = far === 'left' ? '8px' : 'auto';
          el.style.right = far === 'left' ? 'auto' : '8px';
          el.style.bottom = 'auto';
        }
      }
    }
    tabs.classList.toggle('hastabs', folded > 0);
  }

  const closePeek = () => {
    if (!peek) return;
    peek = null;
    run();
  };
  return { run, tabs, closePeek };
}

/** A unit card opened on purpose is never folded or squeezed below this (its text scrolls; it may then overlap a
 *  side panel rather than show an empty strip). */
export const UNIT_CARD_MIN = 156;

/**
 * The info card's size for `free` px of room above my bar: the wave card folds to its tab when there is under 40 px;
 * a unit card keeps at least UNIT_CARD_MIN (a fixed height, its text scrolling, when its content is taller).
 */
export function cardFit(unit: boolean, free: number, content: number): { maxHeight: number; height: number | null; short: boolean; fold: boolean } {
  if (!unit) return { maxHeight: Math.max(0, free), height: null, short: false, fold: free < 40 };
  const h = Math.max(UNIT_CARD_MIN, free);
  return { maxHeight: h, height: content > h ? h : null, short: h < 200, fold: false };
}

// 무기 각성: the big moment (client only, the sim already decided). The weapon's full art appears LARGE over the
// player's board (about 40% of the stage height for the owner, half that for teammates / spectators), with golden rays
// and a burst behind it, a quick zoom-in and a shine sweep, and a banner "<장수> 무기 각성 — <무기>!" under it; after
// ~2 s it shrinks and flies onto the general's tile, where the badge then appears with a gold flash. A re-awakening by
// name after a merge plays a short pop over the tile instead. A DOM layer in #stage above the board and below the
// menus, pointer-events none: it never blocks clicks or pauses the game. "효과 줄이기" drops the rays and the shake.

import { prefs } from './prefs';
import { td, tt } from '../i18n';

const LARGE = import.meta.glob('../assets/weapons/large/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SMALL = import.meta.glob('../assets/weapons/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const find = (urls: Record<string, string>, file: string) => Object.entries(urls).find(([p]) => p.endsWith(`/${file}`))?.[1] ?? '';

/** The weapon's big art (the 512 px copy; the 128 px icon when there is none). */
export const weaponLargeUrl = (id: string) => find(LARGE, `${id}.webp`) || find(SMALL, `${id}.png`);

const STAGE_H = 720;
const HOLD_MS = 2000; // the weapon stays in the center this long
const FLY_MS = 550; // then flies onto the tile
const POP_MS = 800; // the short version (a re-awakening after a merge)

type P = { x: number; y: number };
export type Moment = {
  id: string; // weapon id
  name: string; // 장수
  weapon: string; // 무기명
  center: P; // the player's board center (stage px)
  target: () => P | null; // the general's tile now (stage px), null when gone
  badge: number; // the badge size on screen (stage px): where the flight ends
  full: boolean; // the owner: full size; teammates / spectators: half
  onLand: () => void; // the weapon reached the tile (the badge, the flash)
};

const primed = new Set<string>();
/** Fetch a weapon's big art ahead (once): the moment never shows a blank frame. */
export function primeWeapon(id: string) {
  if (primed.has(id)) return;
  primed.add(id);
  const url = weaponLargeUrl(id);
  if (url) new Image().src = url;
}

let api: ReturnType<typeof mountAwakenMoment> | undefined;
/** The one layer in #stage (made on first use). */
export const awakenLayer = () => (api ??= mountAwakenMoment(document.getElementById('stage')!));

function mountAwakenMoment(stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'awkfx';
  stage.append(layer);
  let busyUntil = 0; // the next big moment waits for the one in the center to start flying

  function play(m: Moment) {
    const now = performance.now();
    const wait = Math.max(0, busyUntil - now);
    busyUntil = now + wait + HOLD_MS;
    setTimeout(() => big(m), wait);
  }

  function big(m: Moment) {
    const size = Math.round(STAGE_H * (m.full ? 0.4 : 0.2));
    const reduce = prefs.reduceFx;
    const box = document.createElement('div');
    box.className = `awk-box ${m.full ? 'awk-full' : 'awk-half'}`;
    // (the center, kept on the stage)
    const cx = Math.min(1200 - size / 2 - 8, Math.max(size / 2 + 8, m.center.x));
    const cy = Math.min(STAGE_H - size / 2 - 60, Math.max(size / 2 + 8, m.center.y - size * 0.1));
    box.style.left = `${cx}px`;
    box.style.top = `${cy}px`;
    box.style.setProperty('--sz', `${size}px`);
    const url = weaponLargeUrl(m.id);
    box.innerHTML = tt`${reduce ? '' : '<div class="awk-rays"></div>'}<div class="awk-burst"></div>
      <div class="awk-wpn"><img src="${url}" alt=""><div class="awk-shine" style="--mask:url('${url}')"></div></div>
      <div class="awk-banner"><b>${td(m.name)}</b> 무기 각성 — <span>${td(m.weapon)}</span>!</div>`;
    layer.append(box);
    const wpn = box.querySelector<HTMLDivElement>('.awk-wpn')!;
    const banner = box.querySelector<HTMLDivElement>('.awk-banner')!;
    wpn.animate(
      [
        { transform: 'scale(0.25) rotate(-18deg)', opacity: 0 },
        { transform: 'scale(1.12) rotate(3deg)', opacity: 1, offset: 0.65 },
        { transform: 'scale(1) rotate(0deg)', opacity: 1 },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' },
    );
    banner.animate([{ opacity: 0, transform: 'translate(-50%, 12px) scale(0.9)' }, { opacity: 1, transform: 'translate(-50%, 0) scale(1)' }], { duration: 300, delay: 180, easing: 'ease-out', fill: 'both' });
    if (!reduce && m.full) shake(box);
    setTimeout(() => fly(m, box, wpn, banner, size, cx, cy), HOLD_MS);
  }

  function shake(box: HTMLElement) {
    box.animate(
      [{ translate: '0 0' }, { translate: '-5px 3px' }, { translate: '4px -3px' }, { translate: '-3px -2px' }, { translate: '2px 2px' }, { translate: '0 0' }],
      { duration: 260, delay: 240, easing: 'linear' },
    );
  }

  function fly(m: Moment, box: HTMLElement, wpn: HTMLElement, banner: HTMLElement, size: number, cx: number, cy: number) {
    const to = m.target();
    box.classList.add('awk-out'); // (rays, burst fade)
    banner.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    if (!to) {
      wpn.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.6)' }], { duration: 300, fill: 'forwards' }).onfinish = () => box.remove();
      return;
    }
    const k = Math.max(0.05, m.badge / size);
    wpn.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        { transform: `translate(${(to.x - cx) * 0.35}px, ${(to.y - cy) * 0.35 - 30}px) scale(${0.55})`, opacity: 1, offset: 0.4 },
        { transform: `translate(${to.x - cx}px, ${to.y - cy}px) scale(${k})`, opacity: 1 },
      ],
      { duration: FLY_MS, easing: 'cubic-bezier(.5,0,.75,.4)', fill: 'forwards' },
    ).onfinish = () => {
      m.onLand();
      flash(to, m.full ? 56 : 40);
      box.remove();
    };
  }

  function flash(at: P, r: number) {
    const f = document.createElement('div');
    f.className = 'awk-flash';
    f.style.left = `${at.x}px`;
    f.style.top = `${at.y}px`;
    f.style.setProperty('--r', `${r}px`);
    layer.append(f);
    f.animate([{ transform: 'translate(-50%,-50%) scale(0.3)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 520, easing: 'ease-out' }).onfinish = () => f.remove();
  }

  /** The short version: a small weapon pop over the tile and a flash (a re-awakening by name after a merge). */
  function pop(id: string, at: P, badge: number) {
    const s = Math.max(40, badge * 3);
    const im = document.createElement('img');
    im.className = 'awk-pop';
    im.src = weaponLargeUrl(id);
    im.style.left = `${at.x}px`;
    im.style.top = `${at.y}px`;
    im.style.width = im.style.height = `${s}px`;
    layer.append(im);
    flash(at, 34);
    im.animate(
      [
        { transform: 'translate(-50%,-50%) translateY(-24px) scale(0.3)', opacity: 0 },
        { transform: 'translate(-50%,-50%) translateY(-30px) scale(1.1)', opacity: 1, offset: 0.3 },
        { transform: 'translate(-50%,-50%) translateY(-26px) scale(1)', opacity: 1, offset: 0.6 },
        { transform: `translate(-50%,-50%) scale(${badge / s})`, opacity: 0.2 },
      ],
      { duration: POP_MS, easing: 'ease-in-out' },
    ).onfinish = () => im.remove();
  }

  return { play, pop };
}

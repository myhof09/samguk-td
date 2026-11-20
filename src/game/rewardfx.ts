// Boss reward roll on screen (client only: the sim already decided the unit): a slot-machine strip of portraits from
// the round's reward table scrolls fast over the team's board, slows down and stops dead on the reward (~3 s), then
// a tier-color flash and a sound; a general also gets the reveal announcement (src/game/announce.ts). A player sees
// their own team's roll, spectators (and solo practice) both. The game keeps running; a catch-up replay emits no
// events, so nothing plays then.

import { TEAM_NAME } from './teams';
import { BALANCE, CATEGORIES } from '../../config/balance';
import { getDef, GENERALS_BY_TIER, soldierKey, type SimEvent } from '../sim';
import { audio } from './audio';
import { revealGeneral } from './announce';
import type { Client } from './client';
import { t, td, tt } from '../i18n';

const PORTRAITS = import.meta.glob('../assets/portraits/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const GENERAL_SPRITES = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SOLDIERS = import.meta.glob('../../art/sprites/soldiers/*_[0-9].png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const find = (urls: Record<string, string>, file: string) => Object.entries(urls).find(([p]) => p.endsWith(`/${file}`))?.[1] ?? '';
const TIER_COLOR = [0, 1, 2, 3, 4, 5].map((i) => `var(--tier-${i})`); // the shared grade colours (src/style.css GRADE COLOURS)
const TIER_KO = [t('일반'), t('숙련'), t('정예'), t('희귀'), t('전설'), t('고대')];
const ITEM = 64; // px per portrait (stage pixels)
const STOP_AT = 24; // the reward's index in the strip
const SPIN_MS = 2900;

function portraitOf(def: string): { url: string; pixel: boolean } {
  const d = getDef(def);
  const concept = d.skill ? find(PORTRAITS, `${d.skill}.webp`) : '';
  if (concept) return { url: concept, pixel: false };
  const own = d.skill ? find(GENERAL_SPRITES, `${d.skill}.png`) : '';
  if (own) return { url: own, pixel: true };
  // no art yet (new general): the soldier of his category
  return { url: find(SOLDIERS, `${d.category}_${Math.min(d.tier, 2)}.png`), pixel: true };
}

/** A random unit of the round's table (cosmetic filler for the strip: Math.random, not the sim). */
function filler(round: number): string {
  const w = BALANCE.bossReward[round] ?? [0, 0, 60, 30, 10, 0];
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  let tier = 0;
  for (; tier < w.length; tier++) if ((r -= w[tier]) < 0) break;
  if (tier < 3) return soldierKey(CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)], Math.min(tier, 2));
  const pool = GENERALS_BY_TIER[tier];
  return pool[Math.floor(Math.random() * pool.length)].key;
}

export function mountRewardFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'rewardfx';
  stage.append(layer);
  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'reward') continue;
      // a player sees their own team's roll (the 4-player practice too: three bots); spectators / 2P solo every team
      const mineOnly = (!!client.net && !client.spectating) || client.mode === 4 || client.mode === 'vs'; // 2인 경쟁: never the opponent's
      if (mineOnly && e.team !== client.team) continue;
      spin(e.team, e.def, e.round, e.waiting);
    }
  });

  function spin(team: number, def: string, round: number, waiting: boolean) {
    const d = getDef(def);
    const box = document.createElement('div');
    box.className = `rf-box ${team ? 'rf-b' : 'rf-a'}`;
    const items: string[] = [];
    for (let i = 0; i < STOP_AT + 4; i++) items.push(i === STOP_AT ? def : filler(round));
    box.innerHTML = tt`<div class="rf-title">${TEAM_NAME[team]} 보스 처치 보상</div>
      <div class="rf-window"><div class="rf-strip">${items
        .map((k) => {
          const p = portraitOf(k);
          const t = getDef(k).tier;
          return `<div class="rf-item" style="border-color:${TIER_COLOR[t]}"><img src="${p.url}" class="${p.pixel ? 'px' : ''}" alt=""></div>`;
        })
        .join('')}</div><div class="rf-mark"></div></div>
      <div class="rf-name"></div>`;
    layer.append(box);
    const strip = box.querySelector<HTMLDivElement>('.rf-strip')!;
    const window_ = box.querySelector<HTMLDivElement>('.rf-window')!;
    // the reward's center under the marker (window center); a small random offset inside the item feels less robotic
    const end = -(STOP_AT * ITEM + ITEM / 2 - window_.clientWidth / 2);
    strip.style.transform = 'translateX(0)';
    void strip.offsetWidth;
    strip.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.72, 0.08, 1)`;
    strip.classList.add('spinning'); // motion blur while it is fast (CSS takes it off)
    strip.style.transform = `translateX(${end}px)`;
    const stopped = () => {
      strip.classList.remove('spinning');
      box.querySelector<HTMLDivElement>('.rf-name')!.innerHTML = `<b style="color:${TIER_COLOR[d.tier]}">${TIER_KO[d.tier]} ${td(d.name)}</b>${waiting ? t(' <small>보상 보관함 (병영이 비면 들어옵니다)</small>') : ''}`;
      box.style.setProperty('--flash', TIER_COLOR[d.tier]);
      box.classList.add('rf-done');
      if (d.skill) revealGeneral(team, def); // the reveal announcement (and its sound)
      else audio.play('tierup');
      setTimeout(() => box.remove(), 1600);
    };
    setTimeout(stopped, SPIN_MS + 30);
  }
}

// The ink-wash event cards on screen (client only: the sim decided them): 악래와 호치 (art/events/악래호치.webp),
// 강동의 호랑이 (art/events/강동의호랑이.webp) and 오호대장군 (art/events/오호대장군.webp, ~4 s, the five buffs listed),
// shown the way 도원결의 is (src/game/oathfx.ts). The first time one happens to my team in a game: the art for ~3 s,
// revealed by an ink splash, with the title, the effect and a sound. Later in
// the game: a small toast. Other players' (and everything a spectator sees): a toast "{name} {title}!". The game keeps
// running; a catch-up replay emits no events, so nothing plays then.

import GUARD_ART from '../../art/events/악래호치.webp?url'; // the user's _v2 paintings at 1152x768
import TIGER_ART from '../../art/events/강동의호랑이.webp?url';
import FIVE_ART from '../../art/events/오호대장군.webp?url';
import { BALANCE, GENERALS } from '../../config/balance';
import type { SimEvent } from '../sim';
import { audio, type SfxName } from './audio';
import { fiveBuffText } from './unitcard';
import { queueCard } from './cardqueue';
import type { Client } from './client';
import { TEAM_NAME } from './teams';
import { screenPulse } from './screenfx';
import { t, td, tt } from '../i18n';

const SHOW_MS = 3000;
const LONG_MS = 4000; // 오호대장군
const NAME: Record<string, string> = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));
const BLOTS = 9;

interface InkCard {
  art: string;
  title: string; // on the card (brush font; may hold a smaller <span>)
  name: string; // in toasts
  effect: string;
  icon: string;
  sound: SfxName;
  list?: string[]; // 오호대장군: the generals (skill ids), each with his own buff, under the art
}

const CARDS: Record<'guard' | 'tiger' | 'five', InkCard> = {
  guard: { art: GUARD_ART, title: t('악래와 호치!'), name: t('악래와 호치'), effect: tt`조조·전위·허저 공격 속도 +${+(BALANCE.guard.speed * 100).toFixed(1)}%`, icon: '⚔', sound: 'rev_ancient' },
  tiger: { art: TIGER_ART, title: t('강동의 호랑이'), name: t('강동의 호랑이'), effect: tt`손견·손책·손권 치명타 확률 +${+(BALANCE.tiger.crit * 100).toFixed(1)}%`, icon: '🐯', sound: 'tiger_roar' },
  five: { art: FIVE_ART, title: t('오호대장군<span>(五虎大將軍)</span>'), name: t('오호대장군'), effect: t('관우·장비·조운·마초·황충 각자 강화'), icon: '五', sound: 'five_charge', list: ['machao', 'zhangfei', 'guanyu', 'zhaoyun', 'huangzhong'] }, // (the art's order, left to right)
};

export function mountInkFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'oathfx guardfx';
  stage.append(layer);
  const nameOf = (team: number) => client.net?.players.find((p) => p.seat === team + 1)?.nick ?? TEAM_NAME[team];

  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'guard' && e.e !== 'tiger' && e.e !== 'five') continue;
      const c = CARDS[e.e];
      const mine = !client.spectating && e.team === client.team;
      if (!mine && client.mode === 'vs' && !client.spectating) continue; // 2인 경쟁: nothing about the opponent's field
      if (mine && e.first) queueCard(c.list ? LONG_MS : SHOW_MS, () => big(c));
      else toast(c, mine ? `${td(c.name)}! ${c.effect}` : `${nameOf(e.team)} ${td(c.name)}!`);
    }
  });

  function big(c: InkCard) {
    const box = document.createElement('div');
    box.className = `guard-big ${c.list ? 'long' : ''}`;
    // ink blots burst from the middle, then the card opens out of them like ink spreading on paper
    for (let i = 0; i < BLOTS; i++) {
      const b = document.createElement('i');
      b.className = 'guard-blot';
      const a = (i / BLOTS) * Math.PI * 2 + Math.random() * 0.6;
      const r = 40 + Math.random() * 120;
      b.style.left = `calc(50% + ${Math.round(Math.cos(a) * r)}px)`;
      b.style.top = `calc(50% + ${Math.round(Math.sin(a) * r * 0.7)}px)`;
      b.style.setProperty('--s', String(0.6 + Math.random() * 1.1));
      b.style.animationDelay = `${Math.round(Math.random() * 160)}ms`;
      box.append(b);
    }
    const card = document.createElement('div');
    card.className = `guard-card ${c.list ? 'five' : 'v2'}`; // v2: the user's 3:2 paintings, the text on the lower part
    card.innerHTML = c.list
      ? `<div class="guard-title">${c.title}</div><img src="${c.art}" alt=""><div class="guard-list">${c.list
          .map((g, i) => `<div style="animation-delay:${700 + i * 160}ms"><b>${NAME[g]}</b>${fiveBuffText(g)}</div>`)
          .join('')}</div>`
      : `<img src="${c.art}" alt=""><div class="guard-title">${c.title}</div><div class="guard-sub">${c.effect}</div>`;
    box.append(card);
    layer.append(box);
    screenPulse();
    audio.play(c.sound);
    setTimeout(() => box.remove(), (c.list ? LONG_MS : SHOW_MS) + 100);
  }

  function toast(c: InkCard, text: string) {
    const t = document.createElement('div');
    t.className = 'oath-toast guard-toast';
    t.textContent = `${c.icon} ${text}`;
    layer.append(t);
    setTimeout(() => t.remove(), 2600);
  }
}

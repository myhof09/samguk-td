// 도원결의 on screen (client only: the sim decided it). The first time it happens to my team in a game: the art
// (art/events/도원결의.webp, the user's 도원결의_v2.png at 1152x768) centered for ~3 s with a fade in / out, falling peach petals, the title and the effect,
// a short sound. Later in the game: a small toast only. Other players' oaths (and everything a spectator sees): a
// small toast "{name} 도원결의!". The game keeps running; a catch-up replay emits no events, so nothing plays then.

import ART from '../../art/events/도원결의.webp?url';
import { BALANCE } from '../../config/balance';
import type { SimEvent } from '../sim';
import { audio } from './audio';
import { queueCard } from './cardqueue';
import type { Client } from './client';
import { TEAM_NAME } from './teams';
import { screenPulse } from './screenfx';
import { tt } from '../i18n';

const SHOW_MS = 3000;
const PETALS = 28;

export function mountOathFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'oathfx';
  stage.append(layer);
  const pct = +(BALANCE.oath.atk * 100).toFixed(1);
  const nameOf = (team: number) => client.net?.players.find((p) => p.seat === team + 1)?.nick ?? TEAM_NAME[team];

  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'oath') continue;
      const mine = !client.spectating && e.team === client.team;
      if (!mine && client.mode === 'vs' && !client.spectating) continue; // 2인 경쟁: nothing about the opponent's field
      if (mine && e.first) queueCard(SHOW_MS, big);
      else toast(mine ? tt`도원결의! 유비·관우·장비 공격력 +${pct}%` : tt`${nameOf(e.team)} 도원결의!`);
    }
  });

  function big() {
    const box = document.createElement('div');
    box.className = 'oath-big';
    box.innerHTML = tt`<div class="oath-card"><img src="${ART}" alt="">
      <div class="oath-title">도원결의<span>(桃園結義)</span></div><div class="oath-sub">유비·관우·장비 공격력 +${pct}%</div></div>`;
    for (let i = 0; i < PETALS; i++) {
      const p = document.createElement('i');
      p.className = 'oath-petal';
      p.style.left = `${Math.random() * 100}%`;
      p.style.animationDelay = `${Math.random() * 1600}ms`;
      p.style.animationDuration = `${1800 + Math.random() * 1400}ms`;
      p.style.setProperty('--drift', `${Math.round(Math.random() * 120 - 60)}px`);
      p.style.setProperty('--spin', `${Math.round(Math.random() * 540 - 270)}deg`);
      p.style.transform = `scale(${0.6 + Math.random() * 0.8})`;
      box.append(p);
    }
    layer.append(box);
    screenPulse('#ffd0de');
    audio.play('rev_legend');
    setTimeout(() => box.remove(), SHOW_MS + 100);
  }

  function toast(text: string) {
    const t = document.createElement('div');
    t.className = 'oath-toast';
    t.textContent = `❀ ${text}`;
    layer.append(t);
    setTimeout(() => t.remove(), 2600);
  }
}

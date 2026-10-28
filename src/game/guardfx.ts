// 악래와 호치 on screen (client only: the sim decided it), the way 도원결의 is shown (src/game/oathfx.ts). The first time it
// happens to my team in a game: the ink-wash art (art/events/악래호치.png) for ~3 s, revealed by an ink splash, with the
// title, the effect and a sound. Later in the game: a small toast. Other players' (and everything a spectator sees):
// a toast "{name} 악래와 호치!". The game keeps running; a catch-up replay emits no events, so nothing plays then.

import ART from '../../art/events/악래호치.png?url';
import { BALANCE } from '../../config/balance';
import type { SimEvent } from '../sim';
import { audio } from './audio';
import type { Client } from './client';
import { TEAM_NAME } from './teams';

const SHOW_MS = 3000;
const BLOTS = 9;

export function mountGuardFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'oathfx guardfx';
  stage.append(layer);
  const pct = Math.round(BALANCE.guard.speed * 100);
  const nameOf = (team: number) => client.net?.players.find((p) => p.seat === team + 1)?.nick ?? TEAM_NAME[team];

  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'guard') continue;
      const mine = !client.spectating && e.team === client.team;
      if (mine && e.first) big();
      else toast(mine ? `악래와 호치! 조조·전위·허저 공격 속도 +${pct}%` : `${nameOf(e.team)} 악래와 호치!`);
    }
  });

  function big() {
    const box = document.createElement('div');
    box.className = 'guard-big';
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
    card.className = 'guard-card';
    card.innerHTML = `<img src="${ART}" alt="">
      <div class="guard-title">악래와 호치!</div><div class="guard-sub">조조·전위·허저 공격 속도 +${pct}%</div>`;
    box.append(card);
    layer.append(box);
    audio.play('rev_ancient');
    setTimeout(() => box.remove(), SHOW_MS + 100);
  }

  function toast(text: string) {
    const t = document.createElement('div');
    t.className = 'oath-toast guard-toast';
    t.textContent = `⚔ ${text}`;
    layer.append(t);
    setTimeout(() => t.remove(), 2600);
  }
}

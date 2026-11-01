// General reveal announcements on screen: when anyone obtains a rare+ general (draw or merge), every player and
// spectator sees it with a line from 三國演義. Client-only, driven by sim events (no network messages); the plan
// (which events, queueing, rare banners folded together) is in announcePlan.ts. Never blocks input: the overlay
// lets clicks through. Late joiners fast-forwarding get no effect events, so nothing is replayed.
//   rare    slim banner at the top, ~2 s, a chime
//   legend  gold band across the center with the enlarged sprite, ~3 s, a drum hit
//   ancient dim + large glowing sprite + the line in brush calligraphy (KCC안중근체) and the 漢文, drum + gong,
//           a light shake, ~4 s (효과 줄이기: no dim, no shake)

import { TEAM_NAME, teamCls } from './teams';
import type { Client } from './client';
import { audio } from './audio';
import { prefs } from './prefs';
import { enqueue, planAnnouncements, quoteOf, rareTitle, revealsFromEvents, type Announce } from './announcePlan';
import { getDef } from '../sim';
import { screenFxOn, screenPulse } from './screenfx';
import { t, td, tt } from '../i18n';

const GENERAL_URLS = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const spriteOf = (def: string) => {
  const id = getDef(def).skill ?? '';
  return Object.entries(GENERAL_URLS).find(([p]) => p.endsWith(`/${id}.png`))?.[1] ?? '';
};
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** 을 after a final consonant, else 를 (하후돈을, 허저를). */
const objectParticle = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? t('을') : t('를');
};
const MAX_QUEUE = 6; // never let a backlog build up (a skipped announcement only loses its show)

let pushReveal: ((team: number, def: string) => void) | null = null;
/** A general's reveal announcement now (boss reward, after its slot strip stops). */
export function revealGeneral(team: number, def: string) {
  pushReveal?.(team, def);
}

export function mountAnnouncer(client: Client, stage: HTMLElement, game: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'announce';
  stage.append(layer);
  const queue: Announce[] = [];
  let playing = false;
  let lastTick = -1;

  const who = (team: number) => {
    const p = client.net?.players.find((x) => x.seat === team + 1);
    return p?.nick ?? TEAM_NAME[team];
  };

  client.onEvents((ev) => {
    if (!prefs.reveal) return;
    // a reset (new game / solo restart) clears what is left from the last one
    if (client.sim.tick < lastTick) queue.length = 0;
    lastTick = client.sim.tick;
    // 2인 경쟁: a player sees only their own reveals (nothing about the opponent's draws); spectators see both
    const own = client.mode === 'vs' && !client.spectating;
    const items = planAnnouncements(revealsFromEvents(ev).filter((r) => !own || r.team === client.team), prefs.revealShort);
    if (!items.length) return;
    enqueue(queue, items);
    while (queue.length > MAX_QUEUE) queue.splice(queue.findIndex((q) => q.kind !== 'ancient'), 1);
    if (!playing) next();
  });

  pushReveal = (team, def) => {
    if (!prefs.reveal) return;
    enqueue(queue, planAnnouncements([{ team, def, tier: getDef(def).tier }], prefs.revealShort));
    if (!playing) next();
  };

  function next() {
    const it = queue.shift();
    if (!it) {
      playing = false;
      return;
    }
    playing = true;
    show(it);
    setTimeout(next, it.ms + 120);
  }

  function show(it: Announce) {
    const el = document.createElement('div');
    el.style.setProperty('--ms', `${it.ms}ms`);
    const team = `<span class="${teamCls(it.team)}">${esc(who(it.team))}</span>`;
    const def = it.defs[0];
    const g = getDef(def);
    const q = quoteOf(def);
    if (it.kind === 'rare') {
      const title = rareTitle(it.defs);
      el.className = 'ann-rare';
      el.innerHTML =
        it.defs.length > 1
          ? tt`<b>${team} 님 · ${esc(title)}</b>`
          : tt`<b>${team} 님이 ${esc(title)}${objectParticle(title)} 얻었습니다!</b>${q ? `<i>“${esc(td(q.ko))}”</i>` : ''}`;
      audio.play('rev_rare');
    } else if (it.kind === 'legend') {
      el.className = 'ann-legend';
      el.innerHTML = tt`<div class="ann-band"><img src="${spriteOf(def)}" alt="">
        <div class="ann-text"><small>${team} 님이 전설 장수를 얻었습니다</small><b>${esc(td(g.name))}</b>${q ? `<i>“${esc(td(q.ko))}”</i>${q.han ? `<span class="ann-han">${esc(q.han)}</span>` : ''}` : ''}</div></div>`;
      audio.play('rev_legend');
    } else {
      el.className = `ann-ancient ${prefs.reduceFx ? 'calm' : ''}`;
      el.innerHTML = tt`<div class="ann-glow"><img src="${spriteOf(def)}" alt=""></div>
        <div class="ann-text"><small>${team} 님이 고대 장수를 얻었습니다</small><b>${esc(td(g.name))}</b>${q ? `<p class="ann-brush">${esc(td(q.ko))}</p>${q.han ? `<span class="ann-han">${esc(q.han)}</span>` : ''}` : ''}</div>`;
      audio.play('rev_ancient');
      screenPulse('#ffd8f4');
      if (!prefs.reduceFx && screenFxOn()) {
        game.classList.remove('ann-shake');
        void game.offsetWidth; // restart the animation
        game.classList.add('ann-shake');
        setTimeout(() => game.classList.remove('ann-shake'), 600);
      }
    }
    layer.append(el);
    setTimeout(() => el.remove(), it.ms + 100);
  }
}

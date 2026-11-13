// 진영 통일 on screen (client only: the sim decided it). The first time a kingdom's realm.need of its generals stand together in a game: a
// full-width band with its flag, the title and the effect (~3 s, the game keeps running; no white flash - only the
// soft pulse of src/game/screenfx.ts, which 화면 번쩍임 줄이기 turns off). Later in the game: a small toast. It is the
// whole team's, so everyone sees the same; a catch-up replay emits no events, so nothing plays then. 적벽대화's fire
// waves are drawn by the scene (src/game/scene.ts).

import { BALANCE, GENERALS } from '../../config/balance';
import type { SimEvent } from '../sim';
import { audio } from './audio';
import { queueCard } from './cardqueue';
import type { Client } from './client';
import { flagHtml, kingdomColor, KINGDOM } from './kingdoms';
import { screenPulse } from './screenfx';
import { td, tt } from '../i18n';

/** Each kingdom's number of generals (진영 통일: realm.need of them). */
const KINGDOM_SIZE: Record<string, number> = Object.fromEntries(BALANCE.realm.kingdoms.map((k) => [k, Object.values(GENERALS).flat().filter((g) => g.faction === k).length]));

const R = BALANCE.realm;
const SHOW_MS = 3000;
const pct = (x: number) => Math.round(x * 100);

/** What each kingdom's 진영 통일 does (shown on the band, the toast and the manual). */
export const REALM_EFFECT: Record<string, string> = {
  위: tt`모든 유닛 공격 속도 +${pct(R.speed)}%`,
  촉: tt`모든 유닛 공격력 +${pct(R.atk)}%`,
  오: tt`${R.fire.every}초마다 모든 길에 불길 (주유 스킬 ${R.fire.mult}배, 보스 절반)`,
  군웅: tt`모든 유닛 치명타 확률 +${pct(R.crit)}%`,
  조선: tt`모든 유닛 사거리 +${pct(R.range)}%`,
  일본: tt`희귀 이상 적에게 주는 피해 +${pct(R.hunt)}%`,
};

export function mountRealmFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'realmfx';
  stage.append(layer);

  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'realm') continue;
      // 2인 경쟁: each player's own 진영 통일 (a player sees only their own)
      if (e.team !== undefined && !client.spectating && e.team !== client.team) continue;
      const k = R.kingdoms[e.kingdom];
      if (e.first) queueCard(SHOW_MS, () => band(k));
      else toast(k);
    }
  });

  function band(k: string) {
    const box = document.createElement('div');
    box.className = 'realm-band';
    box.style.setProperty('--kc', kingdomColor(k));
    box.innerHTML = tt`${flagHtml(k, 'l', `${k} (${KINGDOM[k]?.han ?? ''})`)}
      <div class="realm-text"><small>진영 통일 · ${td(k)} 장수 ${KINGDOM_SIZE[k]}명 중 ${R.need}명</small><b>${td(R.names[k])}</b><i>${REALM_EFFECT[k]}</i></div>`;
    layer.append(box);
    screenPulse(kingdomColor(k));
    audio.play('rev_ancient');
    setTimeout(() => box.remove(), SHOW_MS + 100);
  }

  function toast(k: string) {
    const t = document.createElement('div');
    t.className = 'oath-toast realm-toast';
    t.style.setProperty('--kc', kingdomColor(k));
    t.innerHTML = `${flagHtml(k)}${td(R.names[k])}! ${REALM_EFFECT[k]}`;
    layer.append(t);
    setTimeout(() => t.remove(), 2600);
  }
}

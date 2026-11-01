// 조합 on screen (client only: the sim decided it). The first time one switches on for my own field in a game: its
// picture (art/events/combo_<id>.png, an ink-wash still life with the red seal; until it exists a band in the kingdom's
// color with its flag) for ~3 s with the name, the members and the effect; the game keeps running, no screen flash.
// Later in the game: a small toast. Another player's (and everything a spectator sees): "{name} 오자양장!". One big card
// at a time (src/game/cardqueue.ts); a catch-up replay emits no events, so nothing plays then.

import { BALANCE, GENERALS } from '../../config/balance';
import type { SimEvent } from '../sim';
import { audio } from './audio';
import { queueCard } from './cardqueue';
import type { Client } from './client';
import { flagHtml, kingdomColor } from './kingdoms';
import { TEAM_NAME } from './teams';
import { td, tt } from '../i18n';

const CB = BALANCE.combos as Record<string, { name: string; han: string; kingdom: string; members: readonly string[] } & Record<string, unknown>>;
const SHOW_MS = 3000;
const NAME: Record<string, string> = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));
const ART = import.meta.glob('../../art/events/combo_*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const artOf = (id: string) => Object.entries(ART).find(([p]) => p.endsWith(`/combo_${id}.png`))?.[1] ?? '';
const pct = (x: unknown) => Math.round(Number(x) * 100);

/** What each 조합 does, in a line (the card, toasts, the unit card, the manual). */
export const COMBO_EFFECT: Record<string, string> = (() => {
  const c = BALANCE.combos;
  return {
    dudu: tt`주유 ${c.dudu.zhouyu.every}초마다 길을 따라 불 회오리 · 노숙 ${c.dudu.lusu.every}초마다 가장 강한 적 ${c.dudu.lusu.n}명 표식(받는 피해 증가 +${pct(c.dudu.lusu.vuln)}% ${c.dudu.lusu.seconds}초) · 여몽 ${c.dudu.lumeng.every}초마다 사거리 안 가장 강한 적에게 돌진 일격 · 육손 일반 공격의 불이 주변 ${c.dudu.luxun.chain}명에게 번짐`,
    zongqin: tt`조조 ${c.zongqin.caocao.every}초마다 구역의 체력 높은 적 ${c.zongqin.caocao.n}명에게 낙뢰 · 하후돈 처형 기준 ${pct(BALANCE.skills.xiahoudun.below)}% → ${pct(c.zongqin.xiahoudun.below)}% (보스 제외) · 하후연 ${c.zongqin.xiahouyuan.every}초마다 가장 밀집한 무리에 화살비 · 조인 ${c.zongqin.caoren.every}초마다 팔괘진으로 그 위의 적 ${c.zongqin.caoren.seconds}초 묶기 (보스 ${c.zongqin.caoren.bossSeconds}초)`,
    wuzi: tt`${c.wuzi.every}초마다 셋이 함께 돌진, 길을 따라 금빛 일섬`,
    weimou: tt`${c.weimou.every}초마다 가장 밀집한 무리가 ${c.weimou.seconds}초 뒤로 걸음 (보스 제외)`,
    zhinang: tt`${c.zhinang.every}초마다 팔진도: 그 안의 적 이동 속도 −${pct(c.zhinang.slow)}% ${c.zhinang.seconds}초 (다른 둔화와 겹침, 보스 제외)`,
    beifa: tt`${c.beifa.every}초마다 길을 따라 연노 ${c.beifa.bolts}발`,
    zhongchen: tt`셋에게 맞은 적은 성에 주는 피해 −${pct(c.zhongchen.leak)}%`,
    haojie: tt`${c.haojie.every}초마다 유령 기병이 길을 휩쓸기`,
    xiapi: tt`${c.xiapi.every}초마다 여포 사거리 안의 적이 받는 피해 증가 +${pct(c.xiapi.vuln)}% ${c.xiapi.seconds}초`,
    hebei: tt`${c.hebei.every}초마다 가장 밀집한 무리에 백마 화살 일제 사격`,
    imjin: tt`${c.imjin.every}초마다 셋이 함께 포격, 길을 따라 대포알 세례`,
    haengju: tt`권율 ${c.haengju.gwonyul.every}초마다 돌 일제 · 변이중 ${c.haengju.byeonijung.every}초마다 화차 일제사 · 이장손 ${c.haengju.ijangson.every}초마다 진천뢰 폭발 · 김시민 ${c.haengju.gimsimin.every}초마다 현자총통, 모두 가장 밀집한 무리에`,
    uibyeong: tt`${c.uibyeong.every}초마다 의병 매복: 가장 밀집한 무리가 ${c.uibyeong.seconds}초 동안 −${pct(c.uibyeong.slow)}% 느려지고 받는 피해 증가 +${pct(c.uibyeong.vuln)}%`,
    samdo: tt`${c.samdo.every}초마다 판옥선 함대가 길을 따라 포격`,
    kawanakajima: tt`${c.kawanakajima.every}초마다 구역의 체력 높은 적 ${c.kawanakajima.n}명을 셋이 함께 내려침`,
    tokugawa: tt`이에야스 ${c.tokugawa.ieyasu.every}초마다 가장 강한 적 ${c.tokugawa.ieyasu.n}명 표식(받는 피해 증가 +${pct(c.tokugawa.ieyasu.vuln)}%) · 다다카쓰 ${c.tokugawa.tadakatsu.every}초마다 · 나오마사 ${c.tokugawa.naomasa.every}초마다 밀집한 무리에 일격 · 한조 ${c.tokugawa.hanzo.every}초마다 연막 기절 (보스 ${c.tokugawa.hanzo.bossSeconds}초)`,
    nagashino: tt`${c.nagashino.every}초마다 길을 따라 철포 ${c.nagashino.bolts}발`,
    sengoku: tt`${c.sengoku.every}초마다 셋이 함께 창 돌격, 길을 따라 일섬`,
    xiliang: tt`${c.xiliang.every}초마다 모래 폭풍: 셋의 사거리 안 적 이동 속도 −${pct(c.xiliang.slow)}% ${c.xiliang.seconds}초 (보스 제외) + 약한 피해`,
  };
})();

export const comboMembers = (id: string) => CB[id].members.map((m) => NAME[m] ?? m).join(' · ');

export function mountComboFx(client: Client, stage: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'oathfx guardfx combofx';
  stage.append(layer);
  const nameOf = (team: number) => client.net?.players.find((p) => p.seat === team + 1)?.nick ?? TEAM_NAME[team];

  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e !== 'combo') continue;
      const c = CB[e.id];
      if (!c) continue;
      const mine = !client.spectating && e.team === client.team;
      if (!mine && client.mode === 'vs' && !client.spectating) continue; // 2인 경쟁: nothing about the opponent's field
      if (mine && e.first) queueCard(SHOW_MS, () => big(e.id));
      else toast(e.id, mine ? `${td(c.name)}! ${COMBO_EFFECT[e.id]}` : `${nameOf(e.team)} ${td(c.name)}!`);
    }
  });

  function big(id: string) {
    const c = CB[id];
    const box = document.createElement('div');
    box.className = 'guard-big combo-big';
    const art = artOf(id);
    box.style.setProperty('--kc', kingdomColor(c.kingdom));
    box.innerHTML = art
      ? `<div class="guard-card combo-card"><img src="${art}" alt=""><div class="guard-title">${td(c.name)}</div><div class="guard-sub">${comboMembers(id)}<br><small>${COMBO_EFFECT[id]}</small></div></div>`
      : tt`<div class="realm-band combo-band">${flagHtml(c.kingdom, 'l')}<div class="realm-text"><small>조합 · ${comboMembers(id)}</small><b>${td(c.name)}</b><i>${COMBO_EFFECT[id]}</i></div></div>`;
    layer.append(box);
    audio.play('rev_legend');
    setTimeout(() => box.remove(), SHOW_MS + 100);
  }

  function toast(id: string, text: string) {
    const t = document.createElement('div');
    t.className = 'oath-toast guard-toast combo-toast';
    t.innerHTML = `${flagHtml(CB[id].kingdom)}${text.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)}`;
    layer.append(t);
    setTimeout(() => t.remove(), 2600);
  }
}

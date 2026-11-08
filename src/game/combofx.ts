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
import { t, td, tt } from '../i18n';

const CB = BALANCE.combos as Record<string, { name: string; han: string; kingdom: string; members: readonly string[] } & Record<string, unknown>>;
const SHOW_MS = 3000;
const NAME: Record<string, string> = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));
const ART = import.meta.glob('../../art/events/combo_*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const artOf = (id: string) => Object.entries(ART).find(([p]) => p.endsWith(`/combo_${id}.png`))?.[1] ?? '';
const pct = (x: unknown) => +(Number(x) * 100).toFixed(1); // (37.5, not 38)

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

/** Everything each 조합 does, in full (the codex and the manual): a line, or one line per member. Damage % = of that
 *  member's own hit (upgrades and buffs in, no crit); "가장 앞선 적" = the one nearest the castle; areas in cells. */
export const COMBO_DETAIL: Record<string, string | [string, string][]> = (() => {
  const c = BALANCE.combos;
  const n = (x: number) => +x.toFixed(3);
  const burst = (k: { every: number; mult: number; radius: number }) => tt`${k.every}초마다 사거리 안에서 적이 가장 몰린 곳 반경 ${n(k.radius)}칸의 적 모두에게 ${pct(k.mult)}% 피해`;
  const line = (k: { every: number; mult: number; len: number; width: number }, what: string) =>
    tt`${k.every}초마다 ${what}: 셋 중 사거리가 가장 긴 장수의 사거리 안 가장 앞선 적부터 길 뒤쪽 ${n(k.len)}칸 (폭 ${n(k.width)}칸) 안의 적 모두를 셋이 각자 ${pct(k.mult)}%씩 공격 (적 하나당 합 ${pct(k.mult * 3)}%)`;
  const volley = (k: { every: number; bolts: number; mult: number }, what: string) =>
    tt`${k.every}초마다 ${what} ${k.bolts}발: 셋의 사거리 안 적에게 가장 앞선 적부터 한 발씩 (적이 모자라면 다시 앞에서부터), 셋이 번갈아 쏘고 한 발마다 쏜 장수 공격의 ${pct(k.mult)}% 피해`;
  return {
    dudu: [
      ['zhouyu', tt`${c.dudu.zhouyu.every}초마다 불 회오리: 사거리 안 가장 앞선 적의 앞뒤 ${Math.floor(c.dudu.zhouyu.points / 2) * c.dudu.zhouyu.step}칸 길 (폭 ${n(c.dudu.zhouyu.radius)}칸) 안의 적 모두에게 ${pct(c.dudu.zhouyu.mult)}% 피해`],
      ['lusu', tt`${c.dudu.lusu.every}초마다 자기 구역에서 체력이 가장 높은 적 ${c.dudu.lusu.n}명에게 표식: ${c.dudu.lusu.seconds}초 동안 받는 피해 +${pct(c.dudu.lusu.vuln)}%`],
      ['lumeng', tt`${c.dudu.lumeng.every}초마다 사거리 안에서 체력이 가장 높은 적에게 돌진 일격 ${pct(c.dudu.lumeng.mult)}% 피해`],
      ['luxun', tt`일반 공격에 맞은 적에게 불이 붙고 ${n(c.dudu.luxun.jump)}칸 안의 적 최대 ${c.dudu.luxun.chain}명에게 번져요: ${c.dudu.luxun.burnSeconds}초 동안 초당 ${pct(c.dudu.luxun.burnDps)}% 화상 (이미 타는 적은 다시 붙지 않음)`],
    ],
    zongqin: [
      ['caocao', tt`${c.zongqin.caocao.every}초마다 자기 구역에서 체력이 가장 높은 적 ${c.zongqin.caocao.n}명에게 낙뢰 ${pct(c.zongqin.caocao.mult)}% 피해`],
      ['xiahoudun', tt`처형 기준이 체력 ${n(BALANCE.skills.xiahoudun.below * 100)}% → ${n(c.zongqin.xiahoudun.below * 100)}% 이하로 올라가요 (보스 제외)`],
      ['xiahouyuan', tt`${c.zongqin.xiahouyuan.every}초마다 화살비: ${burst(c.zongqin.xiahouyuan)}`],
      ['caoren', tt`${c.zongqin.caoren.every}초마다 팔괘진: 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.zongqin.caoren.radius)}칸의 적 모두 ${n(c.zongqin.caoren.seconds)}초 묶기 (보스 ${n(c.zongqin.caoren.bossSeconds)}초)`],
    ],
    wuzi: line(c.wuzi, t('금빛 일섬')),
    weimou: tt`${c.weimou.every}초마다 셋의 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.weimou.radius)}칸의 적이 ${n(c.weimou.seconds)}초 동안 뒤로 걸어요 (보스 제외)`,
    zhinang: tt`${c.zhinang.every}초마다 팔진도: 셋의 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.zhinang.radius)}칸의 적 이동 속도 −${pct(c.zhinang.slow)}% ${c.zhinang.seconds}초 (다른 둔화와 겹침, 보스 제외)`,
    beifa: volley(c.beifa, t('연노')),
    zhongchen: tt`셋 중 누구에게든 한 번이라도 맞은 적은 성에 들어올 때 주는 피해 −${pct(c.zhongchen.leak)}%`,
    haojie: line(c.haojie, t('유령 기병 돌격')),
    xiapi: tt`${c.xiapi.every}초마다 여포의 사거리 안 모든 적: ${c.xiapi.seconds}초 동안 받는 피해 +${pct(c.xiapi.vuln)}%`,
    hebei: tt`${c.hebei.every}초마다 백마 화살 일제 사격: 셋의 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.hebei.radius)}칸의 적 모두를 셋이 각자 ${pct(c.hebei.mult)}%씩 공격 (적 하나당 합 ${pct(c.hebei.mult * 3)}%)`,
    xiliang: tt`${c.xiliang.every}초마다 모래 폭풍: 셋의 사거리 안 모든 적에게 가후 공격의 ${pct(c.xiliang.mult)}% 피해 + 이동 속도 −${pct(c.xiliang.slow)}% ${c.xiliang.seconds}초 (둔화는 보스 제외)`,
    imjin: line(c.imjin, t('합동 포격')),
    haengju: [
      ['gwonyul', tt`돌 일제: ${burst(c.haengju.gwonyul)}`],
      ['byeonijung', tt`화차 일제사: ${burst(c.haengju.byeonijung)}`],
      ['ijangson', tt`진천뢰 폭발: ${burst(c.haengju.ijangson)}`],
      ['gimsimin', tt`현자총통: ${burst(c.haengju.gimsimin)}`],
    ],
    uibyeong: tt`${c.uibyeong.every}초마다 의병 매복: 셋의 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.uibyeong.radius)}칸의 적이 ${c.uibyeong.seconds}초 동안 이동 속도 −${pct(c.uibyeong.slow)}%, 받는 피해 +${pct(c.uibyeong.vuln)}%`,
    samdo: line(c.samdo, t('판옥선 함대 포격')),
    kawanakajima: tt`${c.kawanakajima.every}초마다 자기 구역에서 체력이 가장 높은 적 ${c.kawanakajima.n}명을 셋이 각자 ${pct(c.kawanakajima.mult)}%씩 내려침 (적 하나당 합 ${pct(c.kawanakajima.mult * 3)}%)`,
    tokugawa: [
      ['ieyasu', tt`${c.tokugawa.ieyasu.every}초마다 자기 구역에서 체력이 가장 높은 적 ${c.tokugawa.ieyasu.n}명에게 표식: ${c.tokugawa.ieyasu.seconds}초 동안 받는 피해 +${pct(c.tokugawa.ieyasu.vuln)}%`],
      ['tadakatsu', burst(c.tokugawa.tadakatsu)],
      ['naomasa', burst(c.tokugawa.naomasa)],
      ['hanzo', tt`${c.tokugawa.hanzo.every}초마다 닌자 연막: 사거리 안에서 적이 가장 몰린 곳 반경 ${n(c.tokugawa.hanzo.radius)}칸의 적 모두 ${n(c.tokugawa.hanzo.seconds)}초 기절 (보스 ${n(c.tokugawa.hanzo.bossSeconds)}초)`],
    ],
    nagashino: volley(c.nagashino, t('철포')),
    sengoku: line(c.sengoku, t('창 돌격')),
  };
})();

export const comboMembers = (id: string) => CB[id].members.map((m) => td(NAME[m] ?? m)).join(' · ');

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

// 게임 방법: a short illustrated manual (title screen), a few pages with our sprites. Every number comes from the
// config (balance, network rules), so the text follows balance changes.

import { BALANCE, CATEGORIES, GENERALS, SOLDIERS, type Category } from '../../config/balance';
import { BOSS_NAME } from '../../config/bosses';
import { NET } from '../net/protocol';
import { RULES } from '../net/seats';
import { counterMultiplier, mergeOdds } from '../sim';
import { CATEGORY_KO, TIER_KO } from './scene';
import { flagHtml } from './kingdoms';
import { REALM_EFFECT } from './realmfx';
import { COMBO_DETAIL, comboMembers } from './combofx';

const SOLDIER_URLS = import.meta.glob('../../art/sprites/soldiers/*_[0-9].png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const GENERAL_URLS = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const soldier = (c: Category, t: number) => Object.entries(SOLDIER_URLS).find(([p]) => p.endsWith(`/${c}_${t}.png`))?.[1] ?? '';
const general = (id: string) => Object.entries(GENERAL_URLS).find(([p]) => p.endsWith(`/${id}.png`))?.[1] ?? '';
import OATH_ART from '../../art/events/도원결의.webp?url';
import GUARD_ART from '../../art/events/악래호치.webp?url';
import TIGER_ART from '../../art/events/강동의호랑이.webp?url';
import { t, td, tt } from '../i18n';

const GEN_NAME: Record<string, string> = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));

const img = (src: string, title = '') => (src ? `<img class="mspr" src="${src}" alt="${title}" title="${title}">` : '');
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
const signed = (m: number) => (m === 1 ? '±0%' : `${m > 1 ? '+' : ''}${Math.round((m - 1) * 100)}%`);

// one short point per line: a heading (h4) over a list (ul.mlist)
const h = (s: string) => `<h4>${s}</h4>`;
// an event card: its art, name and mark, the three generals, the effect
const ev = (art: string, name: string, mark: string, who: string[], effect: string) =>
  `<figure><img class="mevent" src="${art}" alt=""><figcaption><b>${name}</b> ${mark}<br>${who.map((n) => td(n)).join(' · ')}<br>${effect}</figcaption></figure>`;
const ul = (...xs: string[]) => `<ul class="mlist">${xs.map((x) => `<li>${x}</li>`).join('')}</ul>`;

function pages(): { title: string; html: string }[] {
  const B = BALANCE;
  const w = B.draw.tierWeights;
  const wt = w.reduce((a, b) => a + b, 0);
  const D = B.castle.damageByEnemyTier;
  const cycle = [...CATEGORIES, CATEGORIES[0]].map((c) => `<span class="cat cat-${c}">${CATEGORY_KO[c]}</span>`).join(' → ');
  const bosses = Object.entries(BOSS_NAME).map(([r, n]) => `${r}R ${td(n)}`).join(' · ');
  // 합성 결과 등급, per material tier (일반 … 전설): "일반 → 숙련 90% · 정예 9% · 희귀 1%"
  const odds = [0, 1, 2, 3, 4].map((t) => `<b>${TIER_KO[t]}</b> → ${mergeOdds(t).map((p, r) => (p > 0 ? `${TIER_KO[r]} ${pct(p)}` : '')).filter(Boolean).join(' · ')}`);
  const p100 = (x: number) => +(x * 100).toFixed(1);
  // 보스 처치 보상 table: rounds -> 정예 병사 · 희귀 · 전설 · 고대 (%)
  const reward = (label: string, r: number) => `<tr><th>${label}</th>${[2, 3, 4, 5].map((k) => `<td>${B.bossReward[r][k] ?? 0}%</td>`).join('')}</tr>`;
  const SYN: [string, string][] = [
    ['촉', t('공격력 +N%')],
    ['위', t('공격 속도 +N%')],
    ['오', t('스킬 쿨다운 · 발동률 +N%')],
    ['군웅', tt`N% 확률로 치명타 (피해 ${B.synergy.critMult}배)`],
    ['조선', t('사거리 +N%')],
    ['일본', t('희귀 이상 적에게 주는 피해 +N%')],
  ];
  return [
    {
      title: t('목표'),
      html: `<div class="mrow">${img(soldier('sword', 0), t('도부수'))}${img(soldier('bow', 0), t('궁병'))}${img(general('guanyu'), t('관우'))}</div>` +
        ul(
          tt`적은 길을 따라 성으로 갑니다. 성 체력 <b>${B.castle.hp}</b>이 0이 되면 패배입니다.`,
          tt`<b>${B.rounds.recordClearRound}라운드</b>(손오공)까지 버티면 <b>클리어</b>, <b>110라운드</b>(염라대왕)까지 물리치면 <b>완전 정복</b>입니다.`,
          tt`한 라운드는 <b>${B.rounds.seconds}초</b>, <b>${B.rounds.bossEvery}라운드마다</b> 보스가 나옵니다.`,
          t('<b>다음 웨이브</b> 버튼을 누르면 다음 라운드가 바로 시작됩니다. 아직 나오지 않은 적은 순서대로 이어서 나옵니다 (2인 경쟁에는 없음).'),
        ) +
        h(t('성에 닿은 적')) +
        ul(
          tt`적 한 명마다 성 체력이 깎입니다: 일반 ${D.normal} · 희귀 ${D.rare} · 정예 ${D.elite} · 전설 ${D.legend} · 보스 ${D.boss}`,
          tt`무리로 오는 적도 한 명씩 셉니다 (일반 5명 = ${5 * D.normal}). 둔갑 요괴가 갈라진 작은 요괴는 ${B.wukong.imp.leak}입니다.`,
        ),
    },
    {
      title: t('적과 라운드'),
      html:
        h(t('점점 강해지는 적')) +
        ul(
          tt`이동속도: ${B.enemies.speedByRound.map(([f, t, k]) => tt`${f}~${t}라운드 ${k}배`).join(' · ')}`,
          tt`<b>2인용 · 1인</b> 적 체력(보스 제외): ${B.duo.hpSteps.map(([f, k]) => tt`${f}라운드부터 ${k}배`).join(' · ')}`,
          tt`<b>2인용 · 1인</b>: ${B.duo.speedFrom}라운드부터 모든 적이 ${B.duo.speedMult}배 더 빨라집니다.`,
          tt`<b>시작 금화</b>(2인용 · 1인): ${B.duo.startGold.map((n, i) => tt`${i + 1}라운드 ${n}원`).join(' · ')}. 4인용은 처음에 ${B.team.startCoins}원.`,
        ) +
        h(t('60라운드부터')) +
        ul(
          tt`<b>${B.rounds.clearRound}라운드 추악</b>: 시간 제한 없이, 웨이브가 다 사라져야 끝납니다.`,
          tt`<b>61~70 몽고군</b>: 50라운드대 적이 체력 ${B.mongol.hpMult}배 · 속도 ${B.mongol.speedMult}배, 기병 위주. 70라운드 보스 <b>징기스칸</b>.`,
          tt`<b>71~80 진시황의 병마용</b>: 라운드마다 체력 +5%. 일반 병마용은 처음 쓰러지면 체력 ${Math.round(B.terracotta.revive * 100)}%의 흙인형으로 한 번 다시 일어납니다. 80라운드 보스 <b>진시황</b>.`,
          t('<b>81~90 손오공의 요괴</b>: 원숭이병 · 소머리 요괴병 · 둔갑 요괴(쓰러지면 작은 요괴 둘로 갈라짐) · 우마왕. 90라운드 보스 <b>손오공</b>.'),
          t('<b>91~100 산해경</b>: 구미호 · 삼족오 · 필방(쓰러지면 불씨 둘로 흩어짐) · 상류(상처가 계속 아묾). 100라운드 보스 <b>치우천왕</b>.'),
          t('<b>사흉</b>(92 · 94 · 96 · 98라운드): 도철(성 피해 두 배) · 혼돈(느려지거나 멈추지 않음) · 도올(받는 피해 감소) · 궁기(매우 빠름).'),
          t('<b>101~110 백귀야행</b>: 도깨비 · 강시(쓰러져도 한 번 다시 일어남) · 오니(받는 피해 감소). 110라운드 최종 보스 <b>염라대왕</b>.'),
          t('<b>요괴 우두머리</b>(101~109라운드, 라운드 끝에 등장): 갓파 · 이무기(상처가 계속 아묾) · 장산범 · 텐구(매우 빠름) · 백택 · 누에(느려지거나 멈추지 않음) · 불가사리 · 슈텐도지(받는 피해 감소) · 기(성 피해 두 배).'),
          t('<b>우두머리 기술</b>: 갓파 물보라(근처 장수 공격이 잠시 느려짐) · 장산범 괴성(그림자 분신 둘) · 백택 벽사 부적(잠시 무적) · 텐구 돌풍(길을 따라 돌진) · 이무기 몸통 박치기(잠깐 빨라짐) · 누에 먹구름(잠시 공격받지 않음) · 불가사리 쇠 먹기(잠시 단단해짐) · 기 뇌고(장수 둘이 잠시 기절) · 슈텐도지 술 마시기(체력 회복 후 광폭화).'),
        ),
    },
    {
      title: t('자리와 팀'),
      html: ul(
        tt`<span class="teamA">홍군</span> 1명과 <span class="teamB">청군</span> 1명, 모두 ${NET.seats}자리입니다.`,
        t('보드 · 코인 · 합성은 각자 맡고, 강화는 두 사람이 함께 씁니다 (공동 강화).'),
        tt`빈 등불을 누르면 앉습니다. 방장(♛)이 아닌 사람은 <b>${RULES.readyMs / 1000}초 안에 출진 준비</b>를 누르고, 방장이 출진합니다. 혼자서도 시작할 수 있어요.`,
        tt`연결이 끊겨도 ${RULES.holdMs / 1000}초 동안 자리가 보관됩니다.`,
      ),
    },
    {
      title: t('뽑기와 등급'),
      html: `<div class="mrow">${[0, 1, 2].map((t) => img(soldier('sword', t), TIER_KO[t])).join('')}${img(general('xiahoudun'), t('희귀'))}${img(general('zhangfei'), t('전설'))}${img(general('caocao'), t('고대'))}</div>` +
        ul(
          tt`뽑기 한 번에 <b>${B.draw.cost}원</b>입니다.`,
          tt`한 라운드의 적을 다 잡으면 팀마다 <b>${B.rounds.allowanceBase}원</b>(4인용 ${B.coop4.allowance}원)과 희귀 이상 적의 보상을 받습니다. 놓친 적의 몫은 사라집니다.`,
          t('보스가 쓰러지면 두 팀 모두 그 라운드 몫을 받고, 잡은 팀은 보스 보상을 더 받습니다.'),
        ) +
        h(t('등급 확률')) +
        `<p class="mtiers">${TIER_KO.map((n, t) => `<span class="tier-${t}">${n} ${pct(w[t] / wt)}</span>`).join(' · ')}</p>` +
        ul(tt`희귀부터는 고유 스킬을 가진 장수입니다 (희귀 ${GENERALS.rare.length}명 · 전설 ${GENERALS.legend.length}명 · 고대 ${GENERALS.ancient.length}명). 칸에 마우스를 올리면 스킬 설명이 나옵니다.`) +
        h(t('무기 각성 ⚔')) +
        ul(
          t('희귀 이상 장수가 적을 쓰러뜨리면 가끔 <b>전용 무기</b>가 깨어납니다. 감속 · 받는 피해 증가를 거는 장수는 그 효과가 걸린 적이 쓰러질 때도 깨어납니다.'),
          t('각성하면 공격력이 오르고 <b>각성 스킬</b>이 하나 더 생깁니다. 금빛으로 빛나고 칸에 무기 배지가 붙습니다.'),
          t('한 판에 장수 이름마다 한 번, 플레이어마다 따로입니다. 합성해도 각성은 그대로입니다.'),
          t('무기와 각성 스킬은 장수 정보 카드와 도감에서 볼 수 있습니다.'),
        ),
    },
    {
      title: t('진영과 시너지'),
      html:
        h(t('진영 시너지')) +
        ul(
          tt`장수마다 진영이 있습니다 (칸 왼쪽 위 깃발). 한 플레이어 필드에 같은 진영 장수가 <b>${B.synergy.from}명 이상</b>이면 <b>맵의 모든 유닛</b>이 인원수에 비례해 N%만큼 강해집니다 (${B.synergy.from}명이면 N = ${Math.round(B.synergy.from * B.synergy.perGeneral * 100)}).`,
          ...SYN.map(([k, x]) => `${flagHtml(k)}<b>${td(k)}</b> ${x}`),
          t('같은 진영 시너지를 여러 명이 켜면 가장 높은 것 하나만 적용됩니다. 켜진 시너지는 왼쪽 정보창 위에 보입니다.'),
        ) +
        h(t('진영 통일')) +
        ul(
          tt`한 진영 장수 ${Object.values(GENERALS).flat().filter((g) => g.faction === '위').length}명 중 <b>${B.realm.need}명 이상</b>이 모든 플레이어의 필드를 합쳐 함께 있으면 <b>맵의 모든 유닛</b>이 강해집니다.`,
          ...BALANCE.realm.kingdoms.map((k) => `${flagHtml(k)}<b>${td(k)} · ${td(BALANCE.realm.names[k])}</b>: ${REALM_EFFECT[k]}`),
          t('정보창에 진영별 모인 인원이 보입니다 (마우스를 올리면 없는 장수).'),
        ),
    },
    {
      title: t('이벤트와 조합'),
      html:
        ul(
          t('정해진 장수들이 <b>한 플레이어 필드</b>(4인용은 공유 통로의 자기 유닛 포함)에 모두 있으면 켜집니다. 등급은 상관없습니다.'),
          t('하나라도 합성 · 판매로 빠지면 꺼지고, 다시 모이면 또 켜집니다.'),
        ) +
        `<div class="mevents">` +
        ev(OATH_ART, t('도원결의'), '❀', ['유비', '관우', '장비'], tt`공격력 +${p100(B.oath.atk)}%`) +
        ev(GUARD_ART, t('악래와 호치'), '⚔', ['조조', '전위', '허저'], tt`공격 속도 +${p100(B.guard.speed)}%`) +
        ev(TIGER_ART, t('강동의 호랑이'), '🐯', ['손견', '손책', '손권'], tt`치명타 ${p100(B.tiger.crit)}% (피해 ${B.synergy.critMult}배)`) +
        `</div>` +
        h(t('오호대장군(五虎大將軍) 五')) +
        ul(tt`관우 · 장비 · 조운 · 마초 · 황충이 모두 있으면: 관우 공격력 +${p100(B.five.atk.guanyu)}% · 장비 치명타 +${p100(B.five.crit.zhangfei)}% · 조운 공격 속도 +${p100(B.five.speed.zhaoyun)}% · 마초 사거리 +${p100(B.five.range.machao)}% · 황충 공격 속도 +${p100(B.five.speed.huangzhong)}%`) +
        h(t('조합')) +
        ul(
          // one line per member's effect under the combo's name
          ...Object.entries(BALANCE.combos).map(([id, c]) => { const d = COMBO_DETAIL[id]; const head = `${flagHtml(c.kingdom)}<b>${td(c.name)}</b> (${comboMembers(id)})`; return Array.isArray(d) ? head + `<ul class="msub">${d.map(([m, x]) => `<li><b>${td(GEN_NAME[m] ?? m)}</b>: ${x}</li>`).join('')}</ul>` : `${head}: ${d}`; }),
          t('보스는 묶기 · 둔화 · 뒤로 걷기에 걸리지 않습니다. 장수 정보 카드에 소속 조합과 모인 인원이 보입니다.'),
        ),
    },
    {
      title: t('합성'),
      html: `<div class="mrow">${img(soldier('bow', 0), t('궁병'))}${img(soldier('bow', 0), t('궁병'))}${img(soldier('spear', 0), t('창병'))}<span class="marrow">→</span>${img(soldier('bow', 1), t('연노병'))}</div>` +
        ul(
          tt`<b>같은 등급 ${B.merge.count}명</b>을 합쳐 더 강한 유닛 하나를 만듭니다. 병사 · 장수, 병과가 달라도 됩니다.`,
          t('결과 병과는 셋 중 가장 많은 병과입니다. 셋이 모두 다르면 무작위입니다.'),
          t('<b>합성</b> 창에서 한 줄을 누르면 그 등급의 묶음이 한 번에 합성됩니다. <b>🔒 잠금</b>한 유닛은 합성되지 않습니다.'),
          t('<b>상자로 고르기</b>(마우스): 빈 곳에서 끌어 상자를 그리면 안에 든 같은 등급 유닛 3명이 골라지고 합성 창이 열립니다. <b>C</b>를 누르면 합성됩니다.'),
        ) +
        h(t('결과 등급 (재료 등급별)')) +
        ul(...odds),
    },
    {
      title: t('병과와 상성'),
      html: `<div class="mrow">${CATEGORIES.map((c) => img(soldier(c, 0), CATEGORY_KO[c])).join('')}</div><p class="mcycle">${cycle}</p>` +
        ul(
          tt`화살표 방향으로 강합니다. 바로 다음 병과에 <b>${signed(counterMultiplier('sword', 'spear'))}</b>, 두 칸 다음에 ${signed(counterMultiplier('sword', 'cavalry'))}, 반대로는 ${signed(counterMultiplier('sword', 'bow'))} / ${signed(counterMultiplier('sword', 'strategist'))}.`,
          ...CATEGORIES.map((c) => `<b>${CATEGORY_KO[c]}</b>: ${SOLDIERS[c][0]}`),
          t('다음 웨이브의 병과는 한 라운드 전에 알려 줍니다.'),
        ) +
        h(t('받는 피해 증가 (적 머리 위 보라색 표식)')) +
        ul(
          t('<b>같은 장수</b>의 효과는 겹치지 않고 가장 센 것 하나만 적용됩니다 (책략병은 모두 합쳐 하나).'),
          tt`<b>다른 장수</b>끼리는 겹칩니다: 센 순서대로 100% · ${Math.round(B.amp.falloff * 100)}% · ${Math.round(B.amp.falloff * B.amp.falloff * 100)}% … 만큼 더해집니다.`,
        ),
    },
    {
      title: t('보스'),
      html:
        ul(
          tt`보스: ${bosses}`,
          t('보스의 병과는 <b>3라운드 전</b>부터 예고되고, 보스에게 유리한 내 유닛에 붉은 테두리가 켜집니다.'),
          tt`보스에게는 상성 효과가 <b>${B.boss.counterScale}배</b>입니다: 유리 ${signed(counterMultiplier('sword', 'spear', true))}, 불리 ${signed(counterMultiplier('sword', 'strategist', true))} (최소 ${Math.round(B.boss.counterFloor * 100)}%).`,
          tt`기절 · 감속 같은 제어는 ${Math.round(B.boss.controlFactor * 100)}%만 통하고, 즉사는 통하지 않습니다.`,
        ) +
        h(t('손오공 · 치우천왕 · 염라대왕')) +
        ul(
          t('<b>손오공</b>(90) — <b>여의봉</b>: 10초마다 붉은 원으로 예고한 뒤 내려쳐, 원 안의 장수 최대 9명이 잠시 공격하지 못합니다. <b>반도 복숭아</b>: 처음 위기에 빠지면 한 번 체력을 회복합니다.'),
          t('<b>치우천왕</b>(100) — <b>병장기 안개</b>: 회색 원으로 예고한 뒤 안개가 내려앉아, 그 안의 장수 최대 9명이 몇 초 동안 공격하지 못합니다. <b>청동 형제</b>: 체력이 줄면 두 번 형제들을 부릅니다. <b>격노</b>: 위기에 빠지면 더 빨라지고 안개를 더 자주 씁니다.'),
          t('<b>염라대왕</b>(110, 최종 보스) — <b>생사부 심판</b>: 붉은 원으로 예고한 뒤 저승불이 내려앉아, 그 안의 장수 최대 9명이 몇 초 동안 공격하지 못합니다. <b>지옥의 옥졸</b>: 체력이 줄면 두 번 오니 옥졸들을 부릅니다. <b>업화</b>: 위기에 빠지면 더 빨라지고 심판을 더 자주 내립니다.'),
        ) +
        h(t('처치 보상')) +
        ul(t('보스가 쓰러지면 <b>두 팀이 각각</b> 유닛 1명을 받습니다 (새어 나가면 없음). 병영이 가득 차면 보관함에서 기다립니다.')) +
        `<table class="mtable"><tr><th></th><th>${t('정예 병사')}</th><th>${t('희귀')}</th><th>${t('전설')}</th><th>${t('고대')}</th></tr>` +
        reward('10 · 20 · 30', 10) + reward('40 · 50', 40) + reward(tt`60 ${td('추악')}`, 60) + reward(tt`70 ${td('징기스칸')}`, 70) + reward('80 · 90 · 100 · 110', 80) +
        `</table>`,
    },
    {
      title: t('강화와 되돌리기'),
      html: ul(
        tt`강화는 등급 묶음별로 팀 전체에 적용됩니다: 일반~정예 / 희귀~전설 / 고대. 한 단계마다 공격력 +${Math.round(B.upgrades.atkPerLevel[0] * 100)}%, 최대 ${B.upgrades.maxLevel}단계.`,
        tt`비용(4인용, 플레이어마다 따로): ${B.upgrades.baseCost.map((c, i) => tt`${c}원 + 단계당 ${B.upgrades.costPerLevel[i]}원`).join(' / ')}.`,
        t('<b>2인용은 공동 강화</b>: 누구든 자기 금으로 다음 단계를 사면 <b>두 사람 유닛 모두</b> 강해집니다. 강화 버튼에 단계별로 누가 샀는지 보입니다.'),
        B.upgrades.sharedPriceMult === 1 ? t('공동 강화 가격은 혼자 할 때와 같습니다.') : tt`공동 강화 가격은 위 비용의 ${(B.upgrades.sharedPriceMult).toFixed(2).replace(/0+$/, '')}배입니다.`,
        tt`↩ 버튼으로 가장 높은 단계를 되돌리면 비용의 <b>${Math.round(B.upgrades.refundRate * 100)}%</b>를 돌려받습니다. 공동 강화는 맨 위 단계를 산 사람만 되돌릴 수 있습니다.`,
        t('<b>요령</b>: 필드에 강한 유닛이 많은 묶음을 강화할수록 뽑기보다 이득입니다. 필드가 약할 때는 뽑기가 낫습니다.'),
      ),
    },
    {
      title: t('조작과 판매'),
      html: ul(
        t('<b>드래그</b>: 유닛 이동 · 배치 (병영 칸에 놓으면 보관)'),
        t('<b>클릭</b>: 유닛 선택 · 다시 클릭하면 해제. <b>우클릭</b>: 선택 해제'),
        t('<b>합성</b>: 정보 카드의 합성 버튼, <b>M</b> 키, 또는 아래 바의 합성 목록'),
        tt`<b>판매</b>: 유닛을 고르고 정보 카드의 판매 버튼이나 <b>S</b> 키 (희귀 이상은 한 번 더 확인). ${B.units.sellRefundByTier.map((c, i) => tt`${TIER_KO[i]} ${c}원`).join(' · ')}`,
        t('<b>키</b>: D 뽑기 · M 합성 · S 판매 · B 병영으로 · L 잠금 · Esc 선택 해제 · Space 일시정지'),
      ),
    },
    {
      title: t('길과 중앙 통로'),
      html:
        h(t('중앙 통로 (2인용)')) +
        ul(
          tt`두 보드 사이 통로 양쪽 칸에 팀마다 <b>${B.center.maxUnitsPerTeam}명</b>까지 세울 수 있습니다. 성으로 내려가는 적만 공격합니다.`,
          tt`중앙에 들어간 유닛은 <b>${B.center.lockSeconds}초</b> 동안 옮기거나 합성 · 판매할 수 없습니다.`,
        ) +
        h(t('4인용 길')) +
        ul(
          t('적은 맵 양옆 다리에서 들어와 자기 진영 고리를 한 바퀴 반 돈 뒤, 가운데 길을 따라 <b>가운데 고리</b>로 들어갑니다.'),
          t('위쪽 진영의 적은 시계 방향, 아래쪽 진영의 적은 반시계 방향으로 4분의 3 바퀴를 돌아 왼쪽 출구로 나가 성으로 갑니다. 보스도 같은 길입니다.'),
        ),
    },
    {
      title: t('2인 경쟁'),
      html: ul(
        t('<span class="teamA">홍군</span>과 <span class="teamB">청군</span>이 각자 자기 길과 성을 지킵니다. 두 사람에게 <b>같은 웨이브</b>가 나오고, 먼저 성이 무너지는 쪽이 집니다.'),
        tt`<b>먼저 정리한 사람이 판을 당깁니다</b>: 한 명이라도 이번 웨이브를 다 정리하면 <b>${B.rounds.advanceSeconds}초 뒤 두 사람 모두</b> 다음 웨이브가 시작됩니다.`,
        tt`라운드는 <b>${B.rounds.vsMinSeconds}초</b>가 지나야 넘어가고, 아무도 정리하지 못하면 ${B.rounds.seconds}초에 넘어갑니다.`,
        tt`한쪽 길에 끝나지 않은 웨이브가 <b>${B.rounds.vsMaxBacklog}개</b> 쌓이면, 줄어들 때까지 다음 웨이브가 나오지 않습니다 (<b>상대 정리 대기</b>).`,
        t('다음 웨이브 버튼은 없고, 항복하면 바로 패배입니다. 이긴 사람은 혼자 계속할 수 있어요.'),
      ),
    },
    {
      title: t('축성'),
      html:
        ul(
          t('세로로 긴 <b>육각형 전장</b>에서 혼자 성을 지킵니다. 적은 위쪽 <b>깃발</b>에서 한 줄로 나와, 빈 칸을 따라 가장 짧은 길로 아래쪽 <b>성</b>까지 갑니다.'),
          tt`적과 보스는 1인과 같고 체력은 1인의 <b>${B.hex.enemyHp}배</b>입니다. 첫 준비 시간은 <b>${B.rounds.prepSeconds + B.hex.prepExtra}초</b>입니다.`,
          t('기록과 랭킹은 축성만 따로 쌓입니다.'),
        ) +
        h(t('성벽')) +
        ul(
          tt`<b>성벽</b> 버튼을 켜고 빈 칸을 누르면 쌓습니다. 처음 <b>${B.hex.freeWalls}개</b>는 무료, 그다음은 하나에 <b>${B.hex.wallCost}원</b>입니다.`,
          t('성벽을 두 번 누르면 허뭅니다 (돈은 돌아오지 않음). 깃발과 성 앞 칸, 적이 있는 칸에는 쌓을 수 없습니다.'),
          t('성벽과 필드의 유닛은 모두 길을 막습니다. 적이 멀리 돌아가는 <b>미로</b>를 만들수록 오래 공격할 수 있어요.'),
        ) +
        h(t('길이 완전히 막히면')) +
        ul(
          t('적이 가장 가까운 성벽이나 유닛을 부수며 나아갑니다. 1초마다 성에 주는 피해만큼 깎습니다.'),
          tt`성벽 체력 <b>${B.hex.wallHp}</b>. 유닛 체력: ${B.hex.unitHp.map((v, i) => `${TIER_KO[i]} ${v}`).join(' · ')}`,
          t('유닛은 라운드가 시작할 때마다 체력을 모두 회복합니다. 체력이 0이 되면 성벽은 무너지고 유닛은 <b>사라집니다</b>.'),
        ),
    },
    {
      title: t('관전과 합류'),
      html: ul(
        tt`앉지 않으면 관전합니다 (최대 ${NET.maxSpectators}명). 게임 중에도 빈 자리를 누르면 바로 합류합니다.`,
        tt`${RULES.afkRounds}라운드 동안 명령이 없으면 경고 뒤 자리가 비워집니다.`,
        tt`일시정지는 한 사람당 ${NET.pausesPerGame}번, 한 번에 ${NET.pauseMaxMs / 1000}초까지입니다 (1인은 ${NET.soloPauseMaxMs / 60_000}분). 일시정지 중에는 유닛을 옮길 수 없습니다.`,
        t('게임 시작부터 앉아 끝까지 있었던 플레이어만 기록됩니다 (중간에 나가도 도달한 라운드는 기록). 중간에 빈 자리에 앉은 판은 기록되지 않습니다.'),
        t('연결이 끊겨도 30초 안에 돌아오면 그대로 기록됩니다. 랭킹에는 10게임 이상 한 플레이어만 올라갑니다.'),
      ),
    },
  ];
}

export function showManual() {
  const list = pages();
  let i = 0;
  const m = document.createElement('div');
  m.className = 'modal creditsmodal manualmodal';
  m.innerHTML = t(`<div class="win hanji"><div class="winhead wood"><b>게임 방법</b><button class="icon">✕</button></div>
    <div class="winbody"><div class="mtabs"></div><div class="mpage"></div>
    <div class="mnav"><button class="wbtn" data-d="-1">◀ 이전</button><span class="mnum"></span><button class="wbtn" data-d="1">다음 ▶</button></div></div></div>`);
  const tabs = m.querySelector<HTMLDivElement>('.mtabs')!;
  const page = m.querySelector<HTMLDivElement>('.mpage')!;
  const num = m.querySelector<HTMLSpanElement>('.mnum')!;
  const show = () => {
    if (document.documentElement.classList.contains('phonecam')) {
      // phones (landscape): one drop-down instead of the chip tabs; the page gets the rest of the height
      tabs.innerHTML = `<select class="uisel mpick" aria-label="${t('게임 방법')}">${list.map((p, k) => `<option value="${k}"${k === i ? ' selected' : ''}>${k + 1}. ${p.title}</option>`).join('')}</select>`;
      const sel = tabs.querySelector<HTMLSelectElement>('select')!;
      sel.onchange = () => ((i = Number(sel.value)), show());
    } else {
      tabs.innerHTML = list.map((p, k) => `<button class="wbtn ${k === i ? 'on' : ''}" data-k="${k}">${p.title}</button>`).join('');
      tabs.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => (b.onclick = () => ((i = Number(b.dataset.k)), show())));
    }
    page.scrollTop = 0;
    page.innerHTML = `<h2>${list[i].title}</h2>${list[i].html}`;
    num.textContent = `${i + 1} / ${list.length}`;
  };
  m.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => (b.onclick = () => ((i = (i + Number(b.dataset.d) + list.length) % list.length), show())));
  const close = () => m.remove();
  m.querySelector<HTMLButtonElement>('.icon')!.onclick = close;
  m.onclick = (e) => {
    if (e.target === m) close(); // block body: returning false would cancel clicks inside the window
  };
  document.body.append(m);
  show();
}

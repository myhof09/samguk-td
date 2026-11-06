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

function pages(): { title: string; html: string }[] {
  const B = BALANCE;
  const w = B.draw.tierWeights;
  const wt = w.reduce((a, b) => a + b, 0);
  const cycle = [...CATEGORIES, CATEGORIES[0]].map((c) => `<span class="cat cat-${c}">${CATEGORY_KO[c]}</span>`).join(' → ');
  const bosses = Object.entries(BOSS_NAME).map(([r, n]) => `${r}R ${td(n)}`).join(' · ');
  // 합성 결과 등급, per material tier (일반 … 전설): "일반 → 숙련 90% · 정예 9% · 희귀 1%"
  const odds = [0, 1, 2, 3, 4].map((t) => `${TIER_KO[t]} → ${mergeOdds(t).map((p, r) => (p > 0 ? `${TIER_KO[r]} ${pct(p)}` : '')).filter(Boolean).join(' · ')}`);
  return [
    {
      title: t('목표'),
      html: tt`<div class="mrow">${img(soldier('sword', 0), t('도부수'))}${img(soldier('bow', 0), t('궁병'))}${img(general('guanyu'), t('관우'))}</div>
        <p>적은 길을 따라 돌아 성으로 내려갑니다. 성 체력 <b>${B.castle.hp}</b>이 0이 되기 전에 <b>${B.rounds.recordClearRound}라운드</b>(보스 손오공)까지 버티면 <b>클리어</b>입니다 (기록과 랭킹의 클리어 횟수). ${B.rounds.clearRound}라운드 보스 <b>추악</b>은 시간 제한 없이 웨이브가 다 사라져야 끝나고, 그 뒤 <b>몽고군</b>이 침입합니다(61~70라운드: 50라운드대 적이 체력 ${B.mongol.hpMult}배 · 속도 ${B.mongol.speedMult}배, 기병 위주). 70라운드 보스 <b>징기스칸</b>을 물리치면 <b>몽고 격퇴</b>(기록)이고, 이어서 <b>진시황의 병마용</b>이 깨어납니다(71~80라운드: 69라운드 적이 라운드마다 체력 +5%씩, 일반 병마용은 처음 쓰러지면 1초 뒤 체력 ${Math.round(B.terracotta.revive * 100)}%의 흙인형으로 한 번 다시 일어섭니다 — <b>흙인형 = 마지막 목숨</b>). 80라운드 보스 <b>진시황</b>을 물리치면 <b>진시황 격파</b>(기록)이고, 이어서 <b>제천대성 손오공</b>의 요괴들이 몰려옵니다(81~90라운드: 화과산 원숭이병 · 소머리 요괴병 · 둔갑 요괴 · 우마왕. <b>둔갑 요괴</b>는 쓰러지면 작은 요괴 둘로 갈라집니다). 90라운드 보스 <b>손오공</b>은 <b>여의봉</b>(10초마다 장수들 머리 위에 붉은 원으로 1초 예고한 뒤 내려쳐, 원 안의 장수 최대 9명이 잠시 공격하지 못함)과 <b>반도 복숭아</b>(처음 위기에 빠지면 한 번 체력 회복)를 씁니다. 손오공을 물리치면 <b>산해경</b>의 신수들이 깨어납니다(91~100라운드: 구미호 · 삼족오 · 필방 · 상류. <b>필방</b>은 쓰러지면 불씨 둘로 흩어지고, <b>상류</b>는 상처가 계속 아뭅니다). 92 · 94 · 96 · 98라운드에는 <b>사흉</b>이 하나씩 나타납니다: <b>도철</b>(성에 들어가면 피해가 두 배), <b>혼돈</b>(느려지거나 멈추지 않음), <b>도올</b>(받는 피해가 줄어듦), <b>궁기</b>(매우 빠름). 100라운드 보스 <b>치우천왕</b>까지 물리치면 <b>완전 정복</b>입니다. 치우천왕은 <b>병장기 안개</b>(장수들 위에 회색 원으로 예고한 뒤 안개가 내려앉아, 그 안의 장수 최대 9명이 몇 초 동안 공격하지 못함), <b>청동 형제</b>(체력이 줄면 두 번, 청동 투구의 형제들을 부름), <b>격노</b>(위기에 빠지면 더 빨라지고 안개를 더 자주 씀)를 씁니다.</p>
        <p>한 라운드는 <b>${B.rounds.seconds}초</b>, <b>${B.rounds.bossEvery}라운드마다 보스</b>가 나옵니다. 후반에는 적이 빨라집니다: ${B.enemies.speedByRound.map(([f, t, k]) => tt`${f}~${t}라운드 ${k}배`).join(' · ')}. <b>2인용 · 1인</b>은 시작 금화를 ${B.duo.startGold.length}라운드에 나눠 받고(${B.duo.startGold.map((n, i) => tt`${i + 1}라운드 ${n}원`).join(' · ')}, 4인용은 처음에 ${B.team.startCoins}원), 보스를 뺀 적 체력이 ${B.duo.hpSteps.map(([f, k]) => tt`${f}라운드부터 ${k}배`).join(' · ')}, ${B.duo.speedFrom}라운드부터 모든 적 이동속도가 ${B.duo.speedMult}배 더 빨라집니다. <b>4인용 길</b>: 적은 맵 양옆 다리에서 들어와 자기 진영 고리를 한 바퀴 반 돈 뒤, 가운데 길을 따라 <b>가운데 고리</b>로 들어갑니다. 위쪽 진영의 적은 고리 위에서 들어와 시계 방향(오른쪽으로 내려가 아래를 지나 왼쪽으로)으로, 아래쪽 진영의 적은 고리 아래에서 들어와 반시계 방향으로 4분의 3 바퀴를 돌아 왼쪽 출구로 나가 성으로 갑니다. 보스도 같은 길입니다. 성에 닿은 적은 <b>한 명마다</b> 등급에 따라 성 체력을 깎습니다: 일반 ${B.castle.damageByEnemyTier.normal} · 희귀 ${B.castle.damageByEnemyTier.rare} · 정예 ${B.castle.damageByEnemyTier.elite} · 전설 ${B.castle.damageByEnemyTier.legend} · 보스 ${B.castle.damageByEnemyTier.boss} (성 체력 ${B.castle.hp}). 무리로 오는 적도 한 명 한 명이 그만큼 깎습니다 (일반 5명 = ${5 * B.castle.damageByEnemyTier.normal}). 둔갑 요괴가 갈라진 작은 요괴도 한 명마다 ${B.wukong.imp.leak}입니다.</p>` +
        `<p>${t('다음 웨이브 버튼을 누르면 다음 라운드가 바로 시작됩니다. 이번 웨이브에서 아직 나오지 않은 적은 사라지지 않고 원래 순서대로 계속 나옵니다 (웨이브가 겹침). 한 판의 적 수는 같습니다 (2인 경쟁에는 이 버튼이 없습니다).')}</p>`,
    },
    {
      title: t('자리와 팀'),
      html: tt`<p><span class="teamA">홍군</span> 1명과 <span class="teamB">청군</span> 1명, 모두 ${NET.seats}자리입니다. 각자 자기 팀의 보드, 코인, 합성을 혼자 맡고, 강화는 두 사람이 함께 씁니다(공동 강화).</p>
        <p>로비에서 빈 등불을 누르면 앉습니다. 방장(♛, 먼저 앉은 사람)이 아닌 사람은 <b>${RULES.readyMs / 1000}초 안에 출진 준비</b>를 눌러야 하고, 준비되면 방장이 출진하기를 누릅니다. 혼자서도 시작할 수 있어요.</p>
        <p>연결이 끊겨도 ${RULES.holdMs / 1000}초 동안 자리가 보관됩니다.</p>`,
    },
    {
      title: t('뽑기와 등급'),
      html: tt`<div class="mrow">${[0, 1, 2].map((t) => img(soldier('sword', t), TIER_KO[t])).join('')}${img(general('xiahoudun'), t('희귀'))}${img(general('zhangfei'), t('전설'))}${img(general('caocao'), t('고대'))}</div>
        <p>뽑기 한 번에 <b>${B.draw.cost}원</b>. <b>적을 처치하면 골드 획득</b>: 한 라운드의 적을 다 잡으면 팀마다 ${B.rounds.allowanceBase}원(4인용은 ${B.coop4.allowance}원, + 희귀 이상 적의 보상), 놓친 적의 몫은 사라집니다. 보스는 쓰러지면 두 팀 모두 그 라운드 몫을 받고, 잡은 팀이 보스 보상을 더 받습니다. 등급 확률:</p>
        <p class="mtiers">${TIER_KO.map((n, t) => `<span class="tier-${t}">${n} ${pct(w[t] / wt)}</span>`).join(' · ')}</p>
        <p>희귀부터는 고유 스킬을 가진 장수입니다 (희귀 ${GENERALS.rare.length}명 · 전설 ${GENERALS.legend.length}명 · 고대 ${GENERALS.ancient.length}명). 칸 위에 마우스를 올리면 스킬 설명이 나옵니다.</p>
        <p><b>무기 각성</b> ⚔: 희귀 · 전설 · 고대 장수는 적을 쓰러뜨릴 때(감속 · 받는 피해 증가를 거는 장수는 자기 효과가 걸린 적이 쓰러질 때도) 가끔 <b>전용 무기</b>가 깨어납니다. 한 판에 장수 이름마다 한 번이고, 플레이어마다 따로이며, 합성해도 각성은 그대로입니다. 각성한 장수는 공격력이 오르고 원래 스킬에 더해 <b>각성 스킬</b>이 하나 생깁니다. 각성한 장수는 금빛으로 빛나고 칸 오른쪽 아래에 무기 배지가 붙습니다. 무기와 각성 스킬은 장수 정보 카드와 장수 도감에서 볼 수 있고, 한 번 각성시킨 장수는 도감에 무기 그림이 열립니다.</p>
        <p><b>진영 시너지</b>: 장수는 ${flagHtml('위')}위(魏) · ${flagHtml('촉')}촉(蜀) · ${flagHtml('오')}오(吳) · ${flagHtml('군웅')}군웅(群雄) · ${flagHtml('조선')}조선(朝鮮) · ${flagHtml('일본')}일본(日本) 중 한 진영입니다(장수 칸 왼쪽 위의 깃발). 한 플레이어 필드에 같은 진영 장수가 <b>${B.synergy.from}명 이상</b> 모이면 <b>맵의 모든 유닛</b>(두 플레이어 모두, 병사 포함)이 인원수만큼 강해집니다: 촉 공격력 +N% · 위 공격 속도 +N% · 오 스킬 쿨다운·발동률 +N% · 군웅 N% 확률로 치명타 ${B.synergy.critMult}배 · 조선 사거리 +N% · 일본 희귀 이상 적에게 주는 피해 +N% (N = 인원수, ${B.synergy.from}명이면 ${Math.round(B.synergy.from * B.synergy.perGeneral * 100)}). 여러 사람이 같은 진영 시너지를 켜면 <b>가장 높은 것 하나만</b> 적용됩니다(다른 진영끼리는 함께 적용). 켜진 시너지는 왼쪽 정보창 위에 진영 색 글씨(<b>○ 시너지 : … 시너지 발동중</b>)로 보이고, 켜지거나 꺼질 때 알림이 뜹니다.</p>
        <img class="mevent" src="${OATH_ART}" alt="도원결의">
        <p><b>도원결의</b> ❀: 한 플레이어 필드(4인용은 공유 통로에 둔 자기 유닛 포함)에 <b>유비 · 관우 · 장비</b>가 함께 있으면, 그 <b>세 장수만</b> 공격력이 <b>+${+(B.oath.atk * 100).toFixed(1)}%</b> 오릅니다(등급 무관). 셋 중 하나가 합성·판매로 빠지면 꺼지고, 다시 모이면 또 켜집니다. 켜져 있는 동안 세 장수 칸 오른쪽 아래에 복숭아꽃 표시가 뜹니다.</p>
        <img class="mevent" src="${GUARD_ART}" alt="">
        <p><b>악래와 호치</b> ⚔: 한 플레이어 필드(4인용은 공유 통로에 둔 자기 유닛 포함)에 <b>조조 · 전위 · 허저</b>가 함께 있으면, 그 <b>세 장수만</b> 공격 속도가 <b>+${+(B.guard.speed * 100).toFixed(1)}%</b> 오릅니다(등급 무관). 셋 중 하나가 빠지면 꺼지고, 다시 모이면 또 켜집니다. 켜져 있는 동안 세 장수 칸 오른쪽 아래에 칼 표시가 뜹니다.</p>
        <img class="mevent" src="${TIGER_ART}" alt="">
        <p><b>강동의 호랑이</b> 🐯: 한 플레이어 필드(4인용은 공유 통로에 둔 자기 유닛 포함)에 <b>손견 · 손책 · 손권</b>이 함께 있으면, 그 <b>세 장수만</b> 공격이 <b>${+(B.tiger.crit * 100).toFixed(1)}%</b> 확률로 치명타(피해 ${B.synergy.critMult}배)가 됩니다(등급 무관, 군웅 시너지의 치명타 확률과 더해짐). 셋 중 하나가 빠지면 꺼지고, 다시 모이면 또 켜집니다. 켜져 있는 동안 세 장수 칸 오른쪽 아래에 호랑이 발톱 표시가 뜹니다.</p>
        <p><b>오호대장군(五虎大將軍)</b> 五: 한 플레이어 필드(4인용은 공유 통로에 둔 자기 유닛 포함)에 <b>관우 · 장비 · 조운 · 마초 · 황충</b>이 모두 있으면, 다섯 장수가 각자 강해집니다(등급 무관): 관우 공격력 +${+(B.five.atk.guanyu * 100).toFixed(1)}% · 장비 치명타 확률 +${+(B.five.crit.zhangfei * 100).toFixed(1)}%(피해 ${B.synergy.critMult}배) · 조운 공격 속도 +${+(B.five.speed.zhaoyun * 100).toFixed(1)}% · 마초 사거리 +${+(B.five.range.machao * 100).toFixed(1)}% · 황충 공격 속도 +${+(B.five.speed.huangzhong * 100).toFixed(1)}%. 도원결의와 함께 켜질 수 있습니다. 하나라도 빠지면 꺼지고, 다시 모이면 또 켜집니다. 켜져 있는 동안 다섯 장수 칸 오른쪽 아래에 금빛 다섯 점 표시가 뜹니다.</p>
        <p><b>진영 통일</b>: 한 진영의 장수 13명 중 <b>12명 이상</b>(위 · 촉 · 오 · 군웅 · 조선 · 일본 각 13명)이 <b>모든 플레이어의 필드를 합쳐</b>(4인용은 공유 통로에 둔 유닛 포함) 동시에 있으면, <b>맵의 모든 유닛</b>(병사 포함)이 강해집니다. 한 명이라도 합성·판매로 빠지면 꺼지고, 다시 모이면 또 켜집니다. 진영 시너지·다른 이벤트와 함께 적용되고, 정보창에 진영별 모인 인원(예: 촉 11/12, 마우스를 올리면 없는 장수)이 보입니다.<br>
        ${BALANCE.realm.kingdoms.map((k) => `${flagHtml(k)}<b>${td(k)} · ${td(BALANCE.realm.names[k])}</b>: ${REALM_EFFECT[k]}`).join('<br>')}</p>
        <p><b>조합</b>: 아래 장수들이 <b>한 플레이어 필드</b>(4인용은 공유 통로에 둔 자기 유닛 포함)에 모두 있으면 켜집니다(등급 무관). 하나라도 빠지면 꺼지고, 다시 모이면 또 켜집니다. 효과는 그 자리에서만 보이고, 보스는 묶기·둔화·뒤로 걷기에 걸리지 않습니다. 장수 정보 카드에 소속 조합과 모인 인원이 보입니다(마우스를 올리면 없는 장수).<br>
        ${Object.entries(BALANCE.combos).map(([id, c]) => { const d = COMBO_DETAIL[id]; const txt = Array.isArray(d) ? d.map(([m, x]) => `${td(GEN_NAME[m] ?? m)} — ${x}`).join(' · ') : d; return `${flagHtml(c.kingdom)}<b>${td(c.name)}</b> (${comboMembers(id)}): ${txt}`; }).join('<br>')}</p>`,
    },
    {
      title: t('합성'),
      html: tt`<div class="mrow">${img(soldier('bow', 0), t('궁병'))}${img(soldier('bow', 0), t('궁병'))}${img(soldier('spear', 0), t('창병'))}<span class="marrow">→</span>${img(soldier('bow', 1), t('연노병'))}</div>
        <p><b>같은 등급 ${B.merge.count}명</b>을 합쳐 더 강한 유닛 하나를 만듭니다. 병사든 장수든, 병과가 달라도 됩니다.</p>
        <p>결과 등급 (재료 등급별): ${odds.join('<br>')}<br>결과 병과는 셋 중 가장 많은 병과이고, 셋이 모두 다르면 셋 중 하나가 무작위로 정해집니다.</p>
        <p><b>합성</b> 버튼의 창에서 한 줄을 누르면 그 등급의 모든 묶음이 한 번에 합성됩니다. <b>🔒 잠금</b>한 유닛은 합성되지 않습니다.</p>`,
    },
    {
      title: t('병과와 상성'),
      html: tt`<div class="mrow">${CATEGORIES.map((c) => img(soldier(c, 0), CATEGORY_KO[c])).join('')}</div>
        <p class="mcycle">${cycle}</p>
        <p>화살표 방향으로 강합니다. 바로 다음 병과에게 <b>${signed(counterMultiplier('sword', 'spear'))}</b>, 두 칸 다음에게 ${signed(counterMultiplier('sword', 'cavalry'))}, 반대로는 ${signed(counterMultiplier('sword', 'bow'))} / ${signed(counterMultiplier('sword', 'strategist'))}.</p>
        <p>병과마다 특징도 다릅니다: ${CATEGORIES.map((c) => `${CATEGORY_KO[c]}(${SOLDIERS[c][0]})`).join(' · ')}. 다음 웨이브의 병과는 한 라운드 전에 알려 줍니다.</p>
        <p><b>받는 피해 증가</b> (적 머리 위 보라색 표식): <b>같은 장수</b>의 효과는 겹치지 않고 가장 센 것 하나만 적용됩니다 (그 장수의 스킬 · 각성 스킬 · 조합 효과도 하나로 칩니다. 책략병은 모두 합쳐 하나). <b>다른 장수</b>끼리는 겹치며, 센 순서대로 첫째는 100%, 둘째는 ${Math.round(B.amp.falloff * 100)}%, 셋째는 ${Math.round(B.amp.falloff * B.amp.falloff * 100)}%만 더해집니다 (그다음도 절반씩). 효과마다 남은 시간은 따로 흐릅니다.</p>`,
    },
    {
      title: t('보스'),
      html: tt`<p>보스: ${bosses}.</p>
        <p>보스의 병과는 <b>3라운드 전</b>부터 예고됩니다 ("3라운드 뒤 보스 → 2라운드 뒤 → 다음 보스"). 그때부터 보스에게 유리한 내 유닛에 붉은 테두리가 켜집니다.</p>
        <p>보스에게는 상성 효과가 <b>${B.boss.counterScale}배</b>입니다: 유리 ${signed(counterMultiplier('sword', 'spear', true))}, 불리 ${signed(counterMultiplier('sword', 'strategist', true))} (최소 ${Math.round(B.boss.counterFloor * 100)}%). 기절·감속 같은 제어는 ${Math.round(B.boss.controlFactor * 100)}%만 통하고 즉사는 통하지 않습니다.</p>
        <p><b>보스 처치 보상</b>: 보스가 쓰러지면 <b>두 팀이 각각</b> 유닛 1명을 받습니다 (새어 나가면 없음). 병영이 가득 차면 보상 보관함에서 기다렸다가 빈 칸이 생기면 들어옵니다.</p>
        <p>10·20·30라운드: 정예 병사 ${B.bossReward[10][2]}% · 희귀 장수 ${B.bossReward[10][3]}% · 전설 장수 ${B.bossReward[10][4]}%<br>40·50라운드: 정예 병사 ${B.bossReward[40][2]}% · 희귀 장수 ${B.bossReward[40][3]}% · 전설 장수 ${B.bossReward[40][4]}% · 고대 장수 ${B.bossReward[40][5]}%<br>60라운드(추악): 정예 병사 ${B.bossReward[60][2]}% · 희귀 장수 ${B.bossReward[60][3]}% · 전설 장수 ${B.bossReward[60][4]}% · 고대 장수 ${B.bossReward[60][5]}%<br>70라운드(징기스칸): 정예 병사 ${B.bossReward[70][2]}% · 희귀 장수 ${B.bossReward[70][3]}% · 전설 장수 ${B.bossReward[70][4]}% · 고대 장수 ${B.bossReward[70][5]}%<br>80라운드(진시황) · 90라운드(손오공) · 100라운드(치우천왕): 정예 병사 ${B.bossReward[80][2]}% · 희귀 장수 ${B.bossReward[80][3]}% · 전설 장수 ${B.bossReward[80][4]}% · 고대 장수 ${B.bossReward[80][5]}% (100라운드는 완전 정복, 게임 종료)</p>`,
    },
    {
      title: t('강화와 되돌리기'),
      html: tt`<p>강화는 등급 묶음별로 팀 전체에 적용됩니다: 일반~정예 / 희귀~전설 / 고대. 한 단계마다 공격력 +${Math.round(B.upgrades.atkPerLevel[0] * 100)}%, 최대 ${B.upgrades.maxLevel}단계.</p>
        <p>비용(4인용, 플레이어마다 따로): ${B.upgrades.baseCost.map((c, i) => tt`${c}원 + 단계당 ${B.upgrades.costPerLevel[i]}원`).join(' / ')}.</p>
        <p><b>2인용은 공동 강화</b>입니다: 세 묶음이 두 사람 것이라, 누구든 <b>자기 금으로</b> 다음 단계를 사면 <b>두 사람 유닛 모두</b> 강해집니다. ${B.upgrades.sharedPriceMult === 1 ? t('가격은 혼자 할 때와 똑같습니다 (위 비용 그대로).') : tt`가격은 위 비용의 ${(B.upgrades.sharedPriceMult).toFixed(2).replace(/0+$/, '')}배(${B.upgrades.baseCost.map((c, i) => tt`${Math.round(c * B.upgrades.sharedPriceMult)}원 + 단계당 약 ${(B.upgrades.costPerLevel[i] * B.upgrades.sharedPriceMult).toFixed(1)}원`).join(' / ')}, 원 단위 반올림)입니다.`} 강화 버튼에 단계별로 누가 샀는지(예: Lv3 · 홍군 2 / 청군 1)가 보이고, 상대가 사면 알림이 뜹니다.</p>
        <p><b>요령</b>: 한 단계는 그 묶음 <b>기본 공격력의 ${Math.round(B.upgrades.atkPerLevel[0] * 100)}%</b>를 더하므로, 필드에 강한 유닛이 많은 묶음(보통 고대나 희귀~전설)을 강화할수록 같은 돈으로 뽑기보다 강해집니다. 필드가 약할 때는 뽑기가 낫습니다.</p>
        <p>↩ 버튼으로 가장 높은 단계를 되돌리면 그 단계 비용의 <b>${Math.round(B.upgrades.refundRate * 100)}%</b>를 돌려받습니다 (팀 전체 유닛이 약해집니다). 2인용 공동 강화는 <b>맨 위 단계를 산 사람만</b> 되돌릴 수 있고, 돈도 그 사람에게 돌아갑니다.</p>`,
    },
    {
      title: t('조작과 판매'),
      html: tt`<p><b>드래그</b>: 유닛 이동·배치 (병영 칸에 놓으면 보관). <b>클릭</b>: 유닛 선택 (다시 클릭하면 선택 해제). 합성은 정보 카드의 <b>합성</b> 버튼이나 <b>M</b>, 또는 아래 바의 합성 목록으로. <b>우클릭</b>: 선택 해제.</p>
        <p><b>판매</b>는 유닛을 고른 뒤 정보 카드의 <b>판매</b> 버튼이나 <b>S</b> 키로만 합니다 (우클릭·길게 누르기로는 팔리지 않습니다). 희귀 이상 장수는 한 번 더 확인합니다. 판매 금액: ${B.units.sellRefundByTier.map((c, i) => tt`${TIER_KO[i]} ${c}원`).join(' · ')}.</p>
        <p>키: D 뽑기 · M 합성 · S 판매 · B 병영으로 · L 잠금 · Esc 선택 해제 · Space 일시정지</p>`,
    },
    {
      title: t('중앙 통로'),
      html: tt`<p>두 보드 사이 통로 양쪽 칸에 팀마다 <b>${B.center.maxUnitsPerTeam}명</b>까지 세울 수 있습니다. 성으로 내려가는 적만 공격합니다.</p>
        <p>중앙에 들어간 유닛은 <b>${B.center.lockSeconds}초</b> 동안 옮기거나 합성·판매할 수 없습니다.</p>`,
    },
    {
      title: t('2인 경쟁'),
      html: tt`<p><span class="teamA">홍군</span>과 <span class="teamB">청군</span>이 각자 자기 길과 성을 지킵니다. 두 사람에게 <b>같은 웨이브</b>가 나오고, 먼저 성이 무너지는 쪽이 집니다. 이긴 사람은 혼자 계속할 수 있어요.</p>
        <p><b>먼저 정리한 사람이 판을 당깁니다</b>: 둘 중 한 명이라도 이번 웨이브를 다 정리하면(모두 처치하거나 성에 닿아 사라지면) <b>${B.rounds.advanceSeconds}초 뒤 두 사람 모두</b> 다음 웨이브가 시작됩니다. 늦은 쪽은 남은 적과 싸우면서 새 웨이브를 맞습니다. 위쪽 <b>남은 적</b>에 두 사람의 이번 웨이브 남은 적 수가 보입니다.</p>
        <p>라운드는 시작하고 <b>${B.rounds.vsMinSeconds}초</b>가 지나야 넘어가고, 아무도 정리하지 못하면 ${B.rounds.seconds}초에 넘어갑니다. 한쪽 길에 끝나지 않은 웨이브가 <b>${B.rounds.vsMaxBacklog}개</b> 쌓이면 하나로 줄 때까지 다음 웨이브가 나오지 않습니다 (<b>상대 정리 대기</b>).</p>
        <p>경쟁에는 다음 웨이브 버튼이 없고, 항복하면 바로 패배입니다.</p>`,
    },
    {
      title: t('관전과 합류'),
      html: tt`<p>앉지 않으면 관전합니다 (최대 ${NET.maxSpectators}명). 게임 중에도 빈 자리를 누르면 바로 합류합니다.</p>
        <p>${RULES.afkRounds}라운드 동안 명령이 없으면 경고 뒤 자리가 비워집니다. 일시정지는 한 사람당 ${NET.pausesPerGame}번, 한 번에 ${NET.pauseMaxMs / 1000}초까지입니다 (1인은 ${NET.soloPauseMaxMs / 60_000}분). 일시정지 중에는 유닛을 옮길 수 없습니다.</p>
        <p>게임 시작(1라운드)부터 앉아 있었고 끝날 때까지 자리에 있었던 플레이어만, 1라운드 이상 진행된 게임이 모두 기록지에 남습니다 (중간에 나가도 도달한 라운드가 기록돼요). 랭킹에는 10게임 이상 한 플레이어만 올라갑니다. 중간에 빈 자리에 앉은 판은 함께 플레이할 수 있지만 기록되지 않습니다. 연결이 끊겨도 30초 안에 돌아오면 처음부터 앉은 것으로 그대로 기록됩니다.</p>`,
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
    tabs.innerHTML = list.map((p, k) => `<button class="wbtn ${k === i ? 'on' : ''}" data-k="${k}">${p.title}</button>`).join('');
    tabs.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((b) => (b.onclick = () => ((i = Number(b.dataset.k)), show())));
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

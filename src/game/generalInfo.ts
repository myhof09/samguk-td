// Generated from docs/generals.md (id, name, Korean skill line). Client-only text for the hover tooltip; numbers
// come from config/balance.ts so the text follows balance changes.

import { BALANCE } from '../../config/balance';

const K = BALANCE.skills;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export const GENERAL_INFO: Record<string, { id: string; skill: string }> = {
  조조: { id: 'caocao', skill: `간웅의 호령 (${K.caocao.cooldown}초마다): 같은 구역의 아군 전원 공격 속도 +${pct(K.caocao.haste)}, ${K.caocao.seconds}초` },
  관우: { id: 'guanyu', skill: `청룡언월도 (${K.guanyu.every}번째 공격마다): 앞쪽 부채꼴 범위의 적 전부에게 ${K.guanyu.mult}배 피해` },
  여포: { id: 'lubu', skill: `천하무쌍 (상시 + ${K.lubu.cooldown}초마다): 일반 공격이 적 ${K.lubu.targets}명을 동시에 공격, 발동 시 길을 따라 돌진해 ${K.lubu.chargeMult}배 피해` },
  주유: { id: 'zhouyu', skill: `적벽 화공 (${K.zhouyu.cooldown}초마다): 길 한 구간에 불화살 일제 사격 (${K.zhouyu.mult}배 피해), ${K.zhouyu.burnSeconds}초 동안 불타는 땅` },
  제갈량: { id: 'zhugeliang', skill: `팔진도 (${K.zhugeliang.cooldown}초마다): 넓은 범위의 적 전부를 ${K.zhugeliang.seconds}초 동안 얼림` },
  유비: { id: 'liubei', skill: `인덕 (상시): 주변 아군 피해량 +${pct(K.liubei.allyDamage)}` },
  장료: { id: 'zhangliao', skill: `소요진 돌격 (상시): 라운드 시작 후 ${K.zhangliao.seconds}초 동안 피해 ${K.zhangliao.mult}배, 공격한 적을 느리게 함` },
  장비: { id: 'zhangfei', skill: `장판교 일갈 (${K.zhangfei.cooldown}초마다): 범위 안의 적을 ${K.zhangfei.seconds}초 기절` },
  손책: { id: 'sunce', skill: `소패왕 (${pct(K.sunce.chance)} 확률): 치명타 화살, ${K.sunce.mult}배 피해` },
  조운: { id: 'zhaoyun', skill: '단기돌파 (상시): 공격이 일직선의 적 전부를 관통' },
  마초: { id: 'machao', skill: `서량 철기 (상시): 정예·전설·보스 적에게 피해 ${K.machao.mult}배` },
  사마의: { id: 'simayi', skill: `응시낭고 (${K.simayi.cooldown}초마다): 범위의 적에게 표식, 표식 대상은 ${K.simayi.seconds}초 동안 모든 피해 +${pct(K.simayi.vuln)}` },
  육손: { id: 'luxun', skill: `이릉 화계 (${pct(K.luxun.chance)} 확률): 화상이 주변 적에게 옮겨 붙음 (최대 ${K.luxun.chain}명 연쇄)` },
  하후돈: { id: 'xiahoudun', skill: `발시담목 (상시): 체력 ${pct(K.xiahoudun.below)} 미만의 적을 즉시 처치 (보스 제외)` },
  허저: { id: 'xuchu', skill: `호치 (상시): 공격은 ${K.xuchu.cooldownMult}배 느리지만 한 방이 ${K.xuchu.mult}배, 적을 조금 밀쳐냄` },
  위연: { id: 'weiyan', skill: `자오곡 기습 (상시): 체력이 가장 많은 적을 노림, 희귀 이상 적에게 피해 +${pct(K.weiyan.mult - 1)}` },
  감녕: { id: 'ganning', skill: `금범적 (${pct(K.ganning.chance)} 확률): 적을 ${K.ganning.seconds}초 기절` },
  전위: { id: 'dianwei', skill: '쌍극 (상시): 모든 공격이 2번 적중' },
  장합: { id: 'zhanghe', skill: `교병 (상시): 같은 적을 연속 공격할 때마다 피해 +${pct(K.zhanghe.perStack)} (최대 ${K.zhanghe.maxStacks}번)` },
  서황: { id: 'xuhuang', skill: `장구직입 (${pct(K.xuhuang.chance)} 확률): 방어 파괴, 대상이 ${K.xuhuang.seconds}초 동안 받는 피해 +${pct(K.xuhuang.vuln)}` },
  하후연: { id: 'xiahouyuan', skill: '신속 (상시): 매우 빠른 공격 속도' },
  황충: { id: 'huangzhong', skill: `백보천양 (${pct(K.huangzhong.chance)} 확률): 먼 거리 저격 치명타, ${K.huangzhong.mult}배 피해` },
  태사자: { id: 'taishici', skill: `신궁 (상시): 화살이 갈라져 적 ${K.taishici.extra}명을 추가로 맞힘 (${pct(K.taishici.mult)} 피해)` },
  안량: { id: 'yanliang', skill: `하북 맹장 (상시): 각 적에게 주는 첫 공격 피해 ${K.yanliang.mult}배` },
  공손찬: { id: 'gongsunzan', skill: `백마의종 (${K.gongsunzan.cooldown}초마다): 백마 기병 환영이 길을 따라 달려 적에게 ${K.gongsunzan.mult}배 피해` },
  손견: { id: 'sunjian', skill: `강동의 호랑이 (상시): 적을 처치할 때마다 팀 코인 +${K.sunjian.coins}` },
  여몽: { id: 'lumeng', skill: `괄목상대 (상시): 살아남은 라운드마다 피해 +${pct(K.lumeng.perRound)} (최대 +${pct(K.lumeng.max)})` },
  노숙: { id: 'lusu', skill: `군량 지원 (상시): 라운드가 끝날 때 팀에 코인 +${K.lusu.coins}` },
  곽가: { id: 'guojia', skill: `십승십패 (오라): 범위 안 적의 이동 속도 -${pct(K.guojia.slow)}, 다음 웨이브의 정확한 적 수를 미리 보여 줌` },
};

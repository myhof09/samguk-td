// 신화 (2026-11-19): the grade above 고대. 4 copies of the SAME ancient general a player owns (field + barracks;
// padlocked / center-locked ones only as the one that stays) merge into ONE mythic general at once, by themselves (the
// copy that stays: an awakened one, one on the field), the other 3 are used up. The mythic keeps its name (조합 / 진영 count it as that general), its
// own ancient skill and awakening (the highest of the 4) and the best 일기토 item of the 4, and gains a mythic skill
// on top (the rule-bending ones below). Its base attack x MYTH.atk[id]: the mythic's whole value (base + own skill +
// mythic skill) about 3.5 ancients, measured by scripts/mythic-bal.ts. Old logs (lv < 3) play without it (s.mr unset).

export const MYTH = {
  need: 4, // copies of one ancient to one mythic
  pickSeconds: 8, // 제갈량's pick-1-of-3: then the first by itself
  duelHp: 2200, // 일기토 HP (고대 1600)
  sellMult: 4, // a sale gives back this many ancients' refund
  range: 1.3, // attack range x (one mythic covers the road the 4 ancients did)
  // base attack x per general (unitAttack): the mythics whose mythic skill is worth more get less (tuned)
  atk: {
    caocao: 5.9, guanyu: 2.43, lubu: 3.86, xiangyu: 3.69, zhouyu: 1.49, zhugeliang: 7.5,
    yisunsin: 3.97, nobunaga: 3.99, kenshin: 3.34, dengai: 5.86, lukang: 3.98, gwanggaeto: 2.4,
  } as Record<string, number>,
  // the default pick (ties after awakening and field): this order, strongest mythic first
  rank: ['guanyu', 'lubu', 'xiangyu', 'caocao', 'zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga', 'kenshin', 'gwanggaeto', 'dengai', 'lukang'],
  // 1 조조 천하통일: every `every` s for `sec` s every general on his player's field counts as 위 (진영 시너지) and the 위
  //   진영 통일 is on (co-op: the whole map's, as the 진영 통일 always is)
  caocao: { every: 20, sec: 10 },
  // 2 관우 오관참육장: a round in which he kills an elite / legend / boss enemy opens the next gate; 5 rounds in a row ->
  //   a level (max `levels`): his awakening on (if it was not) and damage + atk per level; a round without -> back to 0
  guanyu: { gates: 5, levels: 3, atk: 0.25 },
  // 3 여포 배신: at each round start he steals the skill of the strongest general next to him (within `r` tiles) for the
  //   round: its active skill on his own timer, its passive on every `every`-th attack (an extra strike, x mult)
  lubu: { r: 1.6, every: 3, mult: 1 },
  // 4 항우 파부침주: in the first `window` s of a round his player may burn the round's gold (kills and the boss pay
  //   nothing to that player this round): he goes berserk for the round, damage + atk, attacks + haste
  xiangyu: { window: 10, atk: 1.6, haste: 0.6 },
  // 5 주유 적벽 연소: his hits set enemies burning (dps x his hit, `sec` s); a burning enemy that dies sets everyone within
  //   `r` tiles burning with its fire x spread, + perNear for each enemy around (max nearMax; at most cap x his own fire);
  //   bosses burn x boss
  zhouyu: { dps: 0.2, sec: 4, r: 1.5, spread: 0.85, perNear: 0.08, nearMax: 0.8, boss: 0.5, cap: 3 },
  // 6 제갈량 천기누설: `charges` draws become "pick 1 of 3" (the 3 rolled at the draw; pickSeconds, default the highest
  //   tier); new charges every `every` rounds he is mythic
  zhugeliang: { charges: 3, every: 10, options: 3, freezeCd: 4 }, // freezeCd: his own freeze every 4 s (the ancient's 12: the 4 copies' casts in one)
  // 7 이순신 판옥선 포대: every empty cell of his player's zone fires a cannon every `every` s at the nearest enemy within
  //   `range` tiles: x mult of his hit
  yisunsin: { every: 2, range: 3, mult: 0.16 },
  // 8 오다 노부나가 삼단 철포: every `every` s for `sec` s he and the two generals nearest him (within `r` tiles) fire in
  //   turn, one shot every `gap` ticks, with no attack cooldown
  nobunaga: { every: 18, sec: 4, r: 1.6, gap: 2 },
  // 9 우에스기 겐신 의: he aims only at the strongest enemy in range (max HP); damage x (1 + perHp x (its max HP / the
  //   median max HP of the enemies around - 1)), at most cap (a boss: bossCap)
  kenshin: { perHp: 0.25, cap: 2.5, bossCap: 0.6 },
  // 10 등애 적진 잠입: he fights from the enemies' entrance (his range from there) and strikes each enemy the moment it
  //   appears there, x mult of his hit (a boss: x boss)
  dengai: { mult: 1.6, boss: 0.5 },
  // 11 육항 양육지교: enemies he hit drop medicine when they die: every `per` of them heal his castle 1 (at most `max` a
  //   round, never over full)
  lukang: { per: 10, max: 3 },
  // 12 광개토대왕 비문: each round he spends on the field carves a line: damage + perLine for good (at most maxLines
  //   lines count); every `blast`-th line a blast on every enemy on the map, x mult of his hit (a boss: x boss)
  gwanggaeto: { perLine: 0.025, maxLines: 30, blast: 10, mult: 10, boss: 0.25 },
} as const;

export const MYTH_IDS = ['caocao', 'guanyu', 'lubu', 'xiangyu', 'zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga', 'kenshin', 'dengai', 'lukang', 'gwanggaeto'] as const;

/** The mythic skill's name and its effect (Korean; the catalogs translate). */
export const MYTH_SKILL: Record<string, { name: string; text: string }> = {
  caocao: { name: '천하통일', text: '20초마다 10초 동안 필드의 모든 장수가 위나라가 되어 위 진영 통일이 발동해요' },
  guanyu: { name: '오관참육장', text: '라운드마다 정예 이상 적을 처치하면 관문을 하나 넘어요. 5라운드 연속이면 영구 각성 강화 (최대 3단계), 놓치면 처음부터' },
  lubu: { name: '배신', text: '라운드가 시작될 때 옆 장수 한 명의 스킬을 빼앗아 그 라운드 동안 자기 것처럼 써요' },
  xiangyu: { name: '파부침주', text: '라운드 시작 10초 안에 그 라운드의 금을 포기하면 그 라운드 동안 폭주해요 (피해와 공격 속도 크게 증가)' },
  zhouyu: { name: '적벽 연소', text: '공격한 적에게 불을 붙여요. 불붙은 적이 죽으면 주변 적에게 불이 옮겨붙고, 적이 몰려 있을수록 더 세져요' },
  zhugeliang: { name: '천기누설', text: '다음 뽑기 3번은 세 장수 중 하나를 골라요 (10라운드마다 다시 3번). 빙결이 4초마다 나가요' },
  yisunsin: { name: '판옥선 포대', text: '내 구역의 빈 칸마다 판옥선 포대가 생겨 가까운 적을 쏴요' },
  nobunaga: { name: '삼단 철포', text: '18초마다 4초 동안 옆의 두 장수와 번갈아 쉬지 않고 사격해요' },
  kenshin: { name: '의(義)', text: '사거리 안에서 가장 강한 적만 노려요. 적의 체력이 높을수록 피해가 커져요' },
  dengai: { name: '적진 잠입', text: '적이 나오는 입구에서 싸우며, 적이 나타나는 순간 기습해요' },
  lukang: { name: '양육지교', text: '공격한 적이 죽으면 약을 떨어뜨려 성을 조금 회복해요 (라운드당 최대 3)' },
  gwanggaeto: { name: '비문', text: '필드에서 라운드를 버틸 때마다 비석에 한 줄씩 새겨 영구히 강해져요. 10줄마다 맵 전체에 큰 폭발' },
};

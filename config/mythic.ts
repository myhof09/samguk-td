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
    caocao: 10.58, guanyu: 2.9, lubu: 1.5, xiangyu: 3.62, zhouyu: 1.58, zhugeliang: 5.24,
    yisunsin: 2.51, nobunaga: 3.84, kenshin: 5.17, dengai: 9.5, lukang: 1.72, gwanggaeto: 2.4, sejong: 11.87,
  } as Record<string, number>,
  // the default pick (ties after awakening and field): this order, strongest mythic first
  rank: ['guanyu', 'lubu', 'xiangyu', 'caocao', 'zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga', 'kenshin', 'gwanggaeto', 'dengai', 'lukang'],
  // 1 조조 천하통일: every `every` s for `sec` s every general on his player's field counts as 위 (진영 시너지) and the 위
  //   진영 통일 is on (co-op: the whole map's, as the 진영 통일 always is)
  caocao: { every: 20, sec: 10 },
  // 2 관우 오관참육장: a round in which he kills an elite / legend / boss enemy opens the next gate; 5 rounds in a row ->
  //   a level (max `levels`): his awakening on (if it was not) and damage + atk per level; a round without -> back to 0
  guanyu: { gates: 5, levels: 3, atk: 0.25 },
  // 3 여포 적토마 질주: he does not stand on his cell: he rides up and down his road (his zone's stretch of it, `lap` s
  //   one way) and his attacks hit every enemy within his range of where he is
  lubu: { lap: 6, follow: 3, chase: 1.5 }, // (신화 v2: with `follow` or fewer enemies on his stretch he stops riding
  //   up and down and rides after the strongest of them, at `chase` x his riding speed)
  // 4 항우 역발산: every `every` s he lifts the strongest enemy in range (max HP, never a boss) and hurls it `throw` tiles
  //   back up the road; where it lands, every enemy within `r` tiles x mult of his hit (a boss in range instead: x bossMult)
  xiangyu: { every: 6, throw: 4, r: 1.2, mult: 2.5, bossMult: 4 },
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
  // 11 육항 양육지교: an enemy he hit that dies bursts: `pct` of its own max HP to every enemy within `r` tiles (a boss
  //   there: x boss; a burst can set off the next marked one), at most `cap` x his own hit on each (2026-12-03: waves
  //   stacked with 다음 웨이브 piled up past round 140 let 25 kills chain through any HP - one game 372조 at 209; in
  //   normal rounds 50 / 80 / 110 the burst was at most 0.63 x his hit, so the cap never binds there)
  lukang: { pct: 0.07, r: 1.5, boss: 0.5, cap: 1 },
  // 12 광개토대왕 영토 확장: his road in front of him is his land: `start` tiles each way from the spot nearest him, + 1 tile
  //   for every round he ends on the field (at most `max`); enemies on it are slowed `slow` and take + amp damage from
  //   everyone (a boss: the control rule / half the amp)
  gwanggaeto: { start: 2, max: 10, slow: 0.25, amp: 0.3 }, // (rule v5 and older logs only: 영토 확장)
  // 12 광개토대왕 광개토대왕릉비 (rule v5, 2026-11-21; replaces 영토 확장): a gauge fills from kills in his zone (normal
  //   perKill, elite / legend perElite, boss perBoss) and perSec while enemies are on his road; full (need), at least
  //   minGap s after the last, it fires at the densest cluster on his road (an elite / boss in reach counts extra): `warn` s
  //   of a growing shadow, then the stele lands - impact x his hit within r tiles (falls off to `fall` at the edge), a
  //   `stun` s knock-up on normal enemies - and stands `block` s as a roadblock (normal enemies behind it held back and
  //   taking + blockAmp from everyone), then crumbles: crumble x his hit within crumbleR. Bosses / legends / the
  //   unstoppable: not held, not stunned, the impact full (x bossMult). 축성: no roadblock (the hex field has no road).
  stele: { need: 100, perKill: 1.2, perElite: 6, perBoss: 15, perSec: 2.2, minGap: 18, warn: 0.9, r: 1.7, impact: 18, fall: 0.45, stun: 0.8, block: 6, /* (2026-12-04: 4 -> 6 s) */ blockAmp: 0.1, crumbleR: 1.6, crumble: 10, bossMult: 2.4 },
  lukang5: 0.05, // 육항 양육지교 from rule v5 (older logs: lukang.pct 0.07)
  // 13 세종대왕 훈민정음 (신화 v2, 2026-11-21; a mythic-only general: the 90 / 100 round boss's reward at `reward.chance`,
  //   never drawn or merged): every `every` s, `letters` hangul letters fall one every `gap` ticks on the enemies of his
  //   zone's road (in turn), each x mult of his hit and + amp damage taken for ampSec s
  sejong: { every: 14, letters: 28, gap: 2, mult: 1.3, amp: 0.15, ampSec: 4, reward: { rounds: [90, 100], chance: 0.02 } },
} as const;

export const MYTH_IDS = ['caocao', 'guanyu', 'lubu', 'xiangyu', 'zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga', 'kenshin', 'dengai', 'lukang', 'gwanggaeto', 'sejong'] as const;

/** Mythic-only generals (an ancient tier def, never in the draw / merge pool; they come mythic, from a boss reward). */
export const MYTH_ONLY = [{ id: 'sejong', name: '세종대왕', short: '세종', category: 'strategist' as const, faction: '조선' }];

/** The mythic skill's name and its effect (Korean; the catalogs translate). */
export const MYTH_SKILL: Record<string, { name: string; text: string }> = {
  caocao: { name: '천하통일', text: '20초마다 10초 동안 필드의 모든 장수가 위나라가 되어 위 진영 통일이 발동해요' },
  guanyu: { name: '오관참육장', text: '라운드마다 정예 이상 적을 처치하면 관문을 하나 넘어요. 5라운드 연속이면 영구 각성 강화 (최대 3단계), 놓치면 처음부터' },
  lubu: { name: '적토마 질주', text: '칸에 서 있지 않고 적토마를 타고 자기 길을 왕복으로 달리며, 주변의 적을 모두 베어요. 길에 적이 몇 명 남지 않으면 가장 강한 적을 쫓아가요' },
  xiangyu: { name: '역발산', text: '6초마다 가장 강한 적을 들어 길 뒤쪽으로 4칸 던져요. 떨어진 자리의 적도 피해를 입어요 (보스는 던지지 못하고 큰 피해)' },
  zhouyu: { name: '적벽 연소', text: '공격한 적에게 불을 붙여요. 불붙은 적이 죽으면 주변 적에게 불이 옮겨붙고, 적이 몰려 있을수록 더 세져요' },
  zhugeliang: { name: '천기누설', text: '다음 뽑기 3번은 세 장수 중 하나를 골라요 (10라운드마다 다시 3번). 빙결이 4초마다 나가요' },
  yisunsin: { name: '판옥선 포대', text: '내 구역의 빈 칸마다 판옥선 포대가 생겨 가까운 적을 쏴요' },
  nobunaga: { name: '삼단 철포', text: '18초마다 4초 동안 옆의 두 장수와 번갈아 쉬지 않고 사격해요' },
  kenshin: { name: '의(義)', text: '사거리 안에서 가장 강한 적만 노려요. 적의 체력이 높을수록 피해가 커져요' },
  dengai: { name: '적진 잠입', text: '적이 나오는 입구에서 싸우며, 적이 나타나는 순간 기습해요' },
  lukang: { name: '양육지교', text: '육항이 공격한 적이 죽으면 그 적 최대 체력의 5%가 주변 적에게 터져요 (한 마리에 육항의 공격 한 번 피해까지). 연쇄로 이어질 수 있어요' },
  sejong: { name: '훈민정음', text: '14초마다 하늘에서 한글 28자가 쏟아져 내 구역 길의 적들을 연달아 때려요. 맞은 적은 잠시 받는 피해가 늘어나요 (90·100라운드 보스 보상으로만 합류)' },
  gwanggaeto: { name: '광개토대왕릉비', text: '적을 처치할수록 게이지가 차고, 가득 차면 적이 가장 많이 모인 길에 거대한 비석이 떨어져요. 충격파로 큰 피해를 주고, 비석이 잠시 길을 막아 뒤에 몰린 적이 더 큰 피해를 받아요. 무너질 때 한 번 더 터져요 (보스는 막지 못하고 큰 피해)' },
};

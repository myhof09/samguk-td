// 일기토 (1인 only, 2026-11-17): a rare event from round 21 on. The whole game pauses, the player sends N field generals
// to the left half of the right-hand board, and they fight a swarm / a champion / a mix there (an auto-battler inside
// the sim: src/sim/duel.ts). Enemy power = N average generals of that round (measured: scripts/duel-bal.ts), never
// scaled to the player's picks.
import type { Category } from './balance';

export type DuelKind = 'swarm' | 'champ' | 'mix';
export type ChampSkill = 'cleave' | 'slam' | 'charge' | 'volley' | 'hex';

export const DUEL = {
  from: 21, // the first round a duel can come in
  chance: 0.01, // per normal round (never a boss round)
  delay: 3, // s into the round
  sizeW: [20, 20, 25, 20, 15], // 1v1 .. 5v5 (capped by the generals on the field)
  kindW: { swarm: 40, champ: 30, mix: 30 } as Record<DuelKind, number>,
  placeSeconds: 15, // then it starts by itself (the missing picks filled by a fixed rule)
  walk: 3, // tiles / s walking to the arena and back (at least)
  walkMax: 2.5, // s: faster when the way is longer
  fightSeconds: 20, // longer = lost
  stunSeconds: 10, // a lost duel: the generals cannot attack for this long after they are back
  // the arena (tiles): the right-hand board and its ring of road (GEOVS zone 1); the player's cells are its left half
  sep: 0.55, // units closer than this push apart
  retarget: 0.5, // s between target choices (or when the target is down)
  taunt: 1.5, // enemies see a front-row general this much closer
  knock: 0.15, // tiles a basic hit pushes an enemy back
  champKnock: 0.4, // tiles a champion's skill pushes a general back
  kite: 1.2, // a ranged general steps back from an enemy closer than this
  // attack range in the arena (melee: walk up to it)
  range: { sword: 1.1, spear: 1.3, cavalry: 1.2, bow: 3.5, strategist: 3.0 } as Record<Category, number>,
  melee: { sword: true, spear: true, cavalry: true, bow: false, strategist: false } as Record<Category, boolean>,
  speed: { general: 2.0, cavalry: 2.6, soldier: 1.6, champ: 1.8 }, // tiles / s
  hp: [0, 0, 0, 900, 1200, 1600] as number[], // a general's duel HP by unit tier (rare / legend / ancient)
  // the enemy side, per duel general (N): swarm soldiers, mix guards (+ one champion)
  swarm: 6,
  guards: 2,
  // enemy power: total HP = N x avgDps(round) x hpSec x hp[kind]; total DPS = N x avgHp x atk[kind] / atkSec
  hpSec: 12,
  atkSec: 14,
  k: {
    hp: { swarm: 1, champ: 1, mix: 1 } as Record<DuelKind, number>,
    atk: { swarm: 1, champ: 1, mix: 1 } as Record<DuelKind, number>,
  },
  // per kind and size (1v1 .. 5v5), tuned by scripts/duel-bal.ts tune: the enemy side's HP (win time ~12 s) and
  // damage (random picks win ~65%)
  hpN: { swarm: [1.572, 1.532, 1.769, 1.882, 2.025], champ: [1.438, 1.336, 1.375, 1.408, 1.472], mix: [1.251, 1.181, 1.308, 1.442, 1.528] } as Record<DuelKind, number[]>,
  atkN: { swarm: [0.621, 0.937, 1.082, 2.069, 2.165], champ: [0.02, 0.53, 0.641, 1.41, 1.225], mix: [0.082, 0.755, 0.799, 1.462, 1.533] } as Record<DuelKind, number[]>,
  // per kind and size: how strongly the category counters work inside the duel (both ways): 1 + (m - 1) x k; tuned so
  // bad matchups (the wrong categories against the whole enemy side, by HP) win ~30% (2026-11-17; several champions
  // of different categories since then)
  counterK: { swarm: [1.367, 1.336, 1.304, 1.078, 1.249], champ: [1.053, 1.73, 1.976, 1.716, 2.253], mix: [1.623, 1.851, 1.988, 1.431, 1.567] } as Record<DuelKind, number[]>,
  // per round bracket (21-30 .. 101-109): the enemy side's power (HP and damage), tuned the same way
  bK: [0.911, 0.927, 0.877, 0.979, 0.917, 0.697, 0.885, 0.782, 0.839] as number[],
  mixChampShare: 0.6, // a mix: the champion's share of the enemy HP (the guards share the rest)
  // a general's mean duel DPS (one target, nothing hitting back) per round bracket (21-30 .. 101-109), measured by
  // scripts/duel-bal.ts on the field of real bot games
  avgDps: [450425, 547791, 573974, 596226, 730734, 873184, 698862, 963107, 994820] as number[],
  avgHp: 1242,
  champ: { windup: 0.7, recover: 0.6, every: 3.5, r: 1.4, len: 3, n: 3, mult: 2.5 }, // skill timing (s) and size (tiles)
  pairBonus: 0.3, // a famous pair: that general's damage +30% in the duel
} as const;

/** A round's duel bracket (0 = 21-30 .. 8 = 101-109). */
export const duelBracket = (round: number): number => Math.max(0, Math.min(8, Math.floor((round - 21) / 10)));

export interface Champion {
  id: string;
  name: string;
  han: string;
  theme: number; // BALANCE.factions index (the round's enemy faction)
  category: Category;
  skill: ChampSkill;
  pair?: string[]; // player generals (names) with a famous story against them: special line + DUEL.pairBonus
}

const C = (id: string, name: string, han: string, theme: number, category: Category, skill: ChampSkill, pair?: string[]): Champion => ({ id, name, han, theme, category, skill, ...(pair ? { pair } : {}) });

// 5 per enemy faction; none of them a player general or an existing enemy / boss
export const CHAMPIONS: Champion[] = [
  // 0 황건적
  C('zhangbao', '장보', '張寶', 0, 'strategist', 'hex', ['유비']),
  C('zhangliang', '장량', '張梁', 0, 'spear', 'cleave', ['장비']),
  C('chengyuanzhi', '정원지', '程遠志', 0, 'sword', 'cleave', ['관우']),
  C('guanhai', '관해', '管亥', 0, 'sword', 'slam', ['태사자']),
  C('peiyuanshao', '배원소', '裴元紹', 0, 'spear', 'charge', ['조운']),
  // 1 동탁군
  C('lijue', '이각', '李傕', 1, 'cavalry', 'charge', ['여포']),
  C('guosi', '곽사', '郭汜', 1, 'cavalry', 'cleave', ['여포']),
  C('xurong', '서영', '徐榮', 1, 'bow', 'volley', ['조조']),
  C('liru', '이유', '李儒', 1, 'strategist', 'hex'),
  C('niufu', '우보', '牛輔', 1, 'sword', 'slam'),
  // 2 원소군
  C('quyi', '국의', '麴義', 2, 'bow', 'volley', ['공손찬']),
  C('gaolan', '고람', '高覽', 2, 'spear', 'cleave', ['장합']),
  C('chunyuqiong', '순우경', '淳于瓊', 2, 'sword', 'slam', ['조조']),
  C('shenpei', '심배', '審配', 2, 'strategist', 'hex'),
  C('jushou', '저수', '沮授', 2, 'strategist', 'volley'),
  // 3 남만
  C('zhurong', '축융부인', '祝融夫人', 3, 'bow', 'volley', ['마대']),
  C('wutugu', '올돌골', '兀突骨', 3, 'spear', 'slam', ['위연']),
  C('dailai', '대래동주', '帶來洞主', 3, 'sword', 'cleave'),
  C('mengyou', '맹우', '孟優', 3, 'cavalry', 'charge'),
  C('mulu', '목록대왕', '木鹿大王', 3, 'strategist', 'hex', ['제갈량']),
  // 4 오환
  C('tadun', '답돈', '蹋頓', 4, 'cavalry', 'charge', ['장료']),
  C('kebineng', '가비능', '軻比能', 4, 'bow', 'volley'),
  C('louban', '누반', '樓班', 4, 'cavalry', 'cleave'),
  C('nanlou', '난루', '難樓', 4, 'spear', 'slam'),
  C('supuyan', '소복연', '蘇僕延', 4, 'sword', 'charge'),
  // 5 몽고군
  C('subutai', '수부타이', '速不台', 5, 'cavalry', 'charge'),
  C('jebe', '제베', '哲別', 5, 'bow', 'volley'),
  C('muqali', '무칼리', '木華黎', 5, 'spear', 'cleave'),
  C('naghachu', '나하추', '納哈出', 5, 'cavalry', 'slam', ['이성계']),
  C('batu', '바투', '拔都', 5, 'sword', 'charge'),
  // 6 병마용
  C('zhanghan', '장한', '章邯', 6, 'spear', 'cleave', ['항우']),
  C('mengtian', '몽염', '蒙恬', 6, 'cavalry', 'charge'),
  C('baiqi', '백기', '白起', 6, 'sword', 'slam'),
  C('wangjian', '왕전', '王翦', 6, 'strategist', 'hex'),
  C('lixin', '이신', '李信', 6, 'bow', 'volley'),
  // 7 제천대성
  C('honghaier', '홍해아', '紅孩兒', 7, 'strategist', 'hex'),
  C('jinjiao', '금각대왕', '金角大王', 7, 'sword', 'slam'),
  C('yinjiao', '은각대왕', '銀角大王', 7, 'spear', 'cleave'),
  C('huangfeng', '황풍대왕', '黃風大王', 7, 'strategist', 'volley'),
  C('baigu', '백골부인', '白骨夫人', 7, 'bow', 'volley'),
  // 8 산해경
  C('xingtian', '형천', '刑天', 8, 'sword', 'cleave'),
  C('kuafu', '과보', '夸父', 8, 'spear', 'charge'),
  C('gonggong', '공공', '共工', 8, 'strategist', 'slam'),
  C('yinglong', '응룡', '應龍', 8, 'cavalry', 'charge'),
  C('jiuying', '구영', '九嬰', 8, 'bow', 'volley'),
  // 9 백귀야행
  C('tamamo', '다마모노마에', '玉藻前', 9, 'strategist', 'hex'),
  C('ibaraki', '이바라키도지', '茨木童子', 9, 'sword', 'cleave'),
  C('nurarihyon', '누라리횬', 'ぬらりひょん', 9, 'strategist', 'volley'),
  C('gashadokuro', '가샤도쿠로', '餓者髑髏', 9, 'spear', 'slam'),
  C('yamauba', '야마우바', '山姥', 9, 'cavalry', 'charge'),
];

export const championsOf = (theme: number): Champion[] => CHAMPIONS.filter((c) => c.theme === theme);
export const championById = (id: string): Champion | undefined => CHAMPIONS.find((c) => c.id === id);

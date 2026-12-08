// Every tunable number of the game lives here. The sim reads only this file
// for numbers; the renderer reads it only for colors/sizes it needs.

export const CATEGORIES = ['sword', 'spear', 'cavalry', 'bow', 'strategist'] as const;
export type Category = (typeof CATEGORIES)[number];

// Unit tiers, index = tier number.
export const TIERS = ['normal', 'skilled', 'elite', 'rare', 'legend', 'ancient'] as const;
export type Tier = (typeof TIERS)[number];
export const FIRST_GENERAL_TIER = 3; // rare

export const ENEMY_TIERS = ['normal', 'rare', 'elite', 'legend', 'boss'] as const;
export type EnemyTier = (typeof ENEMY_TIERS)[number];

export interface GeneralDef {
  id: string; // docs/generals.md id = key into BALANCE.skills and the sprite file name
  name: string;
  short: string; // 1-2 letter label
  category: Category;
  faction?: string; // 위 / 촉 / 오 / 군웅 / 조선 / 일본 (BALANCE.synergy); badge color LOOK.generalFaction
}

export const BALANCE = {
  ticksPerSecond: 20,

  map: {
    gridW: 7,
    gridH: 5,
    zoneGap: 3, // columns between the loops: center cells | corridor | center cells
    corridorExtraRows: 3, // the corridor continues this many rows below the loops; castle in the last row
  },

  // 축성 (1인, its own room mode): a tall hex field; enemies come in single file from the flag at the top centre and
  // find their way through the open hexes to the castle at the bottom centre. Walls and units on the field block them;
  // with no open way left they attack the nearest blocking wall or unit.
  hex: {
    cols: 9,
    rows: 11, // (cells stay under CENTER_BASE 100: cell ids from 100 up are the 2-player map's shared cells)
    wallHp: 60,
    wallCost: 2, // gold per wall after the free ones
    freeWalls: 10,
    // a unit on the field can be hit (HP by tier: normal .. ancient); it heals in full at every round start, and dies at 0
    unitHp: [40, 60, 90, 150, 250, 400],
    // a blocked enemy's damage per second to the wall / unit it attacks = its castle damage (castle.damageByEnemyTier
    // or its own leak) x atkMult
    atkMult: 1,
    // every enemy's HP x this (the same enemies as 1인; the user's call, 2026-11-08: 0.28 / 0.5 too easy, then 1, 0.9, now 0.8 for an easier game)
    enemyHp: 0.8,
    prepExtra: 55, // seconds of prep on top of rounds.prepSeconds (time to lay the first walls: 1 minute in all)
  },

  castle: {
    hp: 100,
    // every enemy that reaches the castle deals its tier's full amount (clumps are not split: 5 normals = 10).
    // 2026-10-30: every non-boss x2 (was 1 / 2 / 2 / 4); bosses unchanged
    damageByEnemyTier: { normal: 2, rare: 4, elite: 4, legend: 8, boss: 60 } as Record<EnemyTier, number>,
  },

  // Bosses resist control and cannot be executed (applies to every current and future effect).
  boss: {
    controlFactor: 0.3, // stop / freeze / stun / slow: duration AND strength x0.3
    executeImmune: true,
    // counters against a boss: the effect of BALANCE.counter is this many times stronger (+60% -> +120%,
    // -40% -> -80%), never below counterFloor of the damage
    counterScale: 2,
    counterFloor: 0.1,
  },

  center: {
    maxUnitsPerTeam: 3, // shared center cells along the corridor
    lockSeconds: 60, // after moving in, the unit cannot be moved out, merged or sold
  },

  team: {
    startCoins: 25,
    barracksSlots: 9,
  },

  draw: {
    cost: 5,
    // weights per unit tier (normal, skilled, elite, rare, legend, ancient), in percent
    tierWeights: [40, 30, 20, 8, 1.5, 0.5],
  },

  merge: {
    count: 3,
    // weights for tier gain 0, +1, +2, +3, in percent, by the materials' tier (일반, 숙련; 정예 and up: the last row);
    // past 고대 counts as 고대
    tierGainByTier: [
      [0, 90, 9, 1],
      [0, 90, 9, 1],
      [0, 90, 9, 1],
    ] as number[][], // (2026-10-28: no "same tier" result any more; that share moved to +1)
    keepCategory: true, // false = result category fully random
    // any 3 units of the SAME TIER merge, soldiers and generals, whatever their category; the result's category is
    // the most common one among the 3 (all different: one of them, a seeded roll). 합성 panel row: every set of one
    // tier at once (merge order, padlocked / center-locked units left out); manual merge: the same rule.
  },

  // Counter multiplier by cycle distance (target index - attacker index) mod 5.
  counter: [1.0, 1.6, 1.25, 0.8, 0.6],

  units: {
    // single-target DPS of a ratio-1.0 unit (bow) per tier; damage per hit =
    // attackByTier * dpsRatio * cooldown * categoryMult (then upgrades, skills, counters)
    attackByTier: [1000, 3000, 9000, 27000, 81000, 324000],
    sellRefundByTier: [1, 2, 3, 8, 20, 50],
    // 2026-10-27: tiers 일반..전설 attack 1.14x faster and DPS x1.30 (each hit's damage corrects the cooldown's
    // rounding to whole ticks, so DPS is exactly x1.30); 고대: hits x0.80, speed unchanged; then 고대 hits x1.10 (0.88);
    // then 영웅 (rare) and 전설 (legend) generals' hits x0.80 (1.04), speed unchanged
    tierSpeed: [1.14, 1.14, 1.14, 1.14, 1.14, 1],
    tierDps: [1.3, 1.3, 1.3, 1.04, 1.04, 0.88],
    // Roles (cooldown s, range tiles). melee = road-side cells only.
    byCategory: {
      sword: { cooldown: 0.6, range: 1.5, melee: true, dpsRatio: 1.5 }, // fast hits, top single-target DPS
      spear: { cooldown: 1.2, range: 1.8, melee: true, dpsRatio: 1.35, pierce: 2 }, // slow hits that pierce 2 enemies
      cavalry: { cooldown: 0.4, range: 2.5, melee: false, dpsRatio: 1.2 }, // medium range, very fast attacks
      bow: { cooldown: 1.0, range: 3.8, melee: false, dpsRatio: 1.0 }, // longest range, medium DPS
      strategist: { cooldown: 1.5, range: 3.0, melee: false, dpsRatio: 0.6, splash: 0.9, slow: 0.3 }, // area + slow (+받는 피해 증가: units.armorDownByTier)
    } as Record<Category, { cooldown: number; range: number; melee: boolean; dpsRatio: number; pierce?: number; splash?: number; slow?: number }>,
    // Per-category damage multiplier, set by `npm run tune-categories` (balance tests in the simulator).
    categoryMult: { sword: 1.9, spear: 0.8, cavalry: 0.72, bow: 1.4, strategist: 0.6 } as Record<Category, number>,
    pierceGap: 1.2, // spear: extra targets must be within this many tiles of the main target
    strategistSlowTicks: 30,
    // strategist hits make the enemy take more damage for a while, from elite tier up
    armorDownByTier: [0, 0, 0.1, 0.15, 0.2, 0.25],
    armorDownTicks: 60,
  },

  // Generals' skills (docs/generals.md). Starting values, not tuned. Seconds / tiles; chance = per hit.
  // Unspecified in the doc (my starting values): 장료 slow, 육손 chance/burn, 허저 numbers, 서황 chance,
  // 하후연 speed, 태사자 split damage, 공손찬 damage/reach, 노숙 coins, 여포 charge damage/reach, 주유 damage/burn.
  skills: {
    caocao: { cooldown: 12, haste: 0.37, seconds: 5 }, // allies in his zone attack `haste` faster
    guanyu: { every: 3, mult: 1.6, reach: 0.5 }, // every 3rd hit: 90-degree cone, range + reach
    lubu: { targets: 3, cooldown: 10, chargeMult: 6, chargeRange: 3.5 },
    // 항우 (2026-10-28): 역발산기개세 = every hit sweeps ALL enemies in his range in the 90-degree cone toward the target
    // (instead of a spear's 2), x mult each; 파부침주 = +lowCastle x (1 - castle HP share) (full castle +0, empty +lowCastle)
    xiangyu: { mult: 1.3, lowCastle: 0.4 },
    zhouyu: { cooldown: 15, mult: 2.3, radius: 0.9, step: 1.0, burnSeconds: 4, burnDps: 0.5 }, // 3 bursts along the road
    zhugeliang: { cooldown: 12, radius: 2.5, seconds: 2.5 }, // freeze (2026-10-29: cooldown 11 -> 5; 2026-11-15: 5 -> 12)
    // 천자총통 every `cooldown` s: an iron ball on the densest group in range (splash); every chargeEvery-th shot also
    // 거북선 돌격: the ship rams down the road (enemies within chargeRange) and pushes them back
    yisunsin: { cooldown: 4, cannonMult: 2.1, cannonRadius: 0.9, chargeEvery: 3, chargeMult: 3, chargeRange: 3, knockback: 0.4 },
    liubei: { allyDamage: 0.15 }, // 8 neighbours
    zhangliao: { seconds: 5, mult: 1.5, slow: 0.3, slowSeconds: 1.5 }, // first seconds of each round
    zhangfei: { cooldown: 12, seconds: 1.5 }, // stun in his attack range
    sunce: { chance: 0.45, mult: 3.5 },
    zhaoyun: { width: 0.45 }, // pierce: everything within this distance of the line through the target
    machao: { mult: 9 }, // vs elite, legend, boss (2026-10-29: 3 -> 9, generals balance pass)
    simayi: { cooldown: 10, radius: 1.8, vuln: 0.25, seconds: 6 },
    luxun: { chance: 0.25, chain: 4, jump: 1.5, burnSeconds: 3, burnDps: 0.4 },
    xiahoudun: { below: 0.09 }, // execute (not bosses)
    xuchu: { cooldownMult: 2, mult: 2.5, knockback: 0.3 },
    weiyan: { mult: 1.8 }, // targets the highest HP, x mult vs rare and above (2026-10-29: 1.05 -> 1.8)
    ganning: { chance: 0.1, seconds: 0.5 }, // stun
    dianwei: { hits: 2, second: 0.4 }, // every attack hits twice; the second hit deals this share
    zhanghe: { perStack: 0.4, maxStacks: 3 },
    xuhuang: { chance: 0.8, vuln: 0.2, seconds: 4 }, // 2026-10-29: chance 0.25 -> 0.8 (vuln = 받는 피해 증가, also 고순 / 강유's: unchanged)
    xiahouyuan: { speed: 1.2 },
    huangzhong: { chance: 0.85, mult: 3, range: 2 },
    taishici: { extra: 2, mult: 0.85 },
    yanliang: { mult: 6 }, // first hit on each enemy
    gongsunzan: { cooldown: 7, mult: 5, range: 4 },
    sunjian: { coins: 1, maxPerRound: 3 }, // per enemy (a clump shares it like its kill coins); at most maxPerRound a round per team (2 손견: still 3)
    lumeng: { perRound: 0.06, max: 1.8 },
    lusu: { coins: 1 }, // per round end while on the field
    guojia: { slow: 0.25 }, // aura in his range; next-wave preview with exact counts
    // ---- 2026-10-27: 22 more generals, tuned so each is within +-15% of its tier average against a dummy wave
    // (scripts/dummy-tiers.ts at 20000 and 200000 HP, averaged; only the cells each general may stand on)
    jiangwei: { cooldown: 6, mult: 8, len: 3.5, width: 0.45, breakSeconds: 3 }, // 강유: line thrust + 받는 피해 증가 (xuhuang.vuln)
    sunquan: { bowBonus: 0.15, mult: 1.7 }, // 2026-10-29: mult 1.2 -> 1.7; 손권: every bow ally in his zone hits harder (him too)
    jiaxu: { cooldown: 10, radius: 1.8, seconds: 5, burnDps: 0.5, mult: 1.8 }, // 가후: poison cloud (mark + poison)
    pangde: { base: 1.8, max: 0.5 }, // 2026-10-29: base 1.2 -> 1.8; 방덕: + base, + up to max as the castle loses HP
    caoren: { slow: 0.3, seconds: 1, mult: 1.4 }, // 조인: every hit slows
    xunyu: { haste: 0.12, mult: 3.6 }, // 순욱: 8 neighbours attack faster
    pangtong: { link: 3, share: 0.5, jump: 2, base: 1.5 }, // 방통: hits spread to linked enemies
    madai: { seconds: 0.5, mult: 2.8 }, // 2026-10-29: mult 2.1 -> 2.8; 마대: first hit on each enemy stuns
    yanyan: { range: 1.5, mult: 1.4 }, // 엄안: longer range
    fazheng: { cooldown: 8, radius: 1.5, mult: 4, armor: 0.3, seconds: 5, base: 1.5 }, // 법정: burst + 받는 피해 증가 (armor = its size)
    zhoutai: { guard: 0.5, mult: 0.8 }, // 주태: enemies he hit deal half castle damage (not bosses)
    huanggai: { burnSeconds: 3, burnDps: 0.15, base: 0.85 }, // 2026-10-29: base 0.6 -> 0.85; 황개: every hit sets the target on fire
    lingtong: { mult: 1.3 }, // 능통: no counter penalty
    sunshangxiang: { every: 4, extra: 3, mult: 1.2 }, // 2026-10-29: mult 0.4 -> 1.2; 손상향: every 4th shot also hits 3 more enemies
    huaxiong: { perKill: 0.03, max: 0.3, base: 1.05 }, // 2026-10-29: base 0.8 -> 1.05; 화웅: + per kill this round
    gaoshun: { pierce: 2, breakSeconds: 1.5, mult: 1.0 }, // 고순: 함진영 pierce + 받는 피해 증가 (xuhuang.vuln)
    zhangxiu: { below: 0.6, mult: 1.6, base: 1.4 }, // 장수: vs wounded enemies
    wenchou: { radius: 1.0, mult: 0.8, base: 2.45 }, // 2026-10-29: base 2.1 -> 2.45; 문추: a kill bursts around the fallen enemy
    mateng: { chance: 0.5, base: 1.9 }, // 2026-10-29: base 1.6 -> 1.9; 마등: a second full hit
    zhangren: { mult: 2.2, base: 1.2 }, // 장임: vs strategist enemies
    huangzu: { mult: 1.8, base: 1.5 }, // 황조: vs cavalry enemies
    chengong: { splash: 1.6, mult: 1.35 }, // 진궁: wider splash
  },

  // 무기 각성 (2026-10-30; docs/awakening-skills.md, the weapons and skills in config/weapons.ts): a rare / legend /
  // ancient general's killing blow on a gold-paying enemy (not a split child) rolls `chance` (per general, its own RNG
  // stream); support generals (every strategist: supportStrategist s; `support`: s) also roll when an enemy dies
  // while their hit's mark lasts (once per enemy per general). Once per game per general name per player (merges keep
  // it), no pity. Awakened: attack x (1 + atk) and the awakened skill on top of the old one. `chance` = 0.65 / 3 / (target
  // rounds x that general's real rolls per round on the field), target 40 / 55 / 100 rounds (영웅 / 전설 / 고대), x 0.65
  // (a whole 90-round game: 3-5 awakenings per player); 2026-10-30: every value / 3 (the 4-decimal ones of bd19b62); rolls per round counted in the
  // real sim by scripts/awaken-kills.ts (40 smart-bot games; fewer than 100 rounds seen: the tier's).
  awaken: {
    atk: { rare: 0.3, legend: 0.25, ancient: 0.25 },
    supportStrategist: 3,
    support: { caoren: 1, xuhuang: 4, gaoshun: 1.5, jiangwei: 3, zhangliao: 1.5 },
    chance: { '하후돈': 0.001033, '허저': 0.002033, '위연': 0.003267, '감녕': 0.002667, '전위': 0.001633, '장합': 0.0048, '서황': 0.000633, '하후연': 0.001567, '황충': 0.001033, '태사자': 0.0013, '안량': 0.001833, '공손찬': 0.0015, '손견': 0.001033, '여몽': 0.000367, '노숙': 0.0005, '곽가': 0.000533, '방덕': 0.0049, '조인': 0.001167, '순욱': 0.000367, '방통': 0.000633, '마대': 0.001733, '엄안': 0.002, '법정': 0.0005, '주태': 0.004233, '황개': 0.0012, '능통': 0.001633, '손상향': 0.000967, '화웅': 0.002167, '고순': 0.000833, '장수': 0.001467, '문추': 0.0024, '마등': 0.002267, '장임': 0.001633, '황조': 0.001167, '진궁': 0.001033, '유비': 0.000633, '장료': 0.0004, '장비': 0.000733, '손책': 0.0007, '조운': 0.001, '마초': 0.001233, '사마의': 0.0003, '육손': 0.000333, '강유': 0.0002, '손권': 0.000733, '가후': 0.000267, '조조': 0.000367, '관우': 0.000167, '여포': 0.000167, '항우': 0.0001, '주유': 0.000233, '제갈량': 0.000167, '이순신': 0.0002, '오다 노부나가': 0.000508, '우에스기 겐신': 0.000367, '이성계': 0.0007, '권율': 0.000633, '곽재우': 0.000165, '다케다 신겐': 0.001752, '혼다 다다카쓰': 0.0005, '사나다 유키무라': 0.000877, '모리 모토나리': 0.0003, '도쿠가와 이에야스': 0.0003, '김시민': 0.000663, '이억기': 0.0013, '변이중': 0.0013, '김덕령': 0.000823, '정운': 0.002406, '사명대사': 0.002694, '정기룡': 0.0018, '류성룡': 0.0005, '이장손': 0.000288, '핫토리 한조': 0.0015, '야마가타 마사카게': 0.0018, '이이 나오마사': 0.0018, '사이카 마고이치': 0.0013, '시바타 가쓰이에': 0.002438, '야마모토 간스케': 0.000266, '등애': 0.000133, '육항': 0.000314, '광개토대왕': 0.000167, '종회': 0.000555, '조비': 0.001328, '악진': 0.001328, '정봉': 0.000555, '서성': 0.000577, '원술': 0.000555, '초선': 0.000555, '유표': 0.001328, '화타': 0.000277, '을지문덕': 0.000277, '강감찬': 0.001328, '서서': 0.000499, '왕평': 0.001922, '황월영': 0.001294, '관평': 0.002107, '정보': 0.001922, '계백': 0.002133, '마에다 도시이에': 0.001922, '다테 마사무네': 0.002107, '미야모토 무사시': 0.002133, '아케치 미쓰히데': 0.001294 } as Record<string, number>,
  },

  // 진영 시너지: N generals of one kingdom on a player's field (N >= from, units not names) -> EVERY unit on the map
  // (both players, soldiers too) gets the kingdom's bonus, N x perGeneral (2026-11-15: 2% each, 5 -> 10%, 9 -> 18%); two players' bonuses of
  // one kingdom add up. All four are worth about +N% damage:
  //   촉 공격력 +N% · 위 공격 속도 +N% · 오 스킬 쿨다운 N% 빠름 + 확률 스킬 발동률 x(1+N%) · 군웅 N% 확률로 치명타 x2
  //   조선 사거리 +N% · 일본 희귀 이상 적에게 주는 피해 +N%
  synergy: {
    from: 3,
    perGeneral: 0.02, // (0.01 until 2026-11-15)
    kingdoms: ['위', '촉', '오', '군웅', '조선', '일본'],
    anyKingdom: [] as string[], // (이순신 was +1 in every kingdom until 2026-11-01: now 조선 only)
    // 조선 사거리 +N% · 일본 정예 이상 적에게 피해 +N% (rare / elite / legend / boss enemies)
    effect: { 촉: 'atk', 위: 'speed', 오: 'skill', 군웅: 'crit', 조선: 'range', 일본: 'hunt' } as Record<string, 'atk' | 'speed' | 'skill' | 'crit' | 'range' | 'hunt'>,
    critMult: 2,
  },

  upgrades: {
    // tier groups: 0 = normal/skilled/elite, 1 = rare/legend, 2 = ancient
    groupOfTier: [0, 0, 0, 1, 1, 2],
    // income is ~6-10 coins a round: levels stay affordable (a level of the main line is worth about a draw per coin
    // or more through the mid levels; was 10/20/40 + 6/12/24 per level, which only the first level paid back)
    baseCost: [5, 10, 20],
    costPerLevel: [2, 4, 8],
    atkPerLevel: [0.4, 0.4, 0.4],
    maxLevel: 20,
    refundRate: 0.8, // refund of the highest level: this share of what it cost, rounded down
    // 2-player games: the three lines are the team's (both players' units get every level); either player buys the
    // next level with their own gold at this x the price above (rounded to a whole coin); only the buyer of the top
    // level may refund it (the coins back to them). One level per line per tick (no double buy). 4-player: per player.
    sharedPriceMult: 1, // the same price as alone (was 5 / 3, then briefly 1.1)
  },

  rounds: {
    // 70 rounds: surviving round 60 (추악) is a CLEAR (records as before), then the 몽고군 invade (61-70); the
    // round-70 boss 징기스칸 defeated = 완전 정복
    total: 110, // 61-70 몽고군, 71-80 진시황의 병마용, 81-90 제천대성 손오공, 91-100 산해경, 101-110 백귀야행 (110 염라대왕: 완전 정복)
    clearRound: 60, // the sim's round-60 rule (추악: no time limit, the wave must be gone); not the CLEAR any more
    // CLEAR (records, rankings, the result screen; 2026-11-01): round 90 survived (손오공's round over, round 91 reached)
    recordClearRound: 90,
    seconds: 40,
    prepSeconds: 5, // before round 1
    bossEvery: 10,
    // the round's income per team (no flat payment): spread over that side's enemies of the round as kill coins
    // (hundredths, exact), so killing everything earns the same as the old flat allowance
    allowanceBase: 5,
    allowancePerRound: 0,
    advanceSeconds: 3, // a cleared wave: the next round starts this long after the last enemy is gone
    // 2인 경쟁: the next round starts (for both) advanceSeconds after EITHER player cleared their current wave, but
    // never earlier than vsMinSeconds into the round; while a player has vsMaxBacklog or more unfinished waves on
    // their road, no round starts (the timer included) until they are down to one
    vsMinSeconds: 15,
    vsMaxBacklog: 2,
    flatAllowanceRounds: 5, // rounds 1-5: the round's income is paid at round start (an early leak must not snowball)
    // enemies per side per normal round = base + perRound * (round - 1)
    enemiesBase: 10,
    enemiesPerRound: 0.25,
    spawnIntervalSeconds: 1.0, // one clump per interval
    // WAVE_DENSITY: enemies per base enemy, by round (index 0 = round 1; the last value holds for later rounds).
    // A base enemy becomes a clump of this many (rounded over the wave); its HP and kill coins are split between
    // them (castle damage is not: each enemy deals castle.damageByEnemyTier). Boss rounds: one boss.
    waveDensity: [1, 1, 1, 1, 3, 3.4, 3.8, 4.2, 4.6, 5],
    clumpGapTicks: 2, // ticks between the enemies of one clump
    mainCategoryShare: 0.75, // rest of the wave is random category
    // per-enemy chance of rarer tier: base + perRound * (round - 1)
    tierChance: {
      rare: { base: 0.03, perRound: 0.006, fromRound: 3 },
      elite: { base: 0.02, perRound: 0.005, fromRound: 12 },
      legend: { base: 0.01, perRound: 0.003, fromRound: 25 },
    },
  },

  enemies: {
    // 2026-10-30 difficulty: every enemy's HP (every tier, bosses too; co-op, 4-player and 2인 경쟁 alike) x the band's
    // multiplier, on top of everything below: [first round, multiplier], the last one that applies (rounds 1-29 x1;
    // 80 x1.1 too, so 81 is not weaker than 79; 81-90 (제천대성, 손오공 included) x1.1 x1.2 = x1.32). The 몽고군 / 병마용 /
    // 제천대성 rounds built from earlier rounds use those rounds' HP WITHOUT the band, so each band applies once.
    // (2026-11-02: rounds 60+ x1.1 more, 90+ x1.2 more than before: 60-69 x1.243, 70-80 x1.21, 81-89 x1.452, 90+ x1.584)
    hpBand: [[30, 1.1], [40, 1.0], [50, 1.1], [60, 1.243], [70, 1.21], [81, 1.452], [90, 1.584]] as [number, number][],
    // 2026-10-30 (later): every enemy of every round and mode x hpAll, on top of everything (applied once, like the band)
    hpAll: 1.05,
    // 2026-11-01: on top of hpAll (applied once, every round and mode): non-boss enemies x hpNormal, bosses x hpBoss
    hpNormal: 1.1,
    hpBoss: 1.15,
    // 2026-11-03: from round `from` on (every mode), on top of everything (applied once): non-boss enemies x normal,
    // bosses x boss (사흉 mini-bosses count as bosses, as with hpBoss)
    lateHp: { from: 31, normal: 1.1, boss: 1.15 },
    // 난이도 쉬움 (2026-11-01): every enemy's HP x easyHp (every tier and mode, bosses too); 어려움 = x1. Only 어려움 games
    // count for the rankings
    easyHp: 0.7,
    // hp = baseHp * (1 + linear*(r-1) + quad*(r-1)^2) * tierHp * hpMult
    baseHp: 10000,
    // single difficulty: overall enemy HP multiplier, set by `npm run tune` (greedy bot clear rate ~5%, hell level)
    hpMult: 3.0,
    hpLinear: 1.8,
    hpQuad: -0.016,
    // per-round HP shaping on top of the formula: [round, multiplier] points, linear in between (balance pass:
    // keeps the share of games lost per round even)
    // rounds 1-19 (2026-10-27): HP grows smoothly, 3.62 + 22.62 * ((r-2)/17)^1.2 in formula units, below the old
    // curve (whose wall was rounds 6-10) and meeting it at round 19; the round-10 boss eased by the same ratio
    hpCurve: [[1, 1], [2, 1.3], [3, 0.965], [4, 0.856], [5, 0.811], [6, 0.792], [7, 0.787], [8, 0.788], [9, 0.794], [10, 0.283], [11, 0.814], [12, 0.826], [13, 0.839], [14, 0.853], [15, 0.868], [16, 0.883], [17, 0.898], [18, 0.914], [19, 0.93], [20, 0.6], [21, 0.8], [25, 0.82], [29, 0.81], [30, 0.88], [31, 0.85], [39, 0.94], [40, 1.4], [41, 1.0], [49, 1.05], [50, 1.8], [51, 1.25], [59, 1.32], [60, 2.4]] as [number, number][],
    // the last rounds: these exact factors on top of the curve (round 60 includes the final boss)
    hpFinal: { 55: 1.05, 56: 1.06, 57: 1.07, 58: 1.08, 59: 1.09, 60: 1.15 } as Record<number, number>,
    // and from round 51 on (bosses and 추악 included): x1.10 on top of everything else
    hpLateFrom: 51,
    hpLateMult: 1.1,
    // and from round 40 on: x(1 + hpRampStep x (round - 39)), 40: x1.03 ... 60: x1.63 (bosses and 추악 included)
    hpRampFrom: 40,
    hpRampStep: 0.03,
    // and from round 31 on (2-player and 4-player, bosses and 몽고군 included): HP and speed x1.05 (2026-10-28)
    midFrom: 31,
    midHpMult: 1.05,
    midSpeedMult: 1.05,
    // and from round 41 on (2-player and 4-player, bosses and 몽고군 included): HP x1.05 more (2026-10-28)
    hp41From: 41,
    hp41Mult: 1.05,
    tierHp: { normal: 1, rare: 3, elite: 7, legend: 16, boss: 11 } as Record<EnemyTier, number>,
    speed: { normal: 2.0, rare: 1.9, elite: 1.8, legend: 1.7, boss: 1.3 } as Record<EnemyTier, number>, // tiles/s
    // per enemy category, on top of everything else (2-player and 4-player, bosses and 몽고군 included; 2026-10-28)
    categorySpeed: { cavalry: 1.1 } as Partial<Record<Category, number>>,
    // faster late rounds (bosses too): [from, to, factor]; the 몽고군 (61-70) use mongol.speedMult instead
    speedByRound: [
      [40, 50, 1.1],
      [51, 60, 1.2],
    ] as [number, number, number][],
    killCoins: { normal: 0, rare: 1, elite: 1, legend: 2, boss: 5 } as Record<EnemyTier, number>,
  },

  // boss of a boss round killed: EACH team gets one free unit, weights per tier [normal, skilled, elite, rare,
  // legend, ancient] in percent (elite = an elite soldier of a random category; rare+ = a random general of the tier).
  // A leaked boss gives nothing; the final boss (round 70) none (the game ends).
  bossReward: {
    10: [0, 0, 60, 30, 10, 0],
    20: [0, 0, 60, 30, 10, 0],
    30: [0, 0, 60, 30, 10, 0],
    40: [0, 0, 60, 30, 5, 5],
    50: [0, 0, 60, 30, 5, 5],
    60: [0, 0, 60, 30, 5, 5], // 추악: the game goes on into the 몽고군 rounds
    70: [0, 0, 60, 30, 5, 5], // 징기스칸 (몽고 격퇴): the game goes on into the 병마용 rounds
    80: [0, 0, 60, 30, 5, 5], // 진시황: the game goes on into the 제천대성 rounds
    90: [0, 0, 60, 30, 5, 5], // 손오공: the game goes on into the 산해경 rounds
    100: [0, 0, 60, 30, 5, 5], // 치우천왕: the game goes on into the 백귀야행 rounds
    110: [0, 0, 60, 30, 5, 5], // 염라대왕 (완전 정복: the end of the game)
  } as Record<number, number[]>,

  // rounds 61-70, the 몽고군 invasion: each round = the enemies of round r - mirror (counts, density, tier chances)
  // with HP x hpMult and speed x speedMult (the 70 boss 징기스칸 = 추악's), main category cavalry
  // rounds 71-80, 진시황의 병마용: round 69's enemies (counts, density, tier chances, speed) with HP x (1 + hpStep x
  // (round - 70)); the round-80 boss 진시황 = 징기스칸's HP x bossMult at his speed. A non-boss 병마용 killed the first
  // time crumbles and rises again once after reviveSeconds with revive of its HP (kill coins only on the final death)
  terracotta: {
    from: 71,
    base: 69,
    hpStep: 0.05,
    bossMult: 1.4,
    revive: 0.3,
    reviveSeconds: 1,
    faction: 6, // index in factions
  },

  // rounds 81-90, 제천대성 손오공 (Journey to the West): round 80's enemies (counts, density, tier chances, speed: the
  // 병마용 plan) with HP = round 80's x (1 + hpStep x (round - 80)), as four kinds with their own HP / speed factors.
  // Tier rolls: normal -> 화과산 원숭이병 or 소머리 요괴병 (half each), rare -> 둔갑 요괴, elite / legend -> 우마왕 (elite).
  // 둔갑 요괴 killed: splits into imp.count 작은 요괴 at its spot, each imp.hpShare of its max HP, no coins, castle
  // damage imp.leak. Round 90's boss 손오공: 진시황's HP x bossMult at 진시황's speed; 여의봉 every staff.every s after he
  // spawns (a staff.warn s warning on a circle of staff.radius tiles over the generals' heads, then every general whose
  // tile centre is inside cannot attack for staff.seal s; at most staff.max, the nearest to the centre); 반도 복숭아: the first time his HP falls below peach.below,
  // he heals peach.heal of his max HP (once)
  wukong: {
    from: 81,
    hpStep: 0.05,
    faction: 7, // index in factions
    kinds: {
      monkey: { tier: 'normal', hp: 0.7, speed: 1.3 }, // 화과산 원숭이병
      ox: { tier: 'normal', hp: 1.0, speed: 1.0 }, // 소머리 요괴병
      trick: { tier: 'rare', hp: 0.6, speed: 1.0 }, // 둔갑 요괴
      bull: { tier: 'elite', hp: 1.5, speed: 0.9 }, // 우마왕
    } as Record<string, { tier: 'normal' | 'rare' | 'elite'; hp: number; speed: number }>,
    imp: { count: 2, hpShare: 0.3, leak: 2 }, // 작은 요괴 (from a 둔갑 요괴); 2026-10-30: leak 1 -> 2
    bossMult: 1.4, // 손오공's HP / 진시황's
    staff: { every: 10, warn: 1, radius: 2, seal: 1.5, max: 9 }, // 여의봉 (max: generals sealed at most, the nearest)
    peach: { below: 0.3, heal: 0.15 }, // 반도 복숭아
  },

  // rounds 91-100, 산해경 (Shan Hai Jing myths): round r's enemies = round r - 10's (the 제천대성 plan, counts, density,
  // tier chances, speed) with HP x hpMult; four kinds by the tier roll like 81-90: normal -> 구미호 or 삼족오 (half
  // each), rare -> 필방 (killed: ember.count 불씨, each ember.hpShare of its max HP, no coins), elite / legend -> 상류
  // (regrows regen of its max HP a second). 사흉 (mini-bosses, one per round in fiends): HP = the round's legend x
  // fiend.hp, x enemies.hpBoss instead of hpNormal, execute-immune, castle damage fiend.leak, each its own trait.
  // Round 100's boss 치우천왕: 손오공's HP x bossMult at his speed: 병장기 안개 (fog: every fog.every s, warned
  // fog.warn s on a circle over the generals, then for fog.seconds no general inside can attack; at most fog.max),
  // 청동 형제 (the first time his HP falls below each brothers.at: brothers.count brothers, each brothers.hpShare of his
  // max HP), 격노 (below enrage.below: speed x enrage.speed, fog every enrage.fogEvery s)
  shanhai: {
    from: 91,
    mirror: 10,
    hpMult: 1.2,
    faction: 8, // index in factions
    kinds: {
      fox: { tier: 'normal', hp: 0.7, speed: 1.3 }, // 구미호
      crow: { tier: 'normal', hp: 1.0, speed: 1.0 }, // 삼족오
      bifang: { tier: 'rare', hp: 0.6, speed: 1.0 }, // 필방
      xiangliu: { tier: 'elite', hp: 1.5, speed: 0.9 }, // 상류 (아홉 머리 뱀)
    } as Record<string, { tier: 'normal' | 'rare' | 'elite'; hp: number; speed: number }>,
    ember: { count: 2, hpShare: 0.3, leak: 2 }, // 불씨 (from a 필방)
    regen: 0.02, // 상류: of its max HP per second while alive
    // 사흉: round -> fiend; 도철 eats the castle (leak x2), 혼돈 ignores slows / stuns, 도올 takes x armor damage,
    // 궁기 runs (speed x)
    fiends: { 92: 'taotie', 94: 'hundun', 96: 'taowu', 98: 'qiongqi' } as Record<number, string>,
    fiend: { hp: 0.5, leak: 30, at: 0.5, taotieLeak: 2, taowuArmor: 0.7, qiongqiSpeed: 1.5 }, // at: share of the wave before it comes
    bossMult: 1.5, // 치우천왕's HP / 손오공's
    fog: { every: 12, warn: 1.5, seconds: 4, radius: 2.5, max: 9 },
    brothers: { at: [0.7, 0.4], count: 4, hpShare: 0.02, leak: 8 }, // 청동 형제 (elite)
    enrage: { below: 0.3, speed: 1.4, fogEvery: 7 },
  },

  // rounds 101-110, 백귀야행 (Korean / Japanese / Chinese yokai; 2026-11-13): the 산해경 plan one era on: round r's
  // enemies = round r - 10's (counts, density, tier chances, speed) with HP x hpMult; by the tier roll: normal -> 도깨비
  // (KR), rare -> 강시 (CN; killed the first time it rises again after jiangshi.seconds with jiangshi.revive of its
  // HP, coins on its last death), elite / legend -> 오니 (JP; takes oniArmor damage). Rounds 101-109: the grunts first,
  // then the round's mini-boss (bosses: round -> kind, at the end of the wave, one interval after the last grunt):
  // HP = the round's legend x boss.hp as a boss (like the 사흉), castle damage boss.leak, a trait each (traits).
  // Round 110's boss 염라대왕 (King Yama): 치우천왕's HP x bossMult at his speed; 생사부 심판 (judgement: like 치우천왕's
  // fog, a circle over the generals that cannot attack for judge.seconds), 옥졸 (wardens: oni called the first time
  // his HP falls below each wardens.at), 업화 (hellfire: below enrage.below faster, judgement every enrage.judgeEvery s)
  yokai: {
    from: 101,
    mirror: 10,
    hpMult: 1.2,
    faction: 9, // index in factions
    kinds: {
      dokkaebi: { tier: 'normal', hp: 0.85, speed: 1.15 }, // 도깨비 (the 구미호 / 삼족오 average)
      jiangshi: { tier: 'rare', hp: 0.6, speed: 1.0 }, // 강시 (+ its second life: as a 필방 with its 불씨)
      oni: { tier: 'elite', hp: 1.5, speed: 0.9 }, // 오니
    } as Record<string, { tier: 'normal' | 'rare' | 'elite'; hp: number; speed: number }>,
    jiangshi: { revive: 1.0, seconds: 1 },
    oniArmor: 0.85,
    bosses: { 101: 'kappa', 102: 'jangsan', 103: 'baize', 104: 'tengu', 105: 'imugi', 106: 'nue', 107: 'bulgasari', 108: 'kui', 109: 'shuten' } as Record<number, string>,
    boss: { hp: 0.625, leak: 30 }, // (0.5 until 2026-11-14: castle damage a round below 91-99's)
    // and each mini-boss x its own factor (2026-11-14: tuned so every round's castle damage is alike, not just the mean)
    bossHp: { kappa: 1.1, jangsan: 1.3, baize: 1.9, tengu: 1.3, imugi: 0.95, nue: 1.03, bulgasari: 0.4, kui: 0.5, shuten: 1 } as Record<string, number>,
    // the mini-bosses' traits: glutton = castle damage x gluttonLeak, unstoppable = no slows / stuns, armor = damage x
    // armor, fast = speed x fastSpeed, regen = regen of its max HP a second
    traits: { kappa: 'regen', jangsan: 'fast', baize: 'unstoppable', tengu: 'fast', imugi: 'regen', nue: 'unstoppable', bulgasari: 'armor', kui: 'glutton', shuten: 'armor' } as Record<string, 'glutton' | 'unstoppable' | 'armor' | 'fast' | 'regen'>,
    trait: { gluttonLeak: 2, armor: 0.7, fastSpeed: 1.5, regen: 0.02 },
    // the mini-bosses' active skills (2026-11-14), on top of their traits, timed like 손오공's 여의봉: first `every` s
    // after it spawns, then every `every` s; `warn` s of wind-up (the motion) before it acts. Seals / stuns on generals
    // stay short. 갓파 물보라: a circle over the generals (as 여의봉's aim), those inside attack x speed for seconds;
    // 장산범 괴성: once below `below`, `count` 그림자 분신 (each hpShare of its max HP, no coins); 백택 벽사 부적: no
    // damage for seconds; 텐구 돌풍 / 이무기 몸통 박치기: speed x speed for seconds; 누에 먹구름: nobody can target or hurt
    // it for seconds; 불가사리 쇠 먹기: damage taken x armor for seconds; 기 뇌고: a circle over the generals, at most `max`
    // (the nearest) cannot attack for seconds; 슈텐도지 술 마시기: once below `below`, heals `heal` of its max HP and
    // speed x speed for good
    skills: {
      kappa: { every: 9, warn: 1, radius: 2, speed: 0.6, seconds: 3, max: 9 },
      jangsan: { below: 0.5, count: 2, hpShare: 0.08, leak: 8, warn: 0.8 },
      baize: { every: 10, warn: 0.8, seconds: 2 },
      tengu: { every: 7, warn: 0.6, speed: 3, seconds: 0.6 },
      imugi: { every: 9, warn: 0.8, speed: 2, seconds: 1.5 },
      nue: { every: 10, warn: 0.8, seconds: 2 },
      bulgasari: { every: 10, warn: 0.8, armor: 0.5, seconds: 3 },
      kui: { every: 10, warn: 1, radius: 2.5, max: 2, seconds: 1.5 },
      shuten: { below: 0.4, warn: 0.8, heal: 0.15, speed: 1.4 },
    },
    bossMult: 1.5, // 염라대왕's HP / 치우천왕's
    judge: { every: 12, warn: 1.5, seconds: 4, radius: 2.5, max: 9 },
    wardens: { at: [0.7, 0.4], count: 4, hpShare: 0.02, leak: 8 }, // 옥졸 (elite oni)
    enrage: { below: 0.3, speed: 1.4, judgeEvery: 7 },
  },

  mongol: {
    from: 61,
    mirror: 10,
    hpMult: 1.2, // 1.5, then x0.80 (2026-10-27)
    speedMult: 1.5,
    mainCategory: 'cavalry' as Category,
    faction: 5, // index in factions
  },

  bot: {
    upgradeMinPower: 50_000, // greedy bot: upgrades the group with most field attack once it has this much
    centerFromFieldUnits: 15, // greedy bot fills the center line once its zone has this many units
  },

  // 2-player games only (the 4-player map keeps team.startCoins and the plain enemy HP / speed): start gold, enemy HP x
  // the last hpSteps entry reached (bosses excluded; on top of every other HP factor, 몽고군 included) and enemy speed
  // x speedMult from round speedFrom (bosses included; on top of speedByRound / 몽고군)
  // 받는 피해 증가 (2026-11-01): one general's own effects never stack (its strongest only); different generals' do,
  // the strongest x1, the next x falloff, the next x falloff^2 ... (0.5: 100% / 50% / 25% / ...), added
  amp: { falloff: 0.5 },

  // 2인 협동 and 4인 협동 - every kill's gold and the round income x this (addGold): 2026-11-20 x1.2, 2026-12-08 x1.1 more (1.32)
  coopGoldMult: 1.32,
  // 2026-12-08: 2인 협동 and 4인 협동 - the start gold x this (2인: each BALANCE.duo.startGold part; 4인: team.startCoins)
  coopStartMult: 1.1,

  duo: {
    // 2026-11-01: the start gold comes in parts, at the start of rounds 1, 2, ... (index 0 = round 1: given as the game
    // starts, so prep has it): every mode but the 4-player map (1인, 2인 협동, 2인 경쟁), each player their own
    startGold: [40, 20, 10, 10, 10, 10],
    hpSteps: [[21, 1.5], [41, 2.0], [61, 2.5]] as [number, number][],
    speedFrom: 51,
    speedMult: 1.1,
    lateHpFrom: 40, // from this round on (to 70) every enemy's HP x lateHpMult: soldiers, bosses, 몽고군, 징기스칸
    lateHpMult: 0.9,
  },

  // flat damage factor of single generals (every hit and skill of theirs; by skill id), on top of everything else
  // and of all generals of a category (soldiers excluded); stacks with generalDmg
  generalCategoryDmg: { sword: 1.2, spear: 1.1, cavalry: 1.1 } as Partial<Record<Category, number>>,
  // attack speed of all generals of a category (exactly x(1 + this): the cooldown in whole ticks, the rounding made up
  // in each hit's damage; adds to 악래와 호치 / 오호대장군 / 한 진영 haste)
  generalCategorySpeed: { sword: 0.1 } as Partial<Record<Category, number>>,
  generalDmg: { yisunsin: 0.8, guanyu: 1.2, lubu: 1.2, nobunaga: 1.2, kenshin: 1.1 } as Record<string, number>,
  // base attack of single generals (by skill id): x this on their attack per hit (src/sim unitAttack), so the info
  // card's 공격력 / 초당 피해 and the codex show it; nothing else changes. 2026-11-03 buffs, each round on top of the last
  generalAtk: {
    zhaoyun: 1.15 * 1.2 * 1.1, luxun: 1.15 * 1.2 * 1.1, zhangfei: 1.15 * 1.2 * 1.2, jiaxu: 1.1, shingen: 1.1 * 1.2 * 1.1, tadakatsu: 1.1, motonari: 1.1,
    kenshin: 1.1 * 1.2 * 1.1, nobunaga: 1.1 * 1.05, zhouyu: 1.1 * 1.2, lubu: 1.1, guanyu: 1.05 * 1.05, zhangliao: 1.2 * 1.1, yukimura: 1.2 * 1.05,
    sunce: 1.2 * 1.2, machao: 1.2 * 1.1 * 1.1, gwonyul: 1.1 * 1.1,
    // 희귀
    samyeong: 1.1, xiahoudun: 1.1, ganning: 1.1, gimdeokryeong: 1.1, lingtong: 1.1, lumeng: 1.1, dianwei: 1.15, zhangxiu: 1.15, caoren: 1.15,
    hanzo: 1.15, lusu: 1.15, zhoutai: 1.15, mateng: 1.15, madai: 1.2, sunshangxiang: 1.2, pangde: 1.2, yieokgi: 1.2, xuhuang: 1.2, zhanghe: 1.2,
    zhangren: 1.2, wenchou: 1.2, huangzu: 1.2, yanyan: 1.25, sunjian: 1.25,
  } as Record<string, number>,

  // 도원결의 (2-player and 4-player): 유비, 관우 and 장비 on one player's field (any tier, center line included) at once:
  // the three of them deal atk more damage while they stay together
  oath: { generals: ['liubei', 'guanyu', 'zhangfei'], atk: 0.15 },

  // 악래와 호치 (2-player and 4-player): 조조, 전위 and 허저 on one player's field (any tier, center line included) at
  // once: the three of them attack speed more while they stay together (exactly: the cooldown in whole ticks, the
  // rounding made up for in each hit's damage)
  guard: { generals: ['caocao', 'dianwei', 'xuchu'], speed: 0.09 },

  // 강동의 호랑이 (2-player and 4-player): 손견, 손책 and 손권 on one player's field (any tier, center line included) at
  // once: the three of them get this chance of a critical hit (x synergy.critMult, the 군웅 crit; added to a 군웅
  // synergy's chance; 손책's 소패왕 proc as before)
  tiger: { generals: ['sunjian', 'sunce', 'sunquan'], crit: 0.075 },

  // 오호대장군(五虎大將軍) (2-player and 4-player): 관우, 장비, 조운, 마초 and 황충 on one player's field (any tier, center
  // line included) at once: each of the five gets his own buff while all five stay (on top of 도원결의 for 관우 / 장비):
  // atk = attack damage, crit = critical-hit chance (the 군웅 crit, added), speed = attack speed (exact, as 악래와 호치),
  // range = attack range
  five: {
    generals: ['guanyu', 'zhangfei', 'zhaoyun', 'machao', 'huangzhong'],
    atk: { guanyu: 0.135 } as Record<string, number>,
    crit: { zhangfei: 0.225 } as Record<string, number>,
    speed: { zhaoyun: 0.225, huangzhong: 0.3 } as Record<string, number>,
    range: { machao: 0.3 } as Record<string, number>,
  },

  // the 4-player co-op map (src/map4): each zone's wave = the full 2-player per-side wave (waveShare 1: same counts, HP,
  // tier chances, clumps); boss rounds: one boss per zone (4), each 50% of the 2-player boss's HP, walking its zone's
  // 1.5 laps then the shared road (castle damage 60 each), its player's reward; each player's round income: allowance (2-player: rounds.allowanceBase)
  coop4: {
    waveShare: 1,
    allowance: 10,
    roundSeconds: 33, // a round (wave) of the 4-player map; 2-player games: rounds.seconds (2026-10-28: 35 -> 33)
    hpMult: 1.1, // every enemy of the 4-player map, every round, bosses included (2026-10-28)
    // late rounds on top of hpMult, every enemy (bosses, 몽고군, 징기스칸 too): from round N x k (the last step that applies)
    hpSteps: [[40, 1.1], [50, 1.2]] as [number, number][],
    speedMult: 1.1, // the same: every enemy's speed (bosses: bossSpeedMult on top)
    bossHpMult: 1.5, // every boss of the 4-player map (징기스칸 included): HP x this, speed x bossSpeedMult (2026-10-28)
    bossSpeedMult: 1.1,
    // 공동 창고: deposits any time; a player takes only gold the OTHER players put in, at most takePerRound a round
    takePerRound: 10,
  },

  // 진영 통일 (2-player and 4-player): 16 of the 17 generals of one kingdom (realm.need) on the fields of the whole team at once (every
  // player's field, 4-player shared-road units too) -> every unit of every player, soldiers too,
  // while it lasts. Stacks with the 진영 시너지 and the other events.
  realm: {
    // 2026-11-01: 6 kingdoms; a kingdom is united with `need` of its generals (2026-11-14: 16 of 17; was 12 of 13)
    kingdoms: ['위', '촉', '오', '군웅', '조선', '일본'] as const,
    need: 16,
    names: { 위: '천하통일의 패업', 촉: '한실 부흥', 오: '적벽대화', 군웅: '군웅할거', 조선: '임진대첩', 일본: '천하포무' } as Record<string, string>,
    range: 0.2, // 조선: attack range
    hunt: 0.25, // 일본: damage to rare / elite / legend / boss enemies
    speed: 0.2, // 위: attack speed (exact: whole-tick cooldown, the rounding made up for in the hit)
    atk: 0.2, // 촉: attack damage
    crit: 0.2, // 군웅: critical-hit chance (synergy.critMult damage), added to the others
    // 오 적벽대화: a fire wave along every enemy path (every zone and the shared road) burns every enemy on the map:
    // one wave = mult x a 주유 skill hit (his hit with everything on him, no counters), bosses x bossMult. The first
    // wave `first` s after it turns on (after the banner), then every `every` s while it lasts.
    fire: { first: 3, every: 20, mult: 2, bossMult: 0.5 },
  },

  // 조합 (2-player and 4-player): every member on ONE player's field (any tier, center line and 4-player shared-road
  // units included) -> each member its own effect (the 4-member ones) or the group's (the 3-member ones), while it
  // lasts; off when one leaves. All effects local; bosses are immune to crowd control (조인's seal: bossSeconds).
  // Timers: `every` seconds, the first one `every` after it turns on. Damage factors: x that member's hit (hitBase, no
  // crit), tuned against a dummy wave (scripts/dummy-combos.ts): a 4-member effect ~+15-20% of that general's damage,
  // a 3-member event ~+10% of the three's.
  combos: {
    // (2026-11-15: every 조합's damage / 받는 피해 증가 / 성 피해 감소 x1.5, but 촉한의 지낭 and 위의 모사; control as it was)
    dudu: {
      name: '동오 4대 도독', han: '東吳都督', kingdom: '오', members: ['zhouyu', 'lusu', 'lumeng', 'luxun'],
      zhouyu: { every: 12, mult: 1.575, points: 5, step: 1, radius: 0.9 }, // fire whirlwind along a stretch of road
      lusu: { every: 15, n: 3, vuln: 0.45, seconds: 4 }, // the 3 strongest enemies in his zone take more damage
      lumeng: { every: 10, mult: 33.75 }, // a dash strike on the strongest enemy in range
      luxun: { chain: 3, jump: 1.5, burnSeconds: 3, burnDps: 0.5625 }, // his basic hits set fire that chains to 3 more
    },
    zongqin: {
      name: '조씨·하후씨 종친', han: '曹夏宗親', kingdom: '위', members: ['caocao', 'xiahoudun', 'xiahouyuan', 'caoren'],
      caocao: { every: 15, n: 3, mult: 4.725 }, // lightning on the 3 highest-HP enemies in his zone
      xiahoudun: { below: 0.135 }, // execute below this (was skills.xiahoudun.below; bosses immune)
      xiahouyuan: { every: 8, mult: 1.6875, radius: 1.0 }, // arrow rain on the densest group in range
      caoren: { every: 20, radius: 2, seconds: 2.25, bossSeconds: 0.75 }, // 팔괘 seal: everyone on it rooted
    },
    wuzi: { name: '오자양장', han: '五子良將', kingdom: '위', members: ['zhangliao', 'zhanghe', 'xuhuang', 'yuejin'], every: 15, mult: 0.72, len: 3, width: 0.7 }, // (악진 2026-11-14)
    weimou: { name: '위의 모사', han: '魏之謀士', kingdom: '위', members: ['xunyu', 'guojia', 'simayi'], every: 18, radius: 0.8, seconds: 2.25 },
    zhinang: { name: '촉한의 지낭', han: '蜀漢智囊', kingdom: '촉', members: ['zhugeliang', 'pangtong', 'fazheng'], every: 20, radius: 3, slow: 0.6, seconds: 3 }, // the maze slows on top of other slows
    beifa: { name: '북벌의 선봉', han: '北伐先鋒', kingdom: '촉', members: ['jiangwei', 'weiyan', 'madai'], every: 12, bolts: 10, mult: 3.375 },
    zhongchen: { name: '강동의 충신', han: '江東忠臣', kingdom: '오', members: ['huanggai', 'zhoutai', 'taishici'], leak: 0.5625 },
    haojie: { name: '강동의 호걸', han: '江東豪傑', kingdom: '오', members: ['ganning', 'lingtong', 'sunshangxiang'], every: 15, mult: 0.5625, len: 4, width: 0.8 },
    xiapi: { name: '하비성의 맹세', han: '下邳之盟', kingdom: '군웅', members: ['lubu', 'gaoshun', 'chengong'], every: 15, vuln: 0.5625, seconds: 3 },
    hebei: { name: '하북 제패', han: '河北制霸', kingdom: '군웅', members: ['yanliang', 'wenchou', 'gongsunzan'], every: 12, mult: 3.15, radius: 1.2 },
    xiliang: { name: '서량의 바람', han: '西涼之風', kingdom: '군웅', members: ['jiaxu', 'zhangxiu', 'mateng'], every: 15, slow: 0.45, seconds: 3, mult: 0.9 },
    // ---- 2026-11-01: 조선 and 일본 (an event-sized trio + three 조합 each; the 4-member ones: each member the same kind of burst)
    imjin: { name: '임진 3대첩', han: '壬辰大捷', kingdom: '조선', members: ['yisunsin', 'gwonyul', 'gimsimin'], every: 16, mult: 0.675, len: 3, width: 0.7 },
    haengju: {
      name: '행주의 화약', han: '幸州火藥', kingdom: '조선', members: ['gwonyul', 'byeonijung', 'ijangson', 'gimsimin'],
      gwonyul: { every: 12, mult: 1.8, radius: 1.0 }, // 돌 던지기: a rock volley on the densest group
      byeonijung: { every: 14, mult: 1.575, radius: 1.1 }, // 화차 일제사
      ijangson: { every: 10, mult: 2.25, radius: 0.9 }, // 진천뢰 폭발
      gimsimin: { every: 16, mult: 2.025, radius: 1.2 }, // 현자총통
    },
    uibyeong: { name: '홍의장군과 의병', han: '紅衣義兵', kingdom: '조선', members: ['gwakjaeu', 'gimdeokryeong', 'samyeong'], every: 15, vuln: 0.45, slow: 0.525, seconds: 3, radius: 1.3 },
    samdo: { name: '삼도 수군', han: '三道水軍', kingdom: '조선', members: ['yisunsin', 'yieokgi', 'jeongun'], every: 15, mult: 0.5625, len: 4, width: 0.8 },
    kawanakajima: { name: '가와나카지마', han: '川中島戰', kingdom: '일본', members: ['shingen', 'kenshin', 'kansuke'], every: 15, n: 3, mult: 1.575 },
    tokugawa: {
      name: '도쿠가와 가신단', han: '德川家臣', kingdom: '일본', members: ['ieyasu', 'tadakatsu', 'naomasa', 'hanzo'],
      ieyasu: { every: 14, vuln: 0.3375, seconds: 4, n: 3 }, // 인내: the 3 strongest enemies take more damage
      tadakatsu: { every: 10, mult: 2.475, radius: 0.9 },
      naomasa: { every: 12, mult: 2.025, radius: 1.0 },
      hanzo: { every: 13, radius: 1.0, seconds: 1.2, bossSeconds: 0.375 }, // 닌자 연막: a stun
    },
    nagashino: { name: '나가시노', han: '長篠合戰', kingdom: '일본', members: ['nobunaga', 'ieyasu', 'masakage'], every: 12, bolts: 9, mult: 1.2375 },
    sengoku: { name: '전국의 창', han: '戰國之槍', kingdom: '일본', members: ['tadakatsu', 'yukimura', 'katsuie'], every: 12, mult: 0.675, len: 3.5, width: 0.7 },
    // ---- 2026-11-14: 7 per kingdom (조합 + 이벤트), every general in 1-2. The new ones by kind (sim.ts comboGeneric):
    //   fx line      every s the members strike together down the road behind the front enemy (as 오자양장)
    //   fx burst     every s on the thickest group in their range, each member hits all of it (as 하북 제패)
    //   fx strongest every s the n highest-HP enemies of the zone, each member hits each (as 가와나카지마)
    //   fx volley    every s `bolts` shots down the road, the members in turn (as 북벌의 선봉)
    //   fx amp       every s every enemy in the first member's range takes more damage (as 하비성의 맹세)
    //   4 members: each member's own burst on the thickest group in his range (as 행주의 화약)
    fancheng: { name: '번성 전투', han: '樊城之戰', kingdom: '위', members: ['caoren', 'pangde', 'xuhuang'], fx: 'strongest', every: 15, n: 3, mult: 3.15 },
    simashi: { name: '사마씨의 천하', han: '司馬天下', kingdom: '위', members: ['simayi', 'dengai', 'zhonghui'], fx: 'volley', every: 12, bolts: 9, mult: 2.1 },
    shouchan: { name: '위제 수선', han: '受禪臺', kingdom: '위', members: ['caopi', 'zhangliao', 'xuchu'], fx: 'line', every: 15, mult: 0.84, len: 3, width: 0.7 },
    shuijing: {
      name: '수경 문하', han: '水鏡門下', kingdom: '촉', members: ['xushu', 'zhugeliang', 'pangtong', 'huangyueying'],
      xushu: { every: 12, mult: 3.75, radius: 1.0 }, zhugeliang: { every: 14, mult: 1.38, radius: 1.1 },
      pangtong: { every: 12, mult: 2.775, radius: 1.0 }, huangyueying: { every: 10, mult: 0.525, radius: 0.9 },
    },
    hanzhong: {
      name: '한중 공방', han: '漢中之戰', kingdom: '촉', members: ['huangzhong', 'yanyan', 'fazheng', 'wangping'],
      huangzhong: { every: 12, mult: 1.38, radius: 0.9 }, yanyan: { every: 12, mult: 0.57, radius: 1.0 },
      fazheng: { every: 14, mult: 3.75, radius: 1.1 }, wangping: { every: 12, mult: 1.5, radius: 1.0 },
    },
    jingzhou: {
      name: '형주 평정', han: '荊州平定', kingdom: '촉', members: ['liubei', 'zhaoyun', 'weiyan', 'guanping'],
      liubei: { every: 14, mult: 1.575, radius: 1.1 }, zhaoyun: { every: 10, mult: 5.4, radius: 0.9 },
      weiyan: { every: 12, mult: 1.455, radius: 1.0 }, guanping: { every: 12, mult: 3.45, radius: 1.0 },
    },
    yiling: { name: '이릉 전투', han: '夷陵之戰', kingdom: '오', members: ['luxun', 'xusheng', 'dingfeng'], fx: 'burst', every: 12, mult: 0.9, radius: 1.2 },
    jiujiang: { name: '손견의 옛 장수', han: '孫堅舊將', kingdom: '오', members: ['sunjian', 'chengpu', 'huanggai'], fx: 'line', every: 15, mult: 0.675, len: 3, width: 0.7 },
    zhushi: { name: '오의 버팀목', han: '吳之柱石', kingdom: '오', members: ['lukang', 'dingfeng', 'sunquan'], fx: 'burst', every: 12, mult: 0.9, radius: 1.2 },
    junfa: {
      name: '사방의 군벌', han: '四方軍閥', kingdom: '군웅', members: ['yuanshu', 'liubiao', 'gongsunzan', 'mateng'],
      yuanshu: { every: 14, mult: 3.75, radius: 1.1 }, liubiao: { every: 12, mult: 5.1, radius: 1.0 },
      gongsunzan: { every: 10, mult: 9, radius: 0.9 }, mateng: { every: 12, mult: 3.45, radius: 1.0 },
    },
    dongzhuo: {
      name: '동탁의 휘하', han: '董卓麾下', kingdom: '군웅', members: ['lubu', 'huaxiong', 'jiaxu', 'diaochan'],
      lubu: { every: 10, mult: 9, radius: 0.9 }, huaxiong: { every: 12, mult: 2.55, radius: 1.0 },
      jiaxu: { every: 14, mult: 4.2, radius: 1.1 }, diaochan: { every: 12, mult: 3, radius: 1.0 },
    },
    jingyi: { name: '형·익의 종실', han: '荊益宗室', kingdom: '군웅', members: ['liubiao', 'huangzu', 'zhangren'], fx: 'volley', every: 12, bolts: 9, mult: 1.35 },
    liezhuan: { name: '열전의 기인', han: '列傳奇人', kingdom: '군웅', members: ['xiangyu', 'huatuo', 'diaochan'], fx: 'strongest', every: 15, n: 3, mult: 2.4 },
    samguk: { name: '삼국의 명장', han: '三國名將', kingdom: '조선', members: ['gwanggaeto', 'euljimundeok', 'gyebaek'], fx: 'line', every: 15, mult: 3, len: 3, width: 0.7 },
    gyeokto: { name: '외적 격퇴', han: '擊退外寇', kingdom: '조선', members: ['gangamchan', 'yiseonggye', 'jeonggiryong'], fx: 'strongest', every: 15, n: 3, mult: 3.9 },
    jingbi: { name: '징비록', han: '懲毖錄', kingdom: '조선', members: ['ryuseongnyong', 'gwakjaeu', 'samyeong'], fx: 'burst', every: 12, mult: 1.2, radius: 1.2 },
    oda: {
      name: '오다 가신단', han: '織田家臣', kingdom: '일본', members: ['nobunaga', 'katsuie', 'toshiie', 'mitsuhide'],
      nobunaga: { every: 10, mult: 6.9, radius: 0.9 }, katsuie: { every: 12, mult: 3.75, radius: 1.0 },
      toshiie: { every: 12, mult: 4.35, radius: 1.0 }, mitsuhide: { every: 14, mult: 3.45, radius: 1.1 },
    },
    hoiimou: {
      name: '노부나가 포위망', han: '信長包圍網', kingdom: '일본', members: ['magoichi', 'shingen', 'kenshin', 'motonari'],
      magoichi: { every: 10, mult: 2.175, radius: 0.9 }, shingen: { every: 12, mult: 3.45, radius: 1.0 },
      kenshin: { every: 12, mult: 3.45, radius: 1.0 }, motonari: { every: 14, mult: 3.45, radius: 1.1 },
    },
    osaka: { name: '오사카 전투', han: '大坂之陣', kingdom: '일본', members: ['yukimura', 'masamune', 'musashi'], fx: 'line', every: 12, mult: 0.96, len: 3.5, width: 0.7 },
  },

  factions: ['황건적', '동탁군', '원소군', '남만', '오환', '몽고군', '병마용', '제천대성', '산해경', '백귀야행'] as const,
  factionCycle: 5, // rounds 1-60 cycle through the first five; 몽고군 only in 61-70
};

export const SOLDIERS: Record<Category, [string, string, string]> = {
  sword: ['도부수', '쌍검병', '단양병'],
  spear: ['창병', '장창병', '함진영'],
  cavalry: ['경기병', '철기병', '호표기'],
  bow: ['궁병', '연노병', '선등사'],
  strategist: ['서생', '책사', '모사'],
};
export const SOLDIER_SHORT: Record<Category, [string, string, string]> = {
  sword: ['도', '쌍', '단'],
  spear: ['창', '장', '함'],
  cavalry: ['경', '철', '호'],
  bow: ['궁', '연', '선'],
  strategist: ['서', '책', '모'],
};

// Roster, tiers and categories as in docs/generals.md; each general's skill is BALANCE.skills[id].
/** The general pool's version: +1 whenever a general is added or removed (1인 records carry it; scripts/verify.ts
 *  replays a game only with a sim of the same roster). 1 = the 78 of 2026-11-01, 2 = 102 (2026-11-14). */
export const ROSTER = 2;

export const GENERALS: Record<'rare' | 'legend' | 'ancient', GeneralDef[]> = {
  ancient: [
    { id: 'caocao', name: '조조', short: '조조', category: 'sword', faction: '위' },
    { id: 'guanyu', name: '관우', short: '관우', category: 'spear', faction: '촉' },
    { id: 'lubu', name: '여포', short: '여포', category: 'cavalry', faction: '군웅' },
    { id: 'xiangyu', name: '항우', short: '항우', category: 'spear', faction: '군웅' },
    { id: 'zhouyu', name: '주유', short: '주유', category: 'bow', faction: '오' },
    { id: 'zhugeliang', name: '제갈량', short: '제갈', category: 'strategist', faction: '촉' },
    { id: 'yisunsin', name: '이순신', short: '순신', category: 'bow', faction: '조선' },
    { id: 'nobunaga', name: '오다 노부나가', short: '노부', category: 'bow', faction: '일본' },
    { id: 'kenshin', name: '우에스기 겐신', short: '겐신', category: 'sword', faction: '일본' },
    // 2026-11-14 (roster 2)
    { id: 'dengai', name: '등애', short: '등애', category: 'spear', faction: '위' },
    { id: 'lukang', name: '육항', short: '육항', category: 'bow', faction: '오' },
    { id: 'gwanggaeto', name: '광개토대왕', short: '광개토', category: 'cavalry', faction: '조선' },
  ],
  legend: [
    { id: 'liubei', name: '유비', short: '유비', category: 'sword', faction: '촉' },
    { id: 'zhangliao', name: '장료', short: '장료', category: 'sword', faction: '위' },
    { id: 'zhangfei', name: '장비', short: '장비', category: 'spear', faction: '촉' },
    { id: 'sunce', name: '손책', short: '손책', category: 'bow', faction: '오' },
    { id: 'zhaoyun', name: '조운', short: '조운', category: 'cavalry', faction: '촉' },
    { id: 'machao', name: '마초', short: '마초', category: 'cavalry', faction: '촉' },
    { id: 'simayi', name: '사마의', short: '사마', category: 'strategist', faction: '위' },
    { id: 'luxun', name: '육손', short: '육손', category: 'strategist', faction: '오' },
    { id: 'jiangwei', name: '강유', short: '강유', category: 'spear', faction: '촉' },
    { id: 'sunquan', name: '손권', short: '손권', category: 'bow', faction: '오' },
    { id: 'jiaxu', name: '가후', short: '가후', category: 'strategist', faction: '군웅' },
    { id: 'yiseonggye', name: '이성계', short: '성계', category: 'bow', faction: '조선' },
    { id: 'gwonyul', name: '권율', short: '권율', category: 'sword', faction: '조선' },
    { id: 'gwakjaeu', name: '곽재우', short: '재우', category: 'strategist', faction: '조선' },
    { id: 'shingen', name: '다케다 신겐', short: '신겐', category: 'cavalry', faction: '일본' },
    { id: 'tadakatsu', name: '혼다 다다카쓰', short: '다다', category: 'spear', faction: '일본' },
    { id: 'yukimura', name: '사나다 유키무라', short: '유키', category: 'spear', faction: '일본' },
    { id: 'motonari', name: '모리 모토나리', short: '모토', category: 'strategist', faction: '일본' },
    { id: 'ieyasu', name: '도쿠가와 이에야스', short: '이에', category: 'strategist', faction: '일본' },
    // 2026-11-14 (roster 2)
    { id: 'zhonghui', name: '종회', short: '종회', category: 'sword', faction: '위' },
    { id: 'caopi', name: '조비', short: '조비', category: 'cavalry', faction: '위' },
    { id: 'yuejin', name: '악진', short: '악진', category: 'cavalry', faction: '위' },
    { id: 'dingfeng', name: '정봉', short: '정봉', category: 'sword', faction: '오' },
    { id: 'xusheng', name: '서성', short: '서성', category: 'spear', faction: '오' },
    { id: 'yuanshu', name: '원술', short: '원술', category: 'sword', faction: '군웅' },
    { id: 'diaochan', name: '초선', short: '초선', category: 'sword', faction: '군웅' },
    { id: 'liubiao', name: '유표', short: '유표', category: 'cavalry', faction: '군웅' },
    { id: 'huatuo', name: '화타', short: '화타', category: 'strategist', faction: '군웅' },
    { id: 'euljimundeok', name: '을지문덕', short: '을지', category: 'strategist', faction: '조선' },
    { id: 'gangamchan', name: '강감찬', short: '감찬', category: 'cavalry', faction: '조선' },
  ],
  rare: [
    { id: 'xiahoudun', name: '하후돈', short: '돈', category: 'sword', faction: '위' },
    { id: 'xuchu', name: '허저', short: '허', category: 'sword', faction: '위' },
    { id: 'weiyan', name: '위연', short: '위', category: 'sword', faction: '촉' },
    { id: 'ganning', name: '감녕', short: '감', category: 'sword', faction: '오' },
    { id: 'dianwei', name: '전위', short: '전', category: 'spear', faction: '위' },
    { id: 'zhanghe', name: '장합', short: '합', category: 'spear', faction: '위' },
    { id: 'xuhuang', name: '서황', short: '서', category: 'spear', faction: '위' },
    { id: 'xiahouyuan', name: '하후연', short: '연', category: 'bow', faction: '위' },
    { id: 'huangzhong', name: '황충', short: '황', category: 'bow', faction: '촉' },
    { id: 'taishici', name: '태사자', short: '태', category: 'bow', faction: '오' },
    { id: 'yanliang', name: '안량', short: '안', category: 'cavalry', faction: '군웅' },
    { id: 'gongsunzan', name: '공손찬', short: '공', category: 'cavalry', faction: '군웅' },
    { id: 'sunjian', name: '손견', short: '견', category: 'cavalry', faction: '오' },
    { id: 'lumeng', name: '여몽', short: '몽', category: 'strategist', faction: '오' },
    { id: 'lusu', name: '노숙', short: '노', category: 'strategist', faction: '오' },
    { id: 'guojia', name: '곽가', short: '곽', category: 'strategist', faction: '위' },
    { id: 'pangde', name: '방덕', short: '방', category: 'cavalry', faction: '위' },
    { id: 'caoren', name: '조인', short: '인', category: 'spear', faction: '위' },
    { id: 'xunyu', name: '순욱', short: '욱', category: 'strategist', faction: '위' },
    { id: 'pangtong', name: '방통', short: '통', category: 'strategist', faction: '촉' },
    { id: 'madai', name: '마대', short: '대', category: 'cavalry', faction: '촉' },
    { id: 'yanyan', name: '엄안', short: '엄', category: 'bow', faction: '촉' },
    { id: 'fazheng', name: '법정', short: '법', category: 'strategist', faction: '촉' },
    { id: 'zhoutai', name: '주태', short: '주', category: 'sword', faction: '오' },
    { id: 'huanggai', name: '황개', short: '개', category: 'sword', faction: '오' },
    { id: 'lingtong', name: '능통', short: '능', category: 'spear', faction: '오' },
    { id: 'sunshangxiang', name: '손상향', short: '상', category: 'bow', faction: '오' },
    { id: 'huaxiong', name: '화웅', short: '화', category: 'sword', faction: '군웅' },
    { id: 'gaoshun', name: '고순', short: '고', category: 'spear', faction: '군웅' },
    { id: 'zhangxiu', name: '장수', short: '수', category: 'spear', faction: '군웅' },
    { id: 'wenchou', name: '문추', short: '문', category: 'cavalry', faction: '군웅' },
    { id: 'mateng', name: '마등', short: '등', category: 'cavalry', faction: '군웅' },
    { id: 'zhangren', name: '장임', short: '임', category: 'bow', faction: '군웅' },
    { id: 'huangzu', name: '황조', short: '조', category: 'bow', faction: '군웅' },
    { id: 'chengong', name: '진궁', short: '진', category: 'strategist', faction: '군웅' },
    { id: 'gimsimin', name: '김시민', short: '시민', category: 'bow', faction: '조선' },
    { id: 'yieokgi', name: '이억기', short: '억기', category: 'bow', faction: '조선' },
    { id: 'byeonijung', name: '변이중', short: '이중', category: 'bow', faction: '조선' },
    { id: 'gimdeokryeong', name: '김덕령', short: '덕령', category: 'sword', faction: '조선' },
    { id: 'jeongun', name: '정운', short: '정운', category: 'sword', faction: '조선' },
    { id: 'samyeong', name: '사명대사', short: '사명', category: 'spear', faction: '조선' },
    { id: 'jeonggiryong', name: '정기룡', short: '기룡', category: 'cavalry', faction: '조선' },
    { id: 'ryuseongnyong', name: '류성룡', short: '성룡', category: 'strategist', faction: '조선' },
    { id: 'ijangson', name: '이장손', short: '장손', category: 'strategist', faction: '조선' },
    { id: 'hanzo', name: '핫토리 한조', short: '한조', category: 'sword', faction: '일본' },
    { id: 'masakage', name: '야마가타 마사카게', short: '마사', category: 'cavalry', faction: '일본' },
    { id: 'naomasa', name: '이이 나오마사', short: '나오', category: 'cavalry', faction: '일본' },
    { id: 'magoichi', name: '사이카 마고이치', short: '마고', category: 'bow', faction: '일본' },
    { id: 'katsuie', name: '시바타 가쓰이에', short: '가쓰', category: 'spear', faction: '일본' },
    { id: 'kansuke', name: '야마모토 간스케', short: '간스', category: 'strategist', faction: '일본' },
    // 2026-11-14 (roster 2)
    { id: 'xushu', name: '서서', short: '서서', category: 'strategist', faction: '촉' },
    { id: 'wangping', name: '왕평', short: '왕평', category: 'spear', faction: '촉' },
    { id: 'huangyueying', name: '황월영', short: '월영', category: 'bow', faction: '촉' },
    { id: 'guanping', name: '관평', short: '관평', category: 'cavalry', faction: '촉' },
    { id: 'chengpu', name: '정보', short: '정보', category: 'spear', faction: '오' },
    { id: 'gyebaek', name: '계백', short: '계백', category: 'sword', faction: '조선' },
    { id: 'toshiie', name: '마에다 도시이에', short: '도시이에', category: 'spear', faction: '일본' },
    { id: 'masamune', name: '다테 마사무네', short: '마사무네', category: 'cavalry', faction: '일본' },
    { id: 'musashi', name: '미야모토 무사시', short: '무사시', category: 'sword', faction: '일본' },
    { id: 'mitsuhide', name: '아케치 미쓰히데', short: '미쓰히데', category: 'bow', faction: '일본' },
  ],
};

// Look (renderer only).
export const LOOK = {
  tilePx: 56,
  categoryColor: {
    sword: 0xf08c2e,
    spear: 0x3fae4a,
    cavalry: 0xd8403a,
    bow: 0x3d7fe0,
    strategist: 0x9a52d6,
  } as Record<Category, number>,
  tierRingColor: [0x9e9e9e, 0xe0e0e0, 0x6fd3ff, 0xffd34d, 0xff7a3d, 0xff3df0],
  factionColor: [0xc9a227, 0x6b4a3a, 0x3a5a8c, 0x2f7d5b, 0x8c3a6a, 0x4a5a78, 0xa0703f, 0xd9a03a, 0xc9a227, 0x8a1f2a], // 몽고군: deep blue-grey (gold trim on the sprites); 병마용: clay; 제천대성: gold; 산해경: gold (as before); 백귀야행: hell red
  // generals' special factions (GeneralDef.faction): badge color on the unit card
  generalFaction: { 위: '#3b5478', 촉: '#4b7552', 오: '#8e3a2f', 군웅: '#77746c', 조선: '#1f8f9f', 일본: '#9b3b4e' } as Record<string, string>, // = src/game/kingdoms.ts
  // damage number color by counter index (same order as BALANCE.counter)
  damageColor: ['#ffffff', '#ff4d4d', '#ffb347', '#9ec5ff', '#7a8aa0'],
};

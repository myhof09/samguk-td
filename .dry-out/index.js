var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.ts
import { DurableObject } from "cloudflare:workers";

// ../config/balance.ts
var CATEGORIES = ["sword", "spear", "cavalry", "bow", "strategist"];
var TIERS = ["normal", "skilled", "elite", "rare", "legend", "ancient"];
var FIRST_GENERAL_TIER = 3;
var BALANCE = {
  ticksPerSecond: 20,
  map: {
    gridW: 7,
    gridH: 5,
    zoneGap: 3,
    // columns between the loops: center cells | corridor | center cells
    corridorExtraRows: 3
    // the corridor continues this many rows below the loops; castle in the last row
  },
  castle: {
    hp: 100,
    // every enemy that reaches the castle deals its tier's full amount (clumps are not split: 5 normals = 10).
    // 2026-10-30: every non-boss x2 (was 1 / 2 / 2 / 4); bosses unchanged
    damageByEnemyTier: { normal: 2, rare: 4, elite: 4, legend: 8, boss: 60 }
  },
  // Bosses resist control and cannot be executed (applies to every current and future effect).
  boss: {
    controlFactor: 0.3,
    // stop / freeze / stun / slow: duration AND strength x0.3
    executeImmune: true,
    // counters against a boss: the effect of BALANCE.counter is this many times stronger (+60% -> +120%,
    // -40% -> -80%), never below counterFloor of the damage
    counterScale: 2,
    counterFloor: 0.1
  },
  center: {
    maxUnitsPerTeam: 3,
    // shared center cells along the corridor
    lockSeconds: 60
    // after moving in, the unit cannot be moved out, merged or sold
  },
  team: {
    startCoins: 25,
    barracksSlots: 9
  },
  draw: {
    cost: 5,
    // weights per unit tier (normal, skilled, elite, rare, legend, ancient), in percent
    tierWeights: [40, 30, 20, 8, 1.5, 0.5]
  },
  merge: {
    count: 3,
    // weights for tier gain 0, +1, +2, +3, in percent, by the materials' tier (일반, 숙련; 정예 and up: the last row);
    // past 고대 counts as 고대
    tierGainByTier: [
      [0, 90, 9, 1],
      [0, 90, 9, 1],
      [0, 90, 9, 1]
    ],
    // (2026-10-28: no "same tier" result any more; that share moved to +1)
    keepCategory: true
    // false = result category fully random
    // any 3 units of the SAME TIER merge, soldiers and generals, whatever their category; the result's category is
    // the most common one among the 3 (all different: one of them, a seeded roll). 합성 panel row: every set of one
    // tier at once (merge order, padlocked / center-locked units left out); manual merge: the same rule.
  },
  // Counter multiplier by cycle distance (target index - attacker index) mod 5.
  counter: [1, 1.6, 1.25, 0.8, 0.6],
  units: {
    // single-target DPS of a ratio-1.0 unit (bow) per tier; damage per hit =
    // attackByTier * dpsRatio * cooldown * categoryMult (then upgrades, skills, counters)
    attackByTier: [1e3, 3e3, 9e3, 27e3, 81e3, 324e3],
    sellRefundByTier: [1, 2, 3, 8, 20, 50],
    // 2026-10-27: tiers 일반..전설 attack 1.14x faster and DPS x1.30 (each hit's damage corrects the cooldown's
    // rounding to whole ticks, so DPS is exactly x1.30); 고대: hits x0.80, speed unchanged; then 고대 hits x1.10 (0.88);
    // then 영웅 (rare) and 전설 (legend) generals' hits x0.80 (1.04), speed unchanged
    tierSpeed: [1.14, 1.14, 1.14, 1.14, 1.14, 1],
    tierDps: [1.3, 1.3, 1.3, 1.04, 1.04, 0.88],
    // Roles (cooldown s, range tiles). melee = road-side cells only.
    byCategory: {
      sword: { cooldown: 0.6, range: 1.5, melee: true, dpsRatio: 1.5 },
      // fast hits, top single-target DPS
      spear: { cooldown: 1.2, range: 1.8, melee: true, dpsRatio: 1.35, pierce: 2 },
      // slow hits that pierce 2 enemies
      cavalry: { cooldown: 0.4, range: 2.5, melee: false, dpsRatio: 1.2 },
      // medium range, very fast attacks
      bow: { cooldown: 1, range: 3.8, melee: false, dpsRatio: 1 },
      // longest range, medium DPS
      strategist: { cooldown: 1.5, range: 3, melee: false, dpsRatio: 0.6, splash: 0.9, slow: 0.3 }
      // area + slow (+armor down)
    },
    // Per-category damage multiplier, set by `npm run tune-categories` (balance tests in the simulator).
    categoryMult: { sword: 1.9, spear: 0.8, cavalry: 0.72, bow: 1.4, strategist: 0.6 },
    pierceGap: 1.2,
    // spear: extra targets must be within this many tiles of the main target
    strategistSlowTicks: 30,
    // strategist hits make the enemy take more damage for a while, from elite tier up
    armorDownByTier: [0, 0, 0.1, 0.15, 0.2, 0.25],
    armorDownTicks: 60
  },
  // Generals' skills (docs/generals.md). Starting values, not tuned. Seconds / tiles; chance = per hit.
  // Unspecified in the doc (my starting values): 장료 slow, 육손 chance/burn, 허저 numbers, 서황 chance,
  // 하후연 speed, 태사자 split damage, 공손찬 damage/reach, 노숙 coins, 여포 charge damage/reach, 주유 damage/burn.
  skills: {
    caocao: { cooldown: 12, haste: 0.37, seconds: 5 },
    // allies in his zone attack `haste` faster
    guanyu: { every: 3, mult: 1.6, reach: 0.5 },
    // every 3rd hit: 90-degree cone, range + reach
    lubu: { targets: 3, cooldown: 10, chargeMult: 6, chargeRange: 3.5 },
    // 항우 (2026-10-28): 역발산기개세 = every hit sweeps ALL enemies in his range in the 90-degree cone toward the target
    // (instead of a spear's 2), x mult each; 파부침주 = +lowCastle x (1 - castle HP share) (full castle +0, empty +lowCastle)
    xiangyu: { mult: 1.3, lowCastle: 0.4 },
    zhouyu: { cooldown: 15, mult: 2.3, radius: 0.9, step: 1, burnSeconds: 4, burnDps: 0.5 },
    // 3 bursts along the road
    zhugeliang: { cooldown: 5, radius: 2.5, seconds: 2.5 },
    // freeze (2026-10-29: cooldown 11 -> 5)
    // 천자총통 every `cooldown` s: an iron ball on the densest group in range (splash); every chargeEvery-th shot also
    // 거북선 돌격: the ship rams down the road (enemies within chargeRange) and pushes them back
    yisunsin: { cooldown: 4, cannonMult: 2.1, cannonRadius: 0.9, chargeEvery: 3, chargeMult: 3, chargeRange: 3, knockback: 0.4 },
    liubei: { allyDamage: 0.15 },
    // 8 neighbours
    zhangliao: { seconds: 5, mult: 1.5, slow: 0.3, slowSeconds: 1.5 },
    // first seconds of each round
    zhangfei: { cooldown: 12, seconds: 1.5 },
    // stun in his attack range
    sunce: { chance: 0.45, mult: 3.5 },
    zhaoyun: { width: 0.45 },
    // pierce: everything within this distance of the line through the target
    machao: { mult: 9 },
    // vs elite, legend, boss (2026-10-29: 3 -> 9, generals balance pass)
    simayi: { cooldown: 10, radius: 1.8, vuln: 0.25, seconds: 6 },
    luxun: { chance: 0.25, chain: 4, jump: 1.5, burnSeconds: 3, burnDps: 0.4 },
    xiahoudun: { below: 0.09 },
    // execute (not bosses)
    xuchu: { cooldownMult: 2, mult: 2.5, knockback: 0.3 },
    weiyan: { mult: 1.8 },
    // targets the highest HP, x mult vs rare and above (2026-10-29: 1.05 -> 1.8)
    ganning: { chance: 0.1, seconds: 0.5 },
    // stun
    dianwei: { hits: 2, second: 0.4 },
    // every attack hits twice; the second hit deals this share
    zhanghe: { perStack: 0.4, maxStacks: 3 },
    xuhuang: { chance: 0.8, vuln: 0.2, seconds: 4 },
    // 2026-10-29: chance 0.25 -> 0.8 (vuln is also 고순 / 강유's armor break: unchanged)
    xiahouyuan: { speed: 1.2 },
    huangzhong: { chance: 0.85, mult: 3, range: 2 },
    taishici: { extra: 2, mult: 0.85 },
    yanliang: { mult: 6 },
    // first hit on each enemy
    gongsunzan: { cooldown: 7, mult: 5, range: 4 },
    sunjian: { coins: 1, maxPerRound: 3 },
    // per enemy (a clump shares it like its kill coins); at most maxPerRound a round per team (2 손견: still 3)
    lumeng: { perRound: 0.06, max: 1.8 },
    lusu: { coins: 1 },
    // per round end while on the field
    guojia: { slow: 0.25 },
    // aura in his range; next-wave preview with exact counts
    // ---- 2026-10-27: 22 more generals, tuned so each is within +-15% of its tier average against a dummy wave
    // (scripts/dummy-tiers.ts at 20000 and 200000 HP, averaged; only the cells each general may stand on)
    jiangwei: { cooldown: 6, mult: 8, len: 3.5, width: 0.45, breakSeconds: 3 },
    // 강유: line thrust + armor break
    sunquan: { bowBonus: 0.15, mult: 1.7 },
    // 2026-10-29: mult 1.2 -> 1.7; 손권: every bow ally in his zone hits harder (him too)
    jiaxu: { cooldown: 10, radius: 1.8, seconds: 5, burnDps: 0.5, mult: 1.8 },
    // 가후: poison cloud (mark + poison)
    pangde: { base: 1.8, max: 0.5 },
    // 2026-10-29: base 1.2 -> 1.8; 방덕: + base, + up to max as the castle loses HP
    caoren: { slow: 0.3, seconds: 1, mult: 1.4 },
    // 조인: every hit slows
    xunyu: { haste: 0.12, mult: 3.6 },
    // 순욱: 8 neighbours attack faster
    pangtong: { link: 3, share: 0.5, jump: 2, base: 1.5 },
    // 방통: hits spread to linked enemies
    madai: { seconds: 0.5, mult: 2.8 },
    // 2026-10-29: mult 2.1 -> 2.8; 마대: first hit on each enemy stuns
    yanyan: { range: 1.5, mult: 1.4 },
    // 엄안: longer range
    fazheng: { cooldown: 8, radius: 1.5, mult: 4, armor: 0.3, seconds: 5, base: 1.5 },
    // 법정: burst + armor down
    zhoutai: { guard: 0.5, mult: 0.8 },
    // 주태: enemies he hit deal half castle damage (not bosses)
    huanggai: { burnSeconds: 3, burnDps: 0.15, base: 0.85 },
    // 2026-10-29: base 0.6 -> 0.85; 황개: every hit sets the target on fire
    lingtong: { mult: 1.3 },
    // 능통: no counter penalty
    sunshangxiang: { every: 4, extra: 3, mult: 1.2 },
    // 2026-10-29: mult 0.4 -> 1.2; 손상향: every 4th shot also hits 3 more enemies
    huaxiong: { perKill: 0.03, max: 0.3, base: 1.05 },
    // 2026-10-29: base 0.8 -> 1.05; 화웅: + per kill this round
    gaoshun: { pierce: 2, breakSeconds: 1.5, mult: 1 },
    // 고순: 함진영 pierce + armor break
    zhangxiu: { below: 0.6, mult: 1.6, base: 1.4 },
    // 장수: vs wounded enemies
    wenchou: { radius: 1, mult: 0.8, base: 2.45 },
    // 2026-10-29: base 2.1 -> 2.45; 문추: a kill bursts around the fallen enemy
    mateng: { chance: 0.5, base: 1.9 },
    // 2026-10-29: base 1.6 -> 1.9; 마등: a second full hit
    zhangren: { mult: 2.2, base: 1.2 },
    // 장임: vs strategist enemies
    huangzu: { mult: 1.8, base: 1.5 },
    // 황조: vs cavalry enemies
    chengong: { splash: 1.6, mult: 1.35 }
    // 진궁: wider splash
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
    chance: { "\uD558\uD6C4\uB3C8": 1033e-6, "\uD5C8\uC800": 2033e-6, "\uC704\uC5F0": 3267e-6, "\uAC10\uB155": 2667e-6, "\uC804\uC704": 1633e-6, "\uC7A5\uD569": 48e-4, "\uC11C\uD669": 633e-6, "\uD558\uD6C4\uC5F0": 1567e-6, "\uD669\uCDA9": 1033e-6, "\uD0DC\uC0AC\uC790": 13e-4, "\uC548\uB7C9": 1833e-6, "\uACF5\uC190\uCC2C": 15e-4, "\uC190\uACAC": 1033e-6, "\uC5EC\uBABD": 367e-6, "\uB178\uC219": 5e-4, "\uACFD\uAC00": 533e-6, "\uBC29\uB355": 49e-4, "\uC870\uC778": 1167e-6, "\uC21C\uC6B1": 367e-6, "\uBC29\uD1B5": 633e-6, "\uB9C8\uB300": 1733e-6, "\uC5C4\uC548": 2e-3, "\uBC95\uC815": 5e-4, "\uC8FC\uD0DC": 4233e-6, "\uD669\uAC1C": 12e-4, "\uB2A5\uD1B5": 1633e-6, "\uC190\uC0C1\uD5A5": 967e-6, "\uD654\uC6C5": 2167e-6, "\uACE0\uC21C": 833e-6, "\uC7A5\uC218": 1467e-6, "\uBB38\uCD94": 24e-4, "\uB9C8\uB4F1": 2267e-6, "\uC7A5\uC784": 1633e-6, "\uD669\uC870": 1167e-6, "\uC9C4\uAD81": 1033e-6, "\uC720\uBE44": 633e-6, "\uC7A5\uB8CC": 4e-4, "\uC7A5\uBE44": 733e-6, "\uC190\uCC45": 7e-4, "\uC870\uC6B4": 1e-3, "\uB9C8\uCD08": 1233e-6, "\uC0AC\uB9C8\uC758": 3e-4, "\uC721\uC190": 333e-6, "\uAC15\uC720": 2e-4, "\uC190\uAD8C": 733e-6, "\uAC00\uD6C4": 267e-6, "\uC870\uC870": 367e-6, "\uAD00\uC6B0": 167e-6, "\uC5EC\uD3EC": 167e-6, "\uD56D\uC6B0": 1e-4, "\uC8FC\uC720": 233e-6, "\uC81C\uAC08\uB7C9": 167e-6, "\uC774\uC21C\uC2E0": 2e-4 }
  },
  // 진영 시너지: N generals of one kingdom on a player's field (N >= from, units not names) -> EVERY unit on the map
  // (both players, soldiers too) gets the kingdom's bonus, N x perGeneral (5 -> 5%, 9 -> 9%); two players' bonuses of
  // one kingdom add up. All four are worth about +N% damage:
  //   촉 공격력 +N% · 위 공격 속도 +N% · 오 스킬 쿨다운 N% 빠름 + 확률 스킬 발동률 x(1+N%) · 군웅 N% 확률로 치명타 x2
  synergy: {
    from: 3,
    perGeneral: 0.01,
    kingdoms: ["\uC704", "\uCD09", "\uC624", "\uAD70\uC6C5"],
    anyKingdom: ["\uC870\uC120"],
    // 이순신: counts +1 in every kingdom's count
    effect: { \uCD09: "atk", \uC704: "speed", \uC624: "skill", \uAD70\uC6C5: "crit" },
    critMult: 2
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
    refundRate: 0.8,
    // refund of the highest level: this share of what it cost, rounded down
    // 2-player games: the three lines are the team's (both players' units get every level); either player buys the
    // next level with their own gold at this x the price above (rounded to a whole coin); only the buyer of the top
    // level may refund it (the coins back to them). One level per line per tick (no double buy). 4-player: per player.
    sharedPriceMult: 1
    // the same price as alone (was 5 / 3, then briefly 1.1)
  },
  rounds: {
    // 70 rounds: surviving round 60 (추악) is a CLEAR (records as before), then the 몽고군 invade (61-70); the
    // round-70 boss 징기스칸 defeated = 완전 정복
    total: 90,
    // 61-70 몽고군, 71-80 진시황의 병마용 (80 진시황: 완전 정복), 81-90 제천대성 손오공
    clearRound: 60,
    seconds: 40,
    prepSeconds: 5,
    // before round 1
    bossEvery: 10,
    // the round's income per team (no flat payment): spread over that side's enemies of the round as kill coins
    // (hundredths, exact), so killing everything earns the same as the old flat allowance
    allowanceBase: 5,
    allowancePerRound: 0,
    advanceSeconds: 3,
    // a cleared wave: the next round starts this long after the last enemy is gone
    // 2인 경쟁: the next round starts (for both) advanceSeconds after EITHER player cleared their current wave, but
    // never earlier than vsMinSeconds into the round; while a player has vsMaxBacklog or more unfinished waves on
    // their road, no round starts (the timer included) until they are down to one
    vsMinSeconds: 15,
    vsMaxBacklog: 2,
    flatAllowanceRounds: 5,
    // rounds 1-5: the round's income is paid at round start (an early leak must not snowball)
    // enemies per side per normal round = base + perRound * (round - 1)
    enemiesBase: 10,
    enemiesPerRound: 0.25,
    spawnIntervalSeconds: 1,
    // one clump per interval
    // WAVE_DENSITY: enemies per base enemy, by round (index 0 = round 1; the last value holds for later rounds).
    // A base enemy becomes a clump of this many (rounded over the wave); its HP and kill coins are split between
    // them (castle damage is not: each enemy deals castle.damageByEnemyTier). Boss rounds: one boss.
    waveDensity: [1, 1, 1, 1, 3, 3.4, 3.8, 4.2, 4.6, 5],
    clumpGapTicks: 2,
    // ticks between the enemies of one clump
    mainCategoryShare: 0.75,
    // rest of the wave is random category
    // per-enemy chance of rarer tier: base + perRound * (round - 1)
    tierChance: {
      rare: { base: 0.03, perRound: 6e-3, fromRound: 3 },
      elite: { base: 0.02, perRound: 5e-3, fromRound: 12 },
      legend: { base: 0.01, perRound: 3e-3, fromRound: 25 }
    }
  },
  enemies: {
    // 2026-10-30 difficulty: every enemy's HP (every tier, bosses too; co-op, 4-player and 2인 경쟁 alike) x the band's
    // multiplier, on top of everything below: [first round, multiplier], the last one that applies (rounds 1-29 x1;
    // 80 x1.1 too, so 81 is not weaker than 79; 81-90 (제천대성, 손오공 included) x1.1 x1.2 = x1.32). The 몽고군 / 병마용 /
    // 제천대성 rounds built from earlier rounds use those rounds' HP WITHOUT the band, so each band applies once.
    hpBand: [[30, 1.1], [40, 1], [50, 1.1], [60, 1.13], [70, 1.1], [81, 1.32]],
    // 2026-10-30 (later): every enemy of every round and mode x hpAll, on top of everything (applied once, like the band)
    hpAll: 1.05,
    // hp = baseHp * (1 + linear*(r-1) + quad*(r-1)^2) * tierHp * hpMult
    baseHp: 1e4,
    // single difficulty: overall enemy HP multiplier, set by `npm run tune` (greedy bot clear rate ~5%, hell level)
    hpMult: 3,
    hpLinear: 1.8,
    hpQuad: -0.016,
    // per-round HP shaping on top of the formula: [round, multiplier] points, linear in between (balance pass:
    // keeps the share of games lost per round even)
    // rounds 1-19 (2026-10-27): HP grows smoothly, 3.62 + 22.62 * ((r-2)/17)^1.2 in formula units, below the old
    // curve (whose wall was rounds 6-10) and meeting it at round 19; the round-10 boss eased by the same ratio
    hpCurve: [[1, 1], [2, 1.3], [3, 0.965], [4, 0.856], [5, 0.811], [6, 0.792], [7, 0.787], [8, 0.788], [9, 0.794], [10, 0.283], [11, 0.814], [12, 0.826], [13, 0.839], [14, 0.853], [15, 0.868], [16, 0.883], [17, 0.898], [18, 0.914], [19, 0.93], [20, 0.6], [21, 0.8], [25, 0.82], [29, 0.81], [30, 0.88], [31, 0.85], [39, 0.94], [40, 1.4], [41, 1], [49, 1.05], [50, 1.8], [51, 1.25], [59, 1.32], [60, 2.4]],
    // the last rounds: these exact factors on top of the curve (round 60 includes the final boss)
    hpFinal: { 55: 1.05, 56: 1.06, 57: 1.07, 58: 1.08, 59: 1.09, 60: 1.15 },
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
    tierHp: { normal: 1, rare: 3, elite: 7, legend: 16, boss: 11 },
    speed: { normal: 2, rare: 1.9, elite: 1.8, legend: 1.7, boss: 1.3 },
    // tiles/s
    // per enemy category, on top of everything else (2-player and 4-player, bosses and 몽고군 included; 2026-10-28)
    categorySpeed: { cavalry: 1.1 },
    // faster late rounds (bosses too): [from, to, factor]; the 몽고군 (61-70) use mongol.speedMult instead
    speedByRound: [
      [40, 50, 1.1],
      [51, 60, 1.2]
    ],
    killCoins: { normal: 0, rare: 1, elite: 1, legend: 2, boss: 5 }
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
    60: [0, 0, 60, 30, 5, 5],
    // 추악: the game goes on into the 몽고군 rounds
    70: [0, 0, 60, 30, 5, 5],
    // 징기스칸 (몽고 격퇴): the game goes on into the 병마용 rounds
    80: [0, 0, 60, 30, 5, 5],
    // 진시황: the game goes on into the 제천대성 rounds
    90: [0, 0, 60, 30, 5, 5]
    // 손오공 (완전 정복: the end of the game)
  },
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
    faction: 6
    // index in factions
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
    faction: 7,
    // index in factions
    kinds: {
      monkey: { tier: "normal", hp: 0.7, speed: 1.3 },
      // 화과산 원숭이병
      ox: { tier: "normal", hp: 1, speed: 1 },
      // 소머리 요괴병
      trick: { tier: "rare", hp: 0.6, speed: 1 },
      // 둔갑 요괴
      bull: { tier: "elite", hp: 1.5, speed: 0.9 }
      // 우마왕
    },
    imp: { count: 2, hpShare: 0.3, leak: 2 },
    // 작은 요괴 (from a 둔갑 요괴); 2026-10-30: leak 1 -> 2
    bossMult: 1.4,
    // 손오공's HP / 진시황's
    staff: { every: 10, warn: 1, radius: 2, seal: 1.5, max: 9 },
    // 여의봉 (max: generals sealed at most, the nearest)
    peach: { below: 0.3, heal: 0.15 }
    // 반도 복숭아
  },
  mongol: {
    from: 61,
    mirror: 10,
    hpMult: 1.2,
    // 1.5, then x0.80 (2026-10-27)
    speedMult: 1.5,
    mainCategory: "cavalry",
    faction: 5
    // index in factions
  },
  bot: {
    upgradeMinPower: 5e4,
    // greedy bot: upgrades the group with most field attack once it has this much
    centerFromFieldUnits: 15
    // greedy bot fills the center line once its zone has this many units
  },
  // 2-player games only (the 4-player map keeps team.startCoins and the plain enemy HP / speed): start gold, enemy HP x
  // the last hpSteps entry reached (bosses excluded; on top of every other HP factor, 몽고군 included) and enemy speed
  // x speedMult from round speedFrom (bosses included; on top of speedByRound / 몽고군)
  duo: {
    startCoins: 100,
    hpSteps: [[21, 1.5], [41, 2], [61, 2.5]],
    speedFrom: 51,
    speedMult: 1.1,
    lateHpFrom: 40,
    // from this round on (to 70) every enemy's HP x lateHpMult: soldiers, bosses, 몽고군, 징기스칸
    lateHpMult: 0.9
  },
  // 도원결의 (2-player and 4-player): 유비, 관우 and 장비 on one player's field (any tier, center line included) at once:
  // the three of them deal atk more damage while they stay together
  oath: { generals: ["liubei", "guanyu", "zhangfei"], atk: 0.05 },
  // 악래와 호치 (2-player and 4-player): 조조, 전위 and 허저 on one player's field (any tier, center line included) at
  // once: the three of them attack speed more while they stay together (exactly: the cooldown in whole ticks, the
  // rounding made up for in each hit's damage)
  guard: { generals: ["caocao", "dianwei", "xuchu"], speed: 0.06 },
  // 강동의 호랑이 (2-player and 4-player): 손견, 손책 and 손권 on one player's field (any tier, center line included) at
  // once: the three of them get this chance of a critical hit (x synergy.critMult, the 군웅 crit; added to a 군웅
  // synergy's chance; 손책's 소패왕 proc as before)
  tiger: { generals: ["sunjian", "sunce", "sunquan"], crit: 0.05 },
  // 오호대장군(五虎大將軍) (2-player and 4-player): 관우, 장비, 조운, 마초 and 황충 on one player's field (any tier, center
  // line included) at once: each of the five gets his own buff while all five stay (on top of 도원결의 for 관우 / 장비):
  // atk = attack damage, crit = critical-hit chance (the 군웅 crit, added), speed = attack speed (exact, as 악래와 호치),
  // range = attack range
  five: {
    generals: ["guanyu", "zhangfei", "zhaoyun", "machao", "huangzhong"],
    atk: { guanyu: 0.09 },
    crit: { zhangfei: 0.15 },
    speed: { zhaoyun: 0.15, huangzhong: 0.2 },
    range: { machao: 0.2 }
  },
  // the 4-player co-op map (src/map4): each zone's wave = the full 2-player per-side wave (waveShare 1: same counts, HP,
  // tier chances, clumps); boss rounds: one boss per zone (4), each 50% of the 2-player boss's HP, walking its zone's
  // 1.5 laps then the shared road (castle damage 60 each), its player's reward; each player's round income: allowance (2-player: rounds.allowanceBase)
  coop4: {
    waveShare: 1,
    allowance: 10,
    roundSeconds: 33,
    // a round (wave) of the 4-player map; 2-player games: rounds.seconds (2026-10-28: 35 -> 33)
    hpMult: 1.1,
    // every enemy of the 4-player map, every round, bosses included (2026-10-28)
    // late rounds on top of hpMult, every enemy (bosses, 몽고군, 징기스칸 too): from round N x k (the last step that applies)
    hpSteps: [[40, 1.1], [50, 1.2]],
    speedMult: 1.1,
    // the same: every enemy's speed (bosses: bossSpeedMult on top)
    bossHpMult: 1.5,
    // every boss of the 4-player map (징기스칸 included): HP x this, speed x bossSpeedMult (2026-10-28)
    bossSpeedMult: 1.1,
    // 공동 창고: deposits any time; a player takes only gold the OTHER players put in, at most takePerRound a round
    takePerRound: 10
  },
  // 진영 통일 (2-player and 4-player): all 13 generals of one kingdom on the fields of the whole team at once (every
  // player's field, 4-player shared-road units too; 이순신 does not count) -> every unit of every player, soldiers too,
  // while it lasts. Stacks with the 진영 시너지 and the other events.
  realm: {
    kingdoms: ["\uC704", "\uCD09", "\uC624", "\uAD70\uC6C5"],
    names: { \uC704: "\uCC9C\uD558\uD1B5\uC77C\uC758 \uD328\uC5C5", \uCD09: "\uD55C\uC2E4 \uBD80\uD765", \uC624: "\uC801\uBCBD\uB300\uD654", \uAD70\uC6C5: "\uAD70\uC6C5\uD560\uAC70" },
    speed: 0.2,
    // 위: attack speed (exact: whole-tick cooldown, the rounding made up for in the hit)
    atk: 0.2,
    // 촉: attack damage
    crit: 0.2,
    // 군웅: critical-hit chance (synergy.critMult damage), added to the others
    // 오 적벽대화: a fire wave along every enemy path (every zone and the shared road) burns every enemy on the map:
    // one wave = mult x a 주유 skill hit (his hit with everything on him, no counters), bosses x bossMult. The first
    // wave `first` s after it turns on (after the banner), then every `every` s while it lasts.
    fire: { first: 3, every: 20, mult: 2, bossMult: 0.5 }
  },
  // 조합 (2-player and 4-player): every member on ONE player's field (any tier, center line and 4-player shared-road
  // units included) -> each member its own effect (the 4-member ones) or the group's (the 3-member ones), while it
  // lasts; off when one leaves. All effects local; bosses are immune to crowd control (조인's seal: bossSeconds).
  // Timers: `every` seconds, the first one `every` after it turns on. Damage factors: x that member's hit (hitBase, no
  // crit), tuned against a dummy wave (scripts/dummy-combos.ts): a 4-member effect ~+15-20% of that general's damage,
  // a 3-member event ~+10% of the three's.
  combos: {
    dudu: {
      name: "\uB3D9\uC624 4\uB300 \uB3C4\uB3C5",
      han: "\u6771\u5433\u90FD\u7763",
      kingdom: "\uC624",
      members: ["zhouyu", "lusu", "lumeng", "luxun"],
      zhouyu: { every: 12, mult: 0.7, points: 5, step: 1, radius: 0.9 },
      // fire whirlwind along a stretch of road
      lusu: { every: 15, n: 3, vuln: 0.2, seconds: 4 },
      // the 3 strongest enemies in his zone take more damage
      lumeng: { every: 10, mult: 15 },
      // a dash strike on the strongest enemy in range
      luxun: { chain: 3, jump: 1.5, burnSeconds: 3, burnDps: 0.25 }
      // his basic hits set fire that chains to 3 more
    },
    zongqin: {
      name: "\uC870\uC528\xB7\uD558\uD6C4\uC528 \uC885\uCE5C",
      han: "\u66F9\u590F\u5B97\u89AA",
      kingdom: "\uC704",
      members: ["caocao", "xiahoudun", "xiahouyuan", "caoren"],
      caocao: { every: 15, n: 3, mult: 2.1 },
      // lightning on the 3 highest-HP enemies in his zone
      xiahoudun: { below: 0.12 },
      // execute below this (was skills.xiahoudun.below; bosses immune)
      xiahouyuan: { every: 8, mult: 0.75, radius: 1 },
      // arrow rain on the densest group in range
      caoren: { every: 20, radius: 2, seconds: 1.5, bossSeconds: 0.5 }
      // 팔괘 seal: everyone on it rooted
    },
    wuzi: { name: "\uC624\uC790\uC591\uC7A5", han: "\u4E94\u5B50\u826F\u5C07", kingdom: "\uC704", members: ["zhangliao", "zhanghe", "xuhuang"], every: 15, mult: 0.32, len: 3, width: 0.7 },
    weimou: { name: "\uC704\uC758 \uBAA8\uC0AC", han: "\u9B4F\u4E4B\u8B00\u58EB", kingdom: "\uC704", members: ["xunyu", "guojia", "simayi"], every: 18, radius: 0.8, seconds: 1.5 },
    zhinang: { name: "\uCD09\uD55C\uC758 \uC9C0\uB0AD", han: "\u8700\u6F22\u667A\u56CA", kingdom: "\uCD09", members: ["zhugeliang", "pangtong", "fazheng"], every: 20, radius: 3, slow: 0.4, seconds: 3 },
    // the maze slows on top of other slows
    beifa: { name: "\uBD81\uBC8C\uC758 \uC120\uBD09", han: "\u5317\u4F10\u5148\u92D2", kingdom: "\uCD09", members: ["jiangwei", "weiyan", "madai"], every: 12, bolts: 10, mult: 1.5 },
    zhongchen: { name: "\uAC15\uB3D9\uC758 \uCDA9\uC2E0", han: "\u6C5F\u6771\u5FE0\u81E3", kingdom: "\uC624", members: ["huanggai", "zhoutai", "taishici"], leak: 0.25 },
    haojie: { name: "\uAC15\uB3D9\uC758 \uD638\uAC78", han: "\u6C5F\u6771\u8C6A\u5091", kingdom: "\uC624", members: ["ganning", "lingtong", "sunshangxiang"], every: 15, mult: 0.25, len: 4, width: 0.8 },
    xiapi: { name: "\uD558\uBE44\uC131\uC758 \uB9F9\uC138", han: "\u4E0B\u90B3\u4E4B\u76DF", kingdom: "\uAD70\uC6C5", members: ["lubu", "gaoshun", "chengong"], every: 15, vuln: 0.25, seconds: 3 },
    hebei: { name: "\uD558\uBD81 \uC81C\uD328", han: "\u6CB3\u5317\u5236\u9738", kingdom: "\uAD70\uC6C5", members: ["yanliang", "wenchou", "gongsunzan"], every: 12, mult: 1.4, radius: 1.2 },
    xiliang: { name: "\uC11C\uB7C9\uC758 \uBC14\uB78C", han: "\u897F\u6DBC\u4E4B\u98A8", kingdom: "\uAD70\uC6C5", members: ["jiaxu", "zhangxiu", "mateng"], every: 15, slow: 0.3, seconds: 3, mult: 0.4 }
  },
  factions: ["\uD669\uAC74\uC801", "\uB3D9\uD0C1\uAD70", "\uC6D0\uC18C\uAD70", "\uB0A8\uB9CC", "\uC624\uD658", "\uBABD\uACE0\uAD70", "\uBCD1\uB9C8\uC6A9", "\uC81C\uCC9C\uB300\uC131"],
  factionCycle: 5
  // rounds 1-60 cycle through the first five; 몽고군 only in 61-70
};
var SOLDIERS = {
  sword: ["\uB3C4\uBD80\uC218", "\uC30D\uAC80\uBCD1", "\uB2E8\uC591\uBCD1"],
  spear: ["\uCC3D\uBCD1", "\uC7A5\uCC3D\uBCD1", "\uD568\uC9C4\uC601"],
  cavalry: ["\uACBD\uAE30\uBCD1", "\uCCA0\uAE30\uBCD1", "\uD638\uD45C\uAE30"],
  bow: ["\uAD81\uBCD1", "\uC5F0\uB178\uBCD1", "\uC120\uB4F1\uC0AC"],
  strategist: ["\uC11C\uC0DD", "\uCC45\uC0AC", "\uBAA8\uC0AC"]
};
var SOLDIER_SHORT = {
  sword: ["\uB3C4", "\uC30D", "\uB2E8"],
  spear: ["\uCC3D", "\uC7A5", "\uD568"],
  cavalry: ["\uACBD", "\uCCA0", "\uD638"],
  bow: ["\uAD81", "\uC5F0", "\uC120"],
  strategist: ["\uC11C", "\uCC45", "\uBAA8"]
};
var GENERALS = {
  ancient: [
    { id: "caocao", name: "\uC870\uC870", short: "\uC870\uC870", category: "sword", faction: "\uC704" },
    { id: "guanyu", name: "\uAD00\uC6B0", short: "\uAD00\uC6B0", category: "spear", faction: "\uCD09" },
    { id: "lubu", name: "\uC5EC\uD3EC", short: "\uC5EC\uD3EC", category: "cavalry", faction: "\uAD70\uC6C5" },
    { id: "xiangyu", name: "\uD56D\uC6B0", short: "\uD56D\uC6B0", category: "spear", faction: "\uAD70\uC6C5" },
    { id: "zhouyu", name: "\uC8FC\uC720", short: "\uC8FC\uC720", category: "bow", faction: "\uC624" },
    { id: "zhugeliang", name: "\uC81C\uAC08\uB7C9", short: "\uC81C\uAC08", category: "strategist", faction: "\uCD09" },
    { id: "yisunsin", name: "\uC774\uC21C\uC2E0", short: "\uC21C\uC2E0", category: "bow", faction: "\uC870\uC120" }
  ],
  legend: [
    { id: "liubei", name: "\uC720\uBE44", short: "\uC720\uBE44", category: "sword", faction: "\uCD09" },
    { id: "zhangliao", name: "\uC7A5\uB8CC", short: "\uC7A5\uB8CC", category: "sword", faction: "\uC704" },
    { id: "zhangfei", name: "\uC7A5\uBE44", short: "\uC7A5\uBE44", category: "spear", faction: "\uCD09" },
    { id: "sunce", name: "\uC190\uCC45", short: "\uC190\uCC45", category: "bow", faction: "\uC624" },
    { id: "zhaoyun", name: "\uC870\uC6B4", short: "\uC870\uC6B4", category: "cavalry", faction: "\uCD09" },
    { id: "machao", name: "\uB9C8\uCD08", short: "\uB9C8\uCD08", category: "cavalry", faction: "\uCD09" },
    { id: "simayi", name: "\uC0AC\uB9C8\uC758", short: "\uC0AC\uB9C8", category: "strategist", faction: "\uC704" },
    { id: "luxun", name: "\uC721\uC190", short: "\uC721\uC190", category: "strategist", faction: "\uC624" },
    { id: "jiangwei", name: "\uAC15\uC720", short: "\uAC15\uC720", category: "spear", faction: "\uCD09" },
    { id: "sunquan", name: "\uC190\uAD8C", short: "\uC190\uAD8C", category: "bow", faction: "\uC624" },
    { id: "jiaxu", name: "\uAC00\uD6C4", short: "\uAC00\uD6C4", category: "strategist", faction: "\uAD70\uC6C5" }
  ],
  rare: [
    { id: "xiahoudun", name: "\uD558\uD6C4\uB3C8", short: "\uB3C8", category: "sword", faction: "\uC704" },
    { id: "xuchu", name: "\uD5C8\uC800", short: "\uD5C8", category: "sword", faction: "\uC704" },
    { id: "weiyan", name: "\uC704\uC5F0", short: "\uC704", category: "sword", faction: "\uCD09" },
    { id: "ganning", name: "\uAC10\uB155", short: "\uAC10", category: "sword", faction: "\uC624" },
    { id: "dianwei", name: "\uC804\uC704", short: "\uC804", category: "spear", faction: "\uC704" },
    { id: "zhanghe", name: "\uC7A5\uD569", short: "\uD569", category: "spear", faction: "\uC704" },
    { id: "xuhuang", name: "\uC11C\uD669", short: "\uC11C", category: "spear", faction: "\uC704" },
    { id: "xiahouyuan", name: "\uD558\uD6C4\uC5F0", short: "\uC5F0", category: "bow", faction: "\uC704" },
    { id: "huangzhong", name: "\uD669\uCDA9", short: "\uD669", category: "bow", faction: "\uCD09" },
    { id: "taishici", name: "\uD0DC\uC0AC\uC790", short: "\uD0DC", category: "bow", faction: "\uC624" },
    { id: "yanliang", name: "\uC548\uB7C9", short: "\uC548", category: "cavalry", faction: "\uAD70\uC6C5" },
    { id: "gongsunzan", name: "\uACF5\uC190\uCC2C", short: "\uACF5", category: "cavalry", faction: "\uAD70\uC6C5" },
    { id: "sunjian", name: "\uC190\uACAC", short: "\uACAC", category: "cavalry", faction: "\uC624" },
    { id: "lumeng", name: "\uC5EC\uBABD", short: "\uBABD", category: "strategist", faction: "\uC624" },
    { id: "lusu", name: "\uB178\uC219", short: "\uB178", category: "strategist", faction: "\uC624" },
    { id: "guojia", name: "\uACFD\uAC00", short: "\uACFD", category: "strategist", faction: "\uC704" },
    { id: "pangde", name: "\uBC29\uB355", short: "\uBC29", category: "cavalry", faction: "\uC704" },
    { id: "caoren", name: "\uC870\uC778", short: "\uC778", category: "spear", faction: "\uC704" },
    { id: "xunyu", name: "\uC21C\uC6B1", short: "\uC6B1", category: "strategist", faction: "\uC704" },
    { id: "pangtong", name: "\uBC29\uD1B5", short: "\uD1B5", category: "strategist", faction: "\uCD09" },
    { id: "madai", name: "\uB9C8\uB300", short: "\uB300", category: "cavalry", faction: "\uCD09" },
    { id: "yanyan", name: "\uC5C4\uC548", short: "\uC5C4", category: "bow", faction: "\uCD09" },
    { id: "fazheng", name: "\uBC95\uC815", short: "\uBC95", category: "strategist", faction: "\uCD09" },
    { id: "zhoutai", name: "\uC8FC\uD0DC", short: "\uC8FC", category: "sword", faction: "\uC624" },
    { id: "huanggai", name: "\uD669\uAC1C", short: "\uAC1C", category: "sword", faction: "\uC624" },
    { id: "lingtong", name: "\uB2A5\uD1B5", short: "\uB2A5", category: "spear", faction: "\uC624" },
    { id: "sunshangxiang", name: "\uC190\uC0C1\uD5A5", short: "\uC0C1", category: "bow", faction: "\uC624" },
    { id: "huaxiong", name: "\uD654\uC6C5", short: "\uD654", category: "sword", faction: "\uAD70\uC6C5" },
    { id: "gaoshun", name: "\uACE0\uC21C", short: "\uACE0", category: "spear", faction: "\uAD70\uC6C5" },
    { id: "zhangxiu", name: "\uC7A5\uC218", short: "\uC218", category: "spear", faction: "\uAD70\uC6C5" },
    { id: "wenchou", name: "\uBB38\uCD94", short: "\uBB38", category: "cavalry", faction: "\uAD70\uC6C5" },
    { id: "mateng", name: "\uB9C8\uB4F1", short: "\uB4F1", category: "cavalry", faction: "\uAD70\uC6C5" },
    { id: "zhangren", name: "\uC7A5\uC784", short: "\uC784", category: "bow", faction: "\uAD70\uC6C5" },
    { id: "huangzu", name: "\uD669\uC870", short: "\uC870", category: "bow", faction: "\uAD70\uC6C5" },
    { id: "chengong", name: "\uC9C4\uAD81", short: "\uC9C4", category: "strategist", faction: "\uAD70\uC6C5" }
  ]
};

// ../src/net/protocol.ts
var ROOM_CODE = "MAIN";
var NET = {
  // no room clock: the room seals ticks (by wall-clock time) whenever a message arrives, and seals a command's tick
  // the moment the command arrives, so it can sit idle between messages and is not billed for that time (Durable
  // Object hibernation rules). While nobody acts, the host sends a heartbeat when no turn came for heartbeatMs (one
  // beat source per room; any turn counts, so players' commands replace beats); another seated player only if no
  // turn came for backupHeartbeatMs (the host stalled); spectators only while no player is online.
  // Every incoming message is a billed request (20:1): beats are ~80% of a game's ~23,000 an hour (scripts/msgrate.ts);
  // 300 / 500 ms would cut that to ~60% / ~40% but slow every reaction (own command 91 -> 136 / 210 ms): kept at 150.
  heartbeatMs: 150,
  // game speed (2026-10-30): the sim runs this many times real time (20 ticks of game time -> 26 ticks a real second);
  // the 2배속 vote doubles it. Balance numbers and sim results do not change (ticks are ticks); real-time things
  // (votes, pauses, the heartbeat) stay in real seconds.
  speedBase: 1.3,
  backupHeartbeatMs: 1500,
  // no turn for this long (host stalled: suspended tab): another seated player beats
  specHeartbeatMs: 500,
  inputDelay: 3,
  // commands are tagged for (client tick + inputDelay)
  maxAhead: 40,
  // a command tick further ahead than this is clamped
  hashEvery: 780,
  // every seated player sends a state hash at ticks divisible by this (every 30 real s at x1.3)
  snapEveryRounds: 7,
  // (5 before the x1.3 speed: about as often in real time) the host sends a compressed state snapshot (at a hash tick) this often: late joiners start there
  pauseMaxMs: 6e4,
  pausesPerGame: 3,
  // per player; the host can always unpause
  seats: 2,
  // one player per team: seat 1 = 홍군, seat 2 = 청군 (4인용 room: seats 3 = 황군, 4 = 녹군 too)
  seats4: 4,
  maxSpectators: 30,
  // sockets without a seat
  emptyGraceMs: 12e4,
  // a game with nobody online stops after this
  lobbyIdleMs: 5 * 6e4,
  // the lobby-status socket closes after this long without user input
  chatMax: 200,
  // characters per player chat message
  chatEveryMs: 1e3,
  // player chat rate limit
  specChatMax: 60,
  // spectator chat: short lines
  specChatEveryMs: 3e3,
  // spectator chat: 1 line per 3 s per person
  chatKeep: 50
  // lines a room keeps in memory for (re)connecting people
};
var roomMode = /* @__PURE__ */ __name((m) => m === 4 ? 4 : m === "vs" ? "vs" : 2, "roomMode");
var modeField = /* @__PURE__ */ __name((m) => m === 2 ? {} : { mode: m }, "modeField");

// ../src/net/seats.ts
var RULES = {
  readyMs: 1e4,
  // a seated non-host must press 출진 준비 within this (before a game)
  holdMs: 3e4,
  // a dropped player keeps the seat this long
  priorityMs: 5e3,
  // after a game its players may sit first
  afkRounds: 3,
  // no game command for this many full rounds -> warning
  afkWarnMs: 15e3,
  // then the seat is freed after this (unless the player acts)
  maxGameMs: 80 * 6e4,
  // watchdog: a game never runs longer (70 rounds)
  stuckMs: 2 * 6e4,
  // watchdog: no tick progress for this long (not paused)
  roundTicks: BALANCE.rounds.seconds * BALANCE.ticksPerSecond,
  prepTicks: BALANCE.rounds.prepSeconds * BALANCE.ticksPerSecond
};
function newBook() {
  return { seats: [], started: false, priorityPids: [], priorityUntil: 0 };
}
__name(newBook, "newBook");
var seatOf = /* @__PURE__ */ __name((b, pid) => b.seats.find((s) => s.pid === pid), "seatOf");
var seatCount = /* @__PURE__ */ __name((b) => b.mode === 4 ? NET.seats4 : NET.seats, "seatCount");
function setMode(b, mode) {
  if (b.started || mode !== 2 && mode !== 4 && mode !== "vs") return null;
  if (mode === 4) {
    b.mode = 4;
    return [];
  }
  if (mode === "vs") b.mode = "vs";
  else delete b.mode;
  const out = b.seats.filter((s) => s.seat > NET.seats);
  b.seats = b.seats.filter((s) => s.seat <= NET.seats);
  return out;
}
__name(setMode, "setMode");
var atSeat = /* @__PURE__ */ __name((b, seat) => b.seats.find((s) => s.seat === seat), "atSeat");
function hostOf(b) {
  return [...b.seats].filter((s) => !s.goneAt).sort((x, y) => x.seatedAt - y.seatedAt || x.pid.localeCompare(y.pid))[0]?.pid ?? "";
}
__name(hostOf, "hostOf");
function sit(b, pid, nick, seat, now, round = 0) {
  if (!(seat >= 1 && seat <= seatCount(b))) return "\uC5C6\uB294 \uC790\uB9AC\uC608\uC694";
  const other = atSeat(b, seat);
  if (other) return other.pid === pid ? "" : other.goneAt ? "\uC7A0\uC2DC \uB098\uAC04 \uD50C\uB808\uC774\uC5B4\uC758 \uC790\uB9AC\uC608\uC694 (30\uCD08 \uBCF4\uAD00)" : "\uC774\uBBF8 \uB204\uAC00 \uC549\uC558\uC5B4\uC694";
  if (now < b.priorityUntil && !b.priorityPids.includes(pid)) return `\uC9C0\uB09C \uD310 \uD50C\uB808\uC774\uC5B4\uAC00 \uBA3C\uC800 \uC549\uC744 \uC218 \uC788\uC5B4\uC694 (${Math.ceil((b.priorityUntil - now) / 1e3)}\uCD08)`;
  const mine = seatOf(b, pid);
  if (mine) {
    if (b.started) return "\uAC8C\uC784 \uC911\uC5D0\uB294 \uC790\uB9AC\uB97C \uC62E\uAE38 \uC218 \uC5C6\uC5B4\uC694";
    mine.seat = seat;
    return "";
  }
  b.seats.push({ pid, nick, seat, seatedAt: now, ready: false, goneAt: 0, pauses: 0, inGame: b.started, joinRound: b.started ? round : 0 });
  return "";
}
__name(sit, "sit");
function stand(b, pid) {
  const s = seatOf(b, pid);
  if (s) b.seats = b.seats.filter((x) => x !== s);
  return s;
}
__name(stand, "stand");
function setReady(b, pid, on) {
  const s = seatOf(b, pid);
  if (!s || b.started) return false;
  s.ready = on;
  return true;
}
__name(setReady, "setReady");
function drop(b, pid, now) {
  const s = seatOf(b, pid);
  if (s && !s.goneAt) s.goneAt = now;
}
__name(drop, "drop");
function back(b, pid) {
  const s = seatOf(b, pid);
  if (s) s.goneAt = 0;
  return s;
}
__name(back, "back");
function readyBy(b, s) {
  if (b.started || s.ready || s.goneAt || s.pid === hostOf(b)) return 0;
  return s.seatedAt + RULES.readyMs;
}
__name(readyBy, "readyBy");
function expired(b, now) {
  const out = [];
  for (const s of b.seats) {
    if (s.goneAt && now - s.goneAt >= RULES.holdMs) out.push({ pid: s.pid, why: "gone" });
    else {
      const by = readyBy(b, s);
      if (by && now >= by) out.push({ pid: s.pid, why: "ready" });
    }
  }
  return out;
}
__name(expired, "expired");
function nextDeadline(b, now) {
  const ts = b.seats.flatMap((s) => [readyBy(b, s), s.goneAt ? s.goneAt + RULES.holdMs : 0]);
  if (b.priorityUntil > now) ts.push(b.priorityUntil);
  const next = Math.min(...ts.filter((t) => t > 0));
  return Number.isFinite(next) ? next : 0;
}
__name(nextDeadline, "nextDeadline");
function canStart(b, pid) {
  const host = hostOf(b);
  return !b.started && !!host && pid === host && b.seats.length > 0 && b.seats.every((s) => !s.goneAt && (s.pid === host || s.ready));
}
__name(canStart, "canStart");
function startGame(b) {
  b.started = true;
  b.priorityPids = [];
  b.priorityUntil = 0;
  for (const s of b.seats) {
    s.inGame = true;
    s.pauses = 0;
  }
}
__name(startGame, "startGame");
function endGame(b, now) {
  b.priorityPids = b.seats.map((s) => s.pid);
  b.priorityUntil = now + RULES.priorityMs;
  b.seats = [];
  b.started = false;
}
__name(endGame, "endGame");
function roundAtTick(tick) {
  return tick < RULES.prepTicks ? 0 : Math.floor((tick - RULES.prepTicks) / RULES.roundTicks) + 1;
}
__name(roundAtTick, "roundAtTick");
function isAfk(lastCmdTick, upTo) {
  return upTo - lastCmdTick >= RULES.afkRounds * RULES.roundTicks;
}
__name(isAfk, "isAfk");
function surrenderPasses(votes, connected) {
  return connected > 0 && votes >= connected;
}
__name(surrenderPasses, "surrenderPasses");
var voters = /* @__PURE__ */ __name((b) => b.seats.filter((s) => !s.goneAt).map((s) => s.pid), "voters");
function votePasses(b, votes) {
  const v = voters(b);
  return surrenderPasses(v.filter((pid) => votes.has(pid)).length, v.length);
}
__name(votePasses, "votePasses");
var alone = /* @__PURE__ */ __name((b) => b.seats.length === 1, "alone");
function watchdogReason(now, startedAt, lastProgressAt, paused) {
  if (now - startedAt > RULES.maxGameMs) return "timeout";
  if (!paused && now - lastProgressAt > RULES.stuckMs) return "stuck";
  return "";
}
__name(watchdogReason, "watchdogReason");

// ../src/net/version.ts
var env = globalThis.process?.env;
var BUILD_ID = true ? "dry" : env?.BUILD_ID ?? "dev";
function buildTime(id) {
  const m = /-(\d{12})$/.exec(id);
  return m ? Number(m[1]) : 0;
}
__name(buildTime, "buildTime");
var isNewerBuild = /* @__PURE__ */ __name((id, than) => buildTime(than) > 0 && buildTime(id) > buildTime(than), "isNewerBuild");

// ../config/bosses.ts
var BOSS_NAME = { 10: "\uC7A5\uAC01", 20: "\uD654\uC6C5", 30: "\uB3D9\uD0C1", 40: "\uC6D0\uC18C", 50: "\uB9F9\uD68D", 60: "\uCD94\uC545", 70: "\uC9D5\uAE30\uC2A4\uCE78", 80: "\uC9C4\uC2DC\uD669", 90: "\uC190\uC624\uACF5" };
var BOSS_ROUNDS = Object.keys(BOSS_NAME).map(Number);

// ../src/sim/defs.ts
var DEFS = /* @__PURE__ */ new Map();
for (const category of CATEGORIES) {
  for (let tier = 0; tier < FIRST_GENERAL_TIER; tier++) {
    const key2 = `s:${category}:${tier}`;
    DEFS.set(key2, { key: key2, name: SOLDIERS[category][tier], short: SOLDIER_SHORT[category][tier], category, tier });
  }
}
var GENERALS_BY_TIER = [[], [], [], [], [], []];
for (let tier = FIRST_GENERAL_TIER; tier < TIERS.length; tier++) {
  for (const g of GENERALS[TIERS[tier]]) {
    const def = { key: `g:${g.name}`, name: g.name, short: g.short, category: g.category, tier, skill: g.id, ...g.faction ? { faction: g.faction } : {} };
    DEFS.set(def.key, def);
    GENERALS_BY_TIER[tier].push(def);
  }
}
function getDef(key2) {
  const d = DEFS.get(key2);
  if (!d) throw new Error(`unknown unit def ${key2}`);
  return d;
}
__name(getDef, "getDef");

// ../src/map4/geo4.ts
var key = /* @__PURE__ */ __name((x, y) => `${x},${y}`, "key");
function length(pts) {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return n;
}
__name(length, "length");
function tilesOf(pts, into) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      into.add(key(Math.floor(a.x + (b.x - a.x) * t), Math.floor(a.y + (b.y - a.y) * t)));
    }
  }
}
__name(tilesOf, "tilesOf");
function buildMap4(gridW = 7, gridH = 5, gapX = 7, gapY = 7, approach = 2, below = 2, loopSize = 5) {
  const ringW = gridW + 2;
  const ringH = gridH + 2;
  const left = approach;
  const rightX = left + ringW + gapX;
  const bottomY = ringH + gapY;
  const width = rightX + ringW + approach;
  const height = bottomY + ringH + below;
  const midRow = Math.floor((gridH + 1) / 2);
  const col = left + ringW + Math.floor(gapX / 2);
  const roadX = col + 0.5;
  const half = Math.floor(loopSize / 2);
  const midY = Math.floor((ringH + bottomY - 1) / 2);
  const loop = { x0: col - half, x1: col + half, y0: midY - half, y1: midY + half, lap: 4 * (loopSize - 1) };
  const LX = loop.x0 + 0.5;
  const RX = loop.x1 + 0.5;
  const TY = loop.y0 + 0.5;
  const BY = loop.y1 + 0.5;
  const MY = midY + 0.5;
  const castle = { x: left + Math.floor(ringW / 2) + 1.5, y: MY };
  const zones = [];
  for (const id of [1, 2, 3, 4]) {
    const outerLeft = id === 1 || id === 3;
    const top = id <= 2;
    const ox = outerLeft ? left : rightX;
    const oy = top ? 0 : bottomY;
    const L = ox + 0.5;
    const R = ox + ringW - 0.5;
    const T = oy + 0.5;
    const B = oy + ringH - 0.5;
    const M = oy + midRow + 0.5;
    const edge = outerLeft ? 0 : width;
    const entrance = { x: outerLeft ? L : R, y: M };
    const exit = { x: outerLeft ? R : L, y: M };
    const lap = outerLeft ? [{ x: L, y: T }, { x: R, y: T }, { x: R, y: B }, { x: L, y: B }, { x: L, y: M }] : [{ x: R, y: T }, { x: L, y: T }, { x: L, y: B }, { x: R, y: B }, { x: R, y: M }];
    const inZonePts = [entrance, ...lap, lap[0], lap[1], exit];
    const enter = { x: roadX, y: top ? TY : BY };
    const toCenterPts = [exit, { x: roadX, y: M }, enter];
    const ring = top ? [{ x: RX, y: TY }, { x: RX, y: BY }, { x: LX, y: BY }] : [{ x: RX, y: BY }, { x: RX, y: TY }, { x: LX, y: TY }];
    const centerPts = [enter, ...ring, { x: LX, y: MY }];
    const castlePts = [{ x: LX, y: MY }, castle];
    const path = [{ x: edge, y: M }, ...inZonePts, ...toCenterPts.slice(1), ...centerPts.slice(1), ...castlePts.slice(1)];
    const loopLen = 2 * (ringW - 1) + 2 * (ringH - 1);
    zones.push({
      id,
      ox,
      oy,
      outerLeft,
      top,
      path,
      exitIdx: 1 + inZonePts.length - 1,
      loopLen,
      inZone: length(inZonePts),
      approach: Math.abs(entrance.x - edge),
      toCenter: length(toCenterPts),
      center: length(centerPts),
      toCastle: length(castlePts),
      total: length(path)
    });
  }
  const roadTiles = /* @__PURE__ */ new Set();
  for (const z of zones) tilesOf(z.path.slice(z.exitIdx), roadTiles);
  const inRing = /* @__PURE__ */ __name((x, y) => zones.some((z) => x >= z.ox && x < z.ox + ringW && y >= z.oy && y < z.oy + ringH), "inRing");
  for (const z of zones) for (let x = z.ox; x < z.ox + ringW; x++) for (let y = z.oy; y < z.oy + ringH; y++) roadTiles.delete(key(x, y));
  const plaza = [];
  const cx = Math.floor(castle.x);
  const cy = Math.floor(castle.y);
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) plaza.push({ x, y });
  const onPlaza = /* @__PURE__ */ __name((x, y) => plaza.some((p) => p.x === x && p.y === y), "onPlaza");
  const deck = /* @__PURE__ */ __name((x, y) => zones.some((z) => y === z.oy + ringH && x >= z.ox && x < z.ox + ringW), "deck");
  const seen = /* @__PURE__ */ new Set();
  const sharedCells = [];
  for (const t of roadTiles) {
    const [rx, ry] = t.split(",").map(Number);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        const k = key(x, y);
        if (x < left || x >= width - approach || y < 0 || y >= height || roadTiles.has(k) || seen.has(k) || inRing(x, y) || onPlaza(x, y) || deck(x, y)) continue;
        seen.add(k);
        sharedCells.push({ x: x + 0.5, y: y + 0.5 });
      }
  }
  for (let y = loop.y0 + 1; y < loop.y1; y++)
    for (let x = loop.x0 + 1; x < loop.x1; x++)
      if (!seen.has(key(x, y)) && !roadTiles.has(key(x, y))) {
        seen.add(key(x, y));
        sharedCells.push({ x: x + 0.5, y: y + 0.5 });
      }
  sharedCells.sort((a, b) => a.y - b.y || a.x - b.x);
  return { gridW, gridH, ringW, ringH, width, height, roadX, loop, castle, plaza, zones, roadTiles, sharedCells };
}
__name(buildMap4, "buildMap4");
var MAP4 = buildMap4();

// ../src/sim/map.ts
var AREA_A = 0;
var AREA_B = 1;
var AREA_BRIDGE = 2;
var AREA_CORRIDOR = 3;
var AREA_SHARED4 = AREA_CORRIDOR;
var areaOfZone = /* @__PURE__ */ __name((zone) => zone < 2 ? zone : zone + 3, "areaOfZone");
function makePath(start, legs) {
  const points = [start];
  const cum = [0];
  const areas = [];
  for (const [p, area] of legs) {
    const q = points[points.length - 1];
    points.push(p);
    cum.push(cum[cum.length - 1] + Math.abs(p.x - q.x) + Math.abs(p.y - q.y));
    areas.push(area);
  }
  return { points, cum, areas, length: cum[cum.length - 1] };
}
__name(makePath, "makePath");
function buildMap(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap) {
  const ringW = gridW + 2;
  const ringH = gridH + 2;
  const bx = ringW + gap;
  const cx = ringW + Math.floor(gap / 2);
  const height = ringH + BALANCE.map.corridorExtraRows;
  const midY = Math.floor((gridH + 1) / 2) + 0.5;
  const top = 0.5;
  const bottom = gridH + 1 + 0.5;
  const aL = 0.5;
  const aR = gridW + 1 + 0.5;
  const bL = bx + 0.5;
  const bR = bx + gridW + 1 + 0.5;
  const cX = cx + 0.5;
  const castle = { x: cX, y: height - 0.5 };
  const p = /* @__PURE__ */ __name((x, y) => ({ x, y }), "p");
  const A = AREA_A;
  const B = AREA_B;
  const BR = AREA_BRIDGE;
  const C = AREA_CORRIDOR;
  const pathA = makePath(p(aL, midY), [
    [p(aL, top), A],
    [p(aR, top), A],
    [p(aR, bottom), A],
    [p(aL, bottom), A],
    [p(aL, midY), A],
    [p(aL, top), A],
    [p(aR, top), A],
    [p(bL, top), BR],
    [p(bR, top), B],
    [p(bR, bottom), B],
    [p(bL, bottom), B],
    [p(bL, top), B],
    [p(cX, top), BR],
    [castle, C]
  ]);
  const pathB = makePath(p(bR, midY), [
    [p(bR, top), B],
    [p(bL, top), B],
    [p(bL, bottom), B],
    [p(bR, bottom), B],
    [p(bR, midY), B],
    [p(bR, top), B],
    [p(bL, top), B],
    [p(aR, top), BR],
    [p(aL, top), A],
    [p(aL, bottom), A],
    [p(aR, bottom), A],
    [p(aR, top), A],
    [p(cX, top), BR],
    [castle, C]
  ]);
  const corridorTop = 1;
  const corridorBottom = height - 2;
  const centerCells = [];
  for (const side of [-1, 1]) {
    for (let y = corridorTop; y <= corridorBottom; y++) centerCells.push(p(cx + side + 0.5, y + 0.5));
  }
  return {
    gridW,
    gridH,
    width: bx + ringW,
    height,
    zoneOffsetX: [0, bx],
    corridorX: cx,
    corridorTop,
    corridorBottom,
    castle,
    paths: [pathA, pathB],
    cellCount: gridW * gridH,
    centerCells
  };
}
__name(buildMap, "buildMap");
function buildMapVs(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap) {
  const base = buildMap(gridW, gridH, gap);
  const ringW = gridW + 2;
  const bx = ringW + gap;
  const midY = Math.floor((gridH + 1) / 2) + 0.5;
  const top = 0.5;
  const bottom = gridH + 1 + 0.5;
  const castleY = base.height;
  const p = /* @__PURE__ */ __name((x, y) => ({ x, y }), "p");
  const zonePath = /* @__PURE__ */ __name((ox, mirror, area) => {
    const X = /* @__PURE__ */ __name((x) => mirror ? ox + ringW - x : ox + x, "X");
    const L = 0.5;
    const R = ringW - 0.5;
    return makePath(p(X(-1.5), midY), [
      [p(X(L), midY), area],
      // lap 1 (clockwise on the left, mirrored on the right) and most of lap 2
      [p(X(L), top), area],
      [p(X(R), top), area],
      [p(X(R), bottom), area],
      [p(X(L), bottom), area],
      [p(X(L), midY), area],
      [p(X(L), top), area],
      [p(X(R), top), area],
      [p(X(R), bottom), area],
      [p(X(L), bottom), area],
      // out to the side road, down past the barracks, in to the castle
      [p(X(-0.5), bottom), area],
      [p(X(-0.5), castleY), area],
      [p(X(1.5), castleY), area]
    ]);
  }, "zonePath");
  const pathA = zonePath(0, false, AREA_A);
  const pathB = zonePath(bx, true, AREA_B);
  return {
    ...base,
    paths: [pathA, pathB],
    centerCells: [],
    castle: pathA.points[pathA.points.length - 1],
    castles: [pathA.points[pathA.points.length - 1], pathB.points[pathB.points.length - 1]]
  };
}
__name(buildMapVs, "buildMapVs");
function buildMap4Geo(m) {
  const paths = m.zones.map((z, i) => {
    const legs = z.path.slice(1).map((p, k) => [{ x: p.x, y: p.y }, k + 1 <= z.exitIdx ? areaOfZone(i) : AREA_SHARED4]);
    return makePath({ x: z.path[0].x, y: z.path[0].y }, legs);
  });
  return {
    gridW: m.gridW,
    gridH: m.gridH,
    width: m.width,
    height: m.height,
    zoneOffsetX: m.zones.map((z) => z.ox),
    zoneOffsetY: m.zones.map((z) => z.oy),
    corridorX: Math.floor(m.roadX),
    corridorTop: 0,
    corridorBottom: m.height - 1,
    castle: m.castle,
    paths,
    cellCount: m.gridW * m.gridH,
    centerCells: m.sharedCells,
    sharedArea: AREA_SHARED4,
    zones: m.zones.length
  };
}
__name(buildMap4Geo, "buildMap4Geo");

// ../config/weapons.ts
var AWAKEN = [
  // ---------------- 고대 (ancient)
  { id: "caocao", weapon: "\uC758\uCC9C\uAC80", hanja: "\u501A\u5929\u528D", type: "\uC7A5\uAC80", look: "\uAC80\uD478\uB978 \uACE7\uC740 \uCE7C\uB0A0\uC5D0 \uAE08\uBE5B \uC6A9 \uBB34\uB2AC, \uBD89\uC740 \uC220 \uB2EC\uB9B0 \uAE08\uC7A5 \uC190\uC7A1\uC774", lookEn: "straight jian sword, dark steel-blue blade with gold dragon inlay, gold hilt with a red tassel", skill: "\uD328\uB3C4 \uD638\uB839", trig: { t: 9 }, fx: { area: { r: 1.2, mult: 0.6 }, aura: { atk: 0.1, sec: 2.5 } } },
  { id: "guanyu", weapon: "\uCCAD\uB8E1\uC5B8\uC6D4\uB3C4", hanja: "\u9752\u9F8D\u5043\u6708\u5200", type: "\uC5B8\uC6D4\uB3C4", look: "\uCD08\uC2B9\uB2EC \uBAA8\uC591 \uD070 \uCE7C\uB0A0\uC5D0 \uD478\uB978 \uC6A9 \uBA38\uB9AC \uC7A5\uC2DD, \uB179\uC0C9 \uC220, \uAE34 \uBD89\uC740 \uC790\uB8E8", lookEn: "guandao glaive, huge crescent blade with a blue-green dragon head at the base, green tassel, long red-lacquered shaft", skill: "\uCCAD\uB8E1 \uC5B8\uC6D4\uCC38", trig: { n: 5 }, fx: { line: { len: 4, w: 0.6, mult: 1.4 }, knock: { tiles: 0.5 } } },
  { id: "lubu", weapon: "\uBC29\uCC9C\uD654\uADF9", hanja: "\u65B9\u5929\u756B\u621F", type: "\uD654\uADF9", look: "\uCC3D\uB05D \uC591\uC606\uC5D0 \uCD08\uC2B9\uB2EC \uB0A0 \uB450 \uAC1C, \uBD89\uC740 \uC220, \uAE08\uC7A5 \uC790\uB8E8", lookEn: "fangtian halberd, spear tip flanked by two crescent blades, red tassel, gold-banded shaft", skill: "\uBB34\uC30D \uB09C\uBB34", trig: { n: 6 }, fx: { multi: { hits: 4, mult: 0.95 }, brk: { pct: 0.15, sec: 3 } } },
  { id: "xiangyu", weapon: "\uD328\uC655\uADF9", hanja: "\u9738\u738B\u621F", made: true, type: "\uADF9", look: "\uAC80\uBD89\uC740 \uB113\uC740 \uCC3D\uB0A0\uACFC \uAC08\uACE0\uB9AC \uB0A0, \uAC80\uC740 \uC1E0 \uC790\uB8E8\uC5D0 \uAE08\uB760", lookEn: "massive ji halberd, broad dark-crimson blade with a hook blade, black iron shaft with gold bands", skill: "\uD328\uC655 \uC9C4\uAC01", trig: { t: 7 }, fx: { area: { r: 1.8, mult: 0.4 }, knock: { tiles: 0.4 } } },
  { id: "zhouyu", weapon: "\uC801\uC5FC\uAD81", hanja: "\u8D64\u708E\u5F13", made: true, type: "\uD65C", look: "\uBD89\uAC8C \uC63B\uCE60\uD55C \uD65C\uB300\uC5D0 \uBD88\uAF43 \uBB34\uB2AC \uAE08\uC7A5, \uC8FC\uD669 \uC2DC\uC704", lookEn: "recurve bow, red-lacquered limbs with gold flame engravings, orange string", skill: "\uC801\uBCBD \uD654\uACF5", trig: { n: 4 }, fx: { area: { r: 1.3, mult: 0.4 }, burn: { sec: 4, dps: 0.1 } } },
  { id: "zhugeliang", weapon: "\uC6B0\uC120", hanja: "\u7FBD\u6247", type: "\uAE43\uD138 \uBD80\uCC44", look: "\uAE34 \uD0C0\uC6D0\uD615\uC73C\uB85C \uAC00\uC9C0\uB7F0\uD788 \uBAA8\uC740 \uD770 \uD559 \uAE43\uD138 \uBD80\uCC44, \uB300\uB098\uBB34 \uC190\uC7A1\uC774\uC5D0 \uD314\uAD18 \uC625 \uC7A5\uC2DD", lookEn: "oval fan of neatly layered white crane feathers, bamboo handle with a jade bagua charm", skill: "\uCE60\uC131 \uB1CC\uC804", trig: { t: 6 }, fx: { chain: { n: 5, jump: 1.8, mult: 0.5, decay: 0.85 } } },
  { id: "yisunsin", weapon: "\uC30D\uB8E1\uAC80", hanja: "\u96D9\u9F8D\u528D", type: "\uC7A5\uAC80", look: "\uACE7\uACE0 \uAE34 \uCE7C\uB0A0\uC5D0 \uC30D\uB8E1 \uC0C8\uAE40, \uBD89\uC740 \uCE7C\uC9D1\uC5D0 \uC740 \uC7A5\uC2DD", lookEn: "long straight Korean sword with twin dragons engraved on the blade, red scabbard with silver fittings", skill: "\uD544\uC0AC\uC989\uC0DD", trig: { n: 5 }, fx: { line: { len: 5, w: 0.5, mult: 2.9 }, slow: { pct: 0.25, sec: 1.5 } } },
  // ---------------- 전설 (legend)
  { id: "liubei", weapon: "\uC30D\uACE0\uAC80", hanja: "\u96D9\u80A1\u528D", type: "\uC30D\uAC80", look: "\uD55C \uCE7C\uC9D1\uC5D0 \uB4DC\uB294 \uD55C \uC30D\uC758 \uACE7\uC740 \uAC80, \uB179\uC0C9 \uC220\uACFC \uAE08\uC7A5 \uCF54\uB4F1\uC774", lookEn: "pair of matching straight swords crossed, green tassels, gold crossguards", skill: "\uC778\uB355\uC758 \uC30D\uAC80", trig: { n: 6 }, fx: { multi: { hits: 2, mult: 0.25 }, aura: { atk: 0.1, sec: 2 } } },
  { id: "zhangliao", weapon: "\uC694\uB798\uADF9", hanja: "\u907C\u4F86\u621F", made: true, type: "\uADF9", look: "\uC740\uBE5B \uADF9 \uB0A0\uC5D0 \uB0A8\uC0C9 \uC220, \uAC80\uC740 \uC790\uB8E8", lookEn: "silver ji halberd with a navy-blue tassel, black shaft", skill: "\uD569\uBE44 \uB3CC\uACA9", trig: { n: 5 }, fx: { area: { r: 1, mult: 0.7 }, knock: { tiles: 0.5 } } },
  { id: "zhangfei", weapon: "\uC7A5\uD314\uC0AC\uBAA8", hanja: "\u4E08\u516B\u86C7\u77DB", type: "\uC0AC\uBAA8", look: "\uBC40\uCC98\uB7FC \uAD7D\uC774\uCE58\uB294 \uAE34 \uCC3D\uB0A0, \uAC80\uC740 \uC790\uB8E8, \uBD89\uC740 \uC220", lookEn: "serpent spear, long wavy snake-shaped blade, black shaft, red tassel", skill: "\uC7A5\uD310\uAD50 \uB300\uAC08", trig: { n: 6 }, fx: { area: { r: 1.6, mult: 0.8 }, slow: { pct: 0.3, sec: 2 } } },
  { id: "sunce", weapon: "\uD328\uC655\uAD81", hanja: "\u9738\u738B\u5F13", made: true, type: "\uD65C", look: "\uBD89\uACE0 \uAE08\uBE5B \uB3C4\uB294 \uD070 \uD65C, \uC591 \uB05D\uC5D0 \uD638\uB791\uC774 \uBA38\uB9AC \uC7A5\uC2DD", lookEn: "large red-and-gold war bow with tiger-head tips", skill: "\uC18C\uD328\uC655 \uC5F0\uC0AC", trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.3 }, exec: { below: 0.1 } } },
  { id: "zhaoyun", weapon: "\uC560\uAC01\uCC3D", hanja: "\u6DAF\u89D2\u69CD", type: "\uCC3D", look: "\uAC00\uB298\uACE0 \uAE34 \uC740\uBE5B \uCC3D\uB0A0, \uD770 \uC220, \uD770 \uC790\uB8E8\uC5D0 \uC740 \uACE0\uB9AC", lookEn: "slender spear, long silver blade, white tassel, white shaft with silver rings", skill: "\uCE60\uC9C4\uCE60\uCD9C", trig: { n: 5 }, fx: { chain: { n: 6, jump: 1.8, mult: 0.3, decay: 0.9 } } },
  { id: "machao", weapon: "\uD638\uB450\uAE08\uCC3D", hanja: "\u864E\u982D\u91D1\u69CD", made: true, type: "\uCC3D", look: "\uD638\uB791\uC774 \uBA38\uB9AC \uBAA8\uC591 \uAE08\uBE5B \uCC3D \uBC1B\uCE68, \uC740\uBE5B \uCC3D\uB0A0, \uD770 \uC220", lookEn: "spear with a golden tiger-head socket, silver blade, white tassel", skill: "\uC11C\uB7C9 \uCCA0\uAE30", trig: { n: 6 }, fx: { line: { len: 3.5, w: 0.5, mult: 0.4 }, brk: { pct: 0.15, sec: 3 } } },
  { id: "simayi", weapon: "\uB0AD\uACE0\uC120", hanja: "\u72FC\u9867\u6247", made: true, type: "\uAE43\uD138 \uBD80\uCC44", look: "\uB4E4\uCB49\uB0A0\uCB49 \uC090\uC8FD\uD55C \uAC80\uC740 \uAE43\uD138 \uBD80\uCC44, \uBCF4\uB78F\uBE5B \uB291\uB300 \uB208 \uBCF4\uC11D", lookEn: "fan of jagged, spiky black feathers with a glowing purple wolf-eye gem", skill: "\uB0AD\uACE0\uC758 \uACC4\uB7B5", trig: { t: 8 }, fx: { area: { r: 1.5, mult: 0.4 }, chain: { n: 3, jump: 1.6, mult: 0.3, decay: 0.85 } } },
  { id: "luxun", weapon: "\uC5F0\uD654\uC120", hanja: "\u71C3\u706B\u6247", made: true, type: "\uC1E0\uBD80\uCC44", look: "\uBC18\uC6D0\uC73C\uB85C \uD3BC\uCE5C \uBD89\uC740 \uC811\uC774 \uC1E0\uBD80\uCC44, \uC0B4 \uB05D\uB9C8\uB2E4 \uBD88\uAF43 \uBB34\uB2AC", lookEn: "red iron folding war fan opened into a half circle, each rib tipped with flame patterns", skill: "\uC774\uB989 \uD654\uB828", trig: { n: 5 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.3, decay: 0.85 }, burn: { sec: 3, dps: 0.1 } } },
  { id: "jiangwei", weapon: "\uB2F4\uCC9C\uCC3D", hanja: "\u81BD\u5929\u69CD", made: true, type: "\uCC3D", look: "\uB9E4\uD654 \uBB34\uB2AC \uCC3D\uB0A0, \uCCAD\uB85D \uC790\uB8E8, \uAE08 \uACE0\uB9AC", lookEn: "spear with a plum-blossom engraved blade, teal shaft, gold rings", skill: "\uB2F4\uB300\uD55C \uC77C\uACA9", trig: { t: 7 }, fx: { line: { len: 4, w: 0.5, mult: 4.1 }, exec: { below: 0.12 } } },
  { id: "sunquan", weapon: "\uC790\uC804\uAC80", hanja: "\u7D2B\u96FB\u528D", type: "\uAC80", look: "\uBCF4\uB78F\uBE5B \uBC88\uAC1C \uBB34\uB2AC \uCE7C\uB0A0, \uAE08\uC7A5 \uC190\uC7A1\uC774, \uBD89\uC740 \uC220", lookEn: "straight sword with a purple lightning-patterned blade, gold hilt, red tassel", skill: "\uAC15\uB3D9 \uAD70\uB839", trig: { t: 10 }, fx: { aura: { atk: 0.17, sec: 5 }, brk: { pct: 0.12, sec: 4, r: 1.5 } } },
  { id: "jiaxu", weapon: "\uB3C5\uB8E1\uBE44\uB3C4", hanja: "\u6BD2\u9F8D\u98DB\u5200", made: true, type: "\uBE44\uB3C4", look: "\uB179\uC0C9 \uB3C5\uC774 \uBC88\uC9C4 \uC9E7\uC740 \uC30D\uBE44\uB3C4, \uBC40 \uBE44\uB298 \uC190\uC7A1\uC774", lookEn: "pair of short throwing knives dripping green poison, snake-scale grips", skill: "\uB3C5\uB8E1 \uBE44\uB3C4", trig: { n: 5 }, fx: { burn: { sec: 5, dps: 0.85 }, brk: { pct: 0.15, sec: 4, r: 1.2 } } },
  // ---------------- 영웅 (rare)
  { id: "xiahoudun", weapon: "\uB3C5\uC548\uB300\uB3C4", hanja: "\u7368\u773C\u5927\u5200", made: true, type: "\uB300\uB3C4", look: "\uB113\uC740 \uC678\uB0A0 \uB300\uB3C4, \uAC80\uC740 \uCE7C\uB4F1, \uCE7C\uCF54\uC5D0 \uC678\uB208 \uBB38\uC591", lookEn: "broad single-edged dao, black spine, a one-eye emblem on the guard", skill: "\uBC1C\uC2DC\uB2F4\uC815", trig: { n: 5 }, fx: { area: { r: 1, mult: 0.5 }, exec: { below: 0.15 } } },
  { id: "xuchu", weapon: "\uD638\uCE58\uCCA0\uD1F4", hanja: "\u864E\u75F4\u9435\u69CC", made: true, type: "\uCCA0\uD1F4", look: "\uC1E0\uC0AC\uC2AC \uB2EC\uB9B0 \uB465\uADFC \uAC00\uC2DC \uCCA0\uD1F4, \uD638\uB791\uC774 \uC904\uBB34\uB2AC", lookEn: "spiked iron mace ball on a chain, tiger-stripe painted", skill: "\uD638\uCE58 \uAC15\uD0C0", trig: { n: 4 }, fx: { multi: { hits: 2, mult: 0.45 }, knock: { tiles: 0.4 } } },
  { id: "weiyan", weapon: "\uBC18\uACE8\uB3C4", hanja: "\u53CD\u9AA8\u5200", made: true, type: "\uB300\uB3C4", look: "\uBD89\uC740 \uACB0 \uBB34\uB2AC \uAD7D\uC740 \uB300\uB3C4, \uBF08 \uBAA8\uC591 \uC190\uC7A1\uC774", lookEn: "curved heavy saber with red grain patterns, bone-shaped grip", skill: "\uBC18\uACE8 \uB09C\uB3C4", trig: { t: 6 }, fx: { multi: { hits: 3, mult: 0.6 }, brk: { pct: 0.15, sec: 3 } } },
  { id: "ganning", weapon: "\uAE08\uB839\uC30D\uADF9", hanja: "\u91D1\u9234\u96D9\u621F", made: true, type: "\uC30D\uADF9", look: "\uC9E7\uC740 \uC30D\uADF9\uC5D0 \uAE08\uBC29\uC6B8, \uBE44\uB2E8 \uB760", lookEn: "pair of short ji halberds hung with small golden bells and silk ribbons", skill: "\uAE08\uB839 \uC2B5\uACA9", trig: { n: 5 }, fx: { chain: { n: 3, jump: 1.5, mult: 0.3, decay: 0.85 }, knock: { tiles: 0.3 } } },
  { id: "dianwei", weapon: "\uC30D\uCCA0\uADF9", hanja: "\u96D9\u9435\u621F", type: "\uC30D\uADF9", look: "\uBB34\uAC81\uACE0 \uAC80\uC740 \uC1E0 \uC30D\uADF9, \uAD75\uC740 \uC190\uC7A1\uC774", lookEn: "pair of heavy black iron halberds with thick grips", skill: "\uC545\uB798 \uC30D\uACA9", trig: { n: 5 }, fx: { multi: { hits: 2, mult: 0.7 }, area: { r: 0.9, mult: 0.7 } } },
  { id: "zhanghe", weapon: "\uAD50\uB8E1\uCC3D", hanja: "\u86DF\u9F8D\u69CD", made: true, type: "\uCC3D", look: "\uBB3C\uACB0 \uBAA8\uC591 \uB0A0, \uB0A8\uC0C9 \uC790\uB8E8, \uBE44\uB298 \uBB34\uB2AC", lookEn: "spear with a wave-shaped blade, navy shaft with scale pattern", skill: "\uAD50\uB8E1 \uAD00\uD1B5", trig: { n: 4 }, fx: { line: { len: 3, w: 0.45, mult: 1.2 } } },
  { id: "xuhuang", weapon: "\uAC1C\uC0B0\uB300\uBD80", hanja: "\u958B\u5C71\u5927\u65A7", made: true, type: "\uD070 \uB3C4\uB07C", look: "\uBC18\uB2EC \uBAA8\uC591 \uD070 \uB3C4\uB07C\uB0A0, \uC1E0\uB760 \uB450\uB978 \uB098\uBB34 \uC790\uB8E8", lookEn: "great half-moon battle axe, wooden haft bound with iron bands", skill: "\uAC1C\uC0B0 \uC77C\uACA9", trig: { n: 4 }, fx: { area: { r: 1.2, mult: 0.5 }, brk: { pct: 0.15, sec: 3 } } },
  { id: "xiahouyuan", weapon: "\uC9C8\uD48D\uAD81", hanja: "\u75BE\u98A8\u5F13", made: true, type: "\uD65C", look: "\uB0A0\uB835\uD55C \uC9E7\uC740 \uD65C, \uD558\uB298\uC0C9 \uAE43\uD138 \uC7A5\uC2DD", lookEn: "short sleek bow decorated with sky-blue feathers", skill: "\uC9C8\uD48D \uC0BC\uC5F0\uC0AC", trig: { t: 4 }, fx: { multi: { hits: 3, mult: 0.7 } } },
  { id: "huangzhong", weapon: "\uCCA0\uD0DC\uAD81", hanja: "\u9435\u80CE\u5F13", type: "\uD65C", look: "\uC1E0\uC2EC\uC744 \uBC15\uC740 \uB450\uAEBC\uC6B4 \uD65C, \uAC80\uC740 \uD65C\uB300\uC5D0 \uAE08\uC904", lookEn: "thick iron-cored bow, black limbs with gold string wraps", skill: "\uBC31\uBCF4\uCC9C\uC591 \uAD00\uD1B5", trig: { n: 5 }, fx: { line: { len: 5, w: 0.4, mult: 0.8 }, exec: { below: 0.1 } } },
  { id: "taishici", weapon: "\uC2E0\uC0AC\uAD81", hanja: "\u795E\u5C04\u5F13", made: true, type: "\uD65C", look: "\uAE34 \uD65C\uB300\uC5D0 \uBD89\uC740 \uBE44\uB2E8 \uAC10\uAE40, \uC2E0\uAD81 \uBB38\uC591", lookEn: "long bow wrapped with red silk, divine-archer emblem", skill: "\uC2E0\uC0AC \uC5F0\uD658", trig: { n: 4 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.7, decay: 0.85 }, slow: { pct: 0.2, sec: 1.5 } } },
  { id: "yanliang", weapon: "\uD558\uBD81\uCC38\uB9C8\uB3C4", hanja: "\u6CB3\u5317\u65AC\u99AC\u5200", made: true, type: "\uCC38\uB9C8\uB3C4", look: "\uAE34 \uC790\uB8E8\uC758 \uB113\uC740 \uCE7C\uB0A0, \uD669\uAE08 \uC220", lookEn: "zhanmadao, broad long blade on a long handle, golden tassel", skill: "\uD558\uBD81 \uCC38\uC218", trig: { t: 6 }, fx: { multi: { hits: 2, mult: 1.7 }, exec: { below: 0.15 } } },
  { id: "gongsunzan", weapon: "\uC30D\uB450\uCCA0\uBAA8", hanja: "\u96D9\u982D\u9435\u77DB", type: "\uC591\uB0A0 \uCC3D", look: "\uC591 \uB05D\uC5D0 \uCC3D\uB0A0\uC774 \uB2EC\uB9B0 \uC1E0\uCC3D, \uD770 \uB9D0\uAC08\uAE30 \uC220", lookEn: "double-headed iron spear with blades at both ends, white horsehair tassels", skill: "\uBC31\uB9C8 \uB3CC\uACA9", trig: { t: 7 }, fx: { line: { len: 4, w: 0.5, mult: 5.4 }, knock: { tiles: 0.4 } } },
  { id: "sunjian", weapon: "\uACE0\uC815\uB3C4", hanja: "\u53E4\u9320\u5200", type: "\uB3C4", look: "\uACE0\uD48D\uC2A4\uB7EC\uC6B4 \uACE7\uC740 \uB3C4, \uCCAD\uB3D9\uBE5B \uCE7C\uB0A0, \uBD89\uC740 \uB450\uAC74 \uB9E4\uB4ED", lookEn: "ancient straight dao with a bronze-toned blade, red headscarf knot on the hilt", skill: "\uAC15\uB3D9 \uB9F9\uD638", trig: { t: 8 }, fx: { area: { r: 1.5, mult: 0.7 }, burn: { sec: 3, dps: 0.2 } } },
  { id: "lumeng", weapon: "\uAD04\uBAA9\uC11C\uAC80", hanja: "\u522E\u76EE\u66F8\u528D", made: true, type: "\uAC80", look: "\uCC45 \uBB38\uC591 \uCE7C\uC9D1\uC758 \uACE7\uC740 \uAC80, \uD770 \uC220", lookEn: "straight sword in a scabbard decorated like a book cover, white tassel", skill: "\uAD04\uBAA9\uC0C1\uB300", trig: { t: 7 }, fx: { area: { r: 1.6, mult: 0.3 }, line: { len: 4, w: 0.45, mult: 0.3 } } },
  { id: "lusu", weapon: "\uD569\uC885\uC120", hanja: "\u5408\u7E31\u6247", made: true, type: "\uBE44\uB2E8 \uBD80\uCC44", look: "\uBCF4\uB984\uB2EC\uCC98\uB7FC \uC644\uC804\uD788 \uB465\uADFC \uD770 \uBE44\uB2E8 \uBD80\uCC44, \uAC15\uB3D9 \uAC15\uC904\uAE30 \uADF8\uB9BC", lookEn: "perfectly round white silk moon fan painted with rivers, short straight handle", skill: "\uD569\uC885\uC758 \uACC4", trig: { t: 8 }, fx: { brk: { pct: 0.12, sec: 5, r: 2.5 } } },
  { id: "guojia", weapon: "\uADC0\uCC45\uC120", hanja: "\u9B3C\u7B56\u6247", made: true, type: "\uAE43\uD138 \uBD80\uCC44", look: "\uBC84\uB4E4\uC78E\uCC98\uB7FC \uAE38\uCB49\uD55C \uD478\uB974\uC2A4\uB984\uD55C \uAE43\uD138 \uBA87 \uC7A5\uC744 \uBAA8\uC740 \uBD80\uCC44, \uD574\uACE8 \uC625 \uC7A5\uC2DD", lookEn: "fan of a few long leaf-shaped pale blue feathers, small jade skull charm", skill: "\uADC0\uCC45", trig: { t: 6 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.2, decay: 0.85 }, slow: { pct: 0.1, sec: 1 } } },
  { id: "pangde", weapon: "\uACB0\uC0AC\uCC38\uB3C4", hanja: "\u6C7A\u6B7B\u65AC\u5200", made: true, type: "\uB300\uB3C4", look: "\uBB35\uC9C1\uD55C \uB300\uB3C4, \uAD00 \uBB38\uC591 \uCE7C\uB4F1, \uAC80\uC740 \uC220", lookEn: "heavy dao with a coffin emblem on the spine, black tassel", skill: "\uACB0\uC0AC \uB09C\uB3C4", trig: { t: 6 }, fx: { multi: { hits: 3, mult: 1 }, knock: { tiles: 0.3 } } },
  { id: "caoren", weapon: "\uD314\uBB38\uCCA0\uCC3D", hanja: "\u516B\u9580\u9435\u69CD", made: true, type: "\uCC3D", look: "\uC9E7\uACE0 \uAD75\uC740 \uCC3D, \uD314\uAC01 \uC1E0 \uBC29\uD328 \uC190\uC7A1\uC774", lookEn: "short thick spear with an octagonal iron shield guard", skill: "\uD314\uBB38 \uCCA0\uBCBD", trig: { n: 4 }, fx: { area: { r: 1, mult: 0.7 }, knock: { tiles: 0.3 }, slow: { pct: 0.3, sec: 1.5 } } },
  { id: "xunyu", weapon: "\uC655\uC88C\uC11C\uAD8C", hanja: "\u738B\u4F50\u66F8\u5377", made: true, type: "\uB450\uB8E8\uB9C8\uB9AC", look: "\uAE08 \uCD95\uC758 \uB450\uB8E8\uB9C8\uB9AC, \uBD89\uC740 \uB048", lookEn: "scroll with golden rollers and a red cord", skill: "\uC655\uC88C\uC758 \uC7AC", trig: { t: 10 }, fx: { aura: { haste: 0.14, sec: 5 } } },
  { id: "pangtong", weapon: "\uC5F0\uD658\uC1C4", hanja: "\u9023\u74B0\u9396", made: true, type: "\uC1E0\uC0AC\uC2AC", look: "\uACE0\uB9AC\uAC00 \uC774\uC5B4\uC9C4 \uC1E0\uC0AC\uC2AC, \uB05D\uC5D0 \uAC08\uACE0\uB9AC", lookEn: "linked iron chain ending in a hook", skill: "\uC5F0\uD658\uACC4", trig: { t: 7 }, fx: { chain: { n: 5, jump: 2, mult: 0.4, decay: 0.85 }, burn: { sec: 3, dps: 0.1 } } },
  { id: "madai", weapon: "\uC9C4\uCC3D\uB3C4", hanja: "\u9673\u5009\u5200", made: true, type: "\uB3C4", look: "\uD718\uC5B4\uC9C4 \uC11C\uB7C9 \uB3C4, \uB179\uC0C9 \uC220", lookEn: "curved western-frontier saber, green tassel", skill: "\uC9C4\uCC3D \uCC38\uACA9", trig: { n: 5 }, fx: { chain: { n: 3, jump: 1.5, mult: 0.3, decay: 0.85 }, exec: { below: 0.12 } } },
  { id: "yanyan", weapon: "\uD30C\uAD70\uAD81", hanja: "\u5DF4\u90E1\u5F13", made: true, type: "\uD65C", look: "\uC624\uB798 \uC4F4 \uB178\uC7A5\uC758 \uD65C, \uD770 \uC218\uC5FC \uAC19\uC740 \uC220", lookEn: "old veteran longbow with a long white beard-like tassel", skill: "\uB178\uC775\uC7A5 \uC7A5\uAD81", trig: { t: 6 }, fx: { line: { len: 6, w: 0.45, mult: 0.6 }, slow: { pct: 0.2, sec: 2 } } },
  { id: "fazheng", weapon: "\uCD09\uC911\uBB35\uD544", hanja: "\u8700\u4E2D\u58A8\u7B46", made: true, type: "\uD070 \uBD93", look: "\uBA39 \uBB3B\uC740 \uD070 \uBD93, \uC625 \uBD93\uB300", lookEn: "large calligraphy brush dripping ink, jade handle", skill: "\uCD09\uC911 \uBB35\uD654", trig: { t: 8 }, fx: { area: { r: 1.8, mult: 0.7 }, slow: { pct: 0.15, sec: 1.5 } } },
  { id: "zhoutai", weapon: "\uC0C1\uD754\uB3C4", hanja: "\u50B7\u75D5\u5200", made: true, type: "\uB3C4", look: "\uC774 \uBE60\uC9C4 \uD22C\uBC15\uD55C \uB3C4, \uBD89\uC740 \uBD95\uB300 \uAC10\uC740 \uC190\uC7A1\uC774", lookEn: "chipped rugged dao, grip wrapped in red bandages", skill: "\uBD88\uAD74\uC758 \uC0C1\uD754", trig: { n: 5 }, fx: { multi: { hits: 2, mult: 0.25 }, knock: { tiles: 0.5 }, brk: { pct: 0.15, sec: 3, r: 1 } } },
  { id: "huanggai", weapon: "\uCCA0\uD3B8", hanja: "\u9435\u97AD", type: "\uCCA0\uD3B8", look: "\uB9C8\uB514\uAC00 \uC9C4 \uC1E0\uB9C9\uB300 \uCC44\uCC0D, \uB05D\uC774 \uBD88\uADF8\uC2A4\uB984\uD558\uAC8C \uB2EC\uC544\uC624\uB984", lookEn: "segmented iron rod whip, its tip glowing red-hot", skill: "\uACE0\uC721 \uD654\uD3B8", trig: { n: 4 }, fx: { burn: { sec: 5, dps: 0.25 }, slow: { pct: 0.25, sec: 2 } } },
  { id: "lingtong", weapon: "\uBCF5\uC218\uCC3D", hanja: "\u5FA9\u8B90\u69CD", made: true, type: "\uCC3D", look: "\uAC80\uBD89\uC740 \uCC3D\uB0A0, \uAC80\uC740 \uC0C1\uC7A5 \uC220", lookEn: "spear with a dark-red blade and a black mourning tassel", skill: "\uBCF5\uC218\uC758 \uCC3D", trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.45 }, slow: { pct: 0.2, sec: 1 } } },
  { id: "sunshangxiang", weapon: "\uBE44\uC5F0\uAD81", hanja: "\u98DB\u71D5\u5F13", made: true, type: "\uD65C", look: "\uC81C\uBE44 \uB0A0\uAC1C \uBAA8\uC591 \uBD89\uC740 \uD65C, \uAE08\uBC29\uC6B8", lookEn: "red bow shaped like swallow wings, small golden bells", skill: "\uBE44\uC5F0 \uC5F0\uC0AC", trig: { n: 5 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.4, decay: 0.9 }, area: { r: 0.8, mult: 0.3 } } },
  { id: "huaxiong", weapon: "\uC0AC\uC218\uAD00\uB300\uB3C4", hanja: "\u6C5C\u6C34\u95DC\u5927\u5200", made: true, type: "\uB300\uB3C4", look: "\uAC70\uB300\uD55C \uB113\uC740 \uCE7C\uB0A0, \uC11C\uB7C9 \uBB38\uC591, \uAC80\uC740 \uD138 \uC220", lookEn: "giant broad dao with frontier engravings and a black fur tassel", skill: "\uC0AC\uC218\uAD00 \uB300\uCC38", trig: { t: 6 }, fx: { area: { r: 1.2, mult: 0.7 }, exec: { below: 0.12 } } },
  { id: "gaoshun", weapon: "\uD568\uC9C4\uC7A5\uCC3D", hanja: "\u9677\u9663\u9577\u69CD", made: true, type: "\uC7A5\uCC3D", look: "\uC544\uC8FC \uAE34 \uCC3D, \uAC80\uC740 \uC790\uB8E8, \uBD89\uC740 \uAE43\uBC1C", lookEn: "very long pike, black shaft, small red banner", skill: "\uD568\uC9C4 \uB3CC\uD30C", trig: { n: 5 }, fx: { line: { len: 3, w: 0.45, mult: 1 }, area: { r: 0.9, mult: 0.7 } } },
  { id: "zhangxiu", weapon: "\uBD81\uC9C0\uCCA0\uCC3D", hanja: "\u5317\u5730\u9435\u69CD", made: true, type: "\uCC3D", look: "\uC11C\uB9AC \uBB34\uB2AC \uC1E0 \uCC3D\uB0A0, \uD68C\uC0C9 \uD138 \uC220", lookEn: "iron spear with frost patterns, grey fur tassel", skill: "\uC644\uC131 \uAE30\uC2B5", trig: { n: 4 }, fx: { burn: { sec: 4, dps: 0.45 }, exec: { below: 0.15 } } },
  { id: "wenchou", weapon: "\uD558\uBD81\uCCA0\uCC3D", hanja: "\u6CB3\u5317\u9435\u69CD", made: true, type: "\uCC3D", look: "\uAD75\uC740 \uC1E0\uCC3D, \uAE08\uBE5B \uB760", lookEn: "thick iron spear with golden bands", skill: "\uD558\uBD81 \uC5F0\uACA9", trig: { t: 6 }, fx: { multi: { hits: 2, mult: 0.75 }, area: { r: 1, mult: 0.8 } } },
  { id: "mateng", weapon: "\uC11C\uB7C9\uCCA0\uADF9", hanja: "\u897F\u6DBC\u9435\u621F", made: true, type: "\uADF9", look: "\uC11C\uB7C9 \uBB38\uC591 \uC740\uBE5B \uADF9", lookEn: "silver ji halberd with western-frontier engravings", skill: "\uC11C\uB7C9 \uC5F0\uD0C0", trig: { t: 5 }, fx: { multi: { hits: 3, mult: 1.25 }, slow: { pct: 0.25, sec: 1.5 } } },
  { id: "zhangren", weapon: "\uB099\uBD09\uAD81", hanja: "\u843D\u9CF3\u5F13", made: true, type: "\uD65C", look: "\uBD09\uD669 \uAE43 \uBB34\uB2AC \uAC80\uC740 \uD65C", lookEn: "black bow engraved with phoenix-feather patterns", skill: "\uB099\uBD09\uD30C \uC800\uACA9", trig: { t: 7 }, fx: { line: { len: 5, w: 0.4, mult: 0.7 }, brk: { pct: 0.15, sec: 3 } } },
  { id: "huangzu", weapon: "\uAC15\uD558\uCCA0\uB178", hanja: "\u6C5F\u590F\u9435\u5F29", made: true, type: "\uC1E0\uB1CC", look: "\uBB34\uAC70\uC6B4 \uC1E0\uB1CC, \uAC15\uBB3C \uBB34\uB2AC", lookEn: "heavy iron crossbow with river-wave engravings", skill: "\uAC15\uD558 \uD654\uB178", trig: { n: 4 }, fx: { multi: { hits: 2, mult: 0.3 }, burn: { sec: 3, dps: 0.1 } } },
  { id: "chengong", weapon: "\uCDA9\uAC04\uC120", hanja: "\u5FE0\u8AEB\u6247", made: true, type: "\uD30C\uCD08\uC120", look: "\uB124\uBAA8\uC5D0 \uAC00\uAE4C\uC6B4 \uB113\uC740 \uD30C\uCD08 \uC78E \uBD80\uCC44, \uB300\uB098\uBB34 \uC190\uC7A1\uC774\uC5D0 \uBD89\uC740 \uB9E4\uB4ED", lookEn: "square-ish broad palm-leaf fan, bamboo handle with a red knot", skill: "\uCDA9\uAC04\uC758 \uD654\uACC4", trig: { t: 8 }, fx: { burn: { sec: 4, dps: 0.6 }, brk: { pct: 0.15, sec: 4, r: 1.5 } } }
];

// ../src/sim/sim.ts
var TPS = BALANCE.ticksPerSecond;
var MAX_TIER = TIERS.length - 1;
var GEO = buildMap();
var GEO4 = buildMap4Geo(MAP4);
var GEOVS = buildMapVs();
var DRAW_VALUE = BALANCE.draw.tierWeights.reduce((a, w, i) => a + w / 100 * BALANCE.units.attackByTier[i], 0) / BALANCE.draw.cost;
var SK = BALANCE.skills;
var CB = BALANCE.combos;
var COMBO_IDS = Object.keys(CB);
var REALM_ROSTER = Object.fromEntries(
  BALANCE.realm.kingdoms.map((k) => [k, Object.values(GENERALS).flat().filter((g) => g.faction === k).map((g) => g.id)])
);
var OWN_MULT = {
  sunquan: SK.sunquan.mult,
  xiangyu: SK.xiangyu.mult,
  jiaxu: SK.jiaxu.mult,
  caoren: SK.caoren.mult,
  xunyu: SK.xunyu.mult,
  madai: SK.madai.mult,
  yanyan: SK.yanyan.mult,
  zhoutai: SK.zhoutai.mult,
  lingtong: SK.lingtong.mult,
  chengong: SK.chengong.mult,
  gaoshun: SK.gaoshun.mult,
  zhangxiu: SK.zhangxiu.base,
  wenchou: SK.wenchou.base,
  fazheng: SK.fazheng.base,
  huanggai: SK.huanggai.base,
  huangzu: SK.huangzu.base,
  mateng: SK.mateng.base,
  pangtong: SK.pangtong.base,
  zhangren: SK.zhangren.base,
  huaxiong: SK.huaxiong.base
};
var AWK = new Map(AWAKEN.map((a) => [a.id, a]));

// ../src/net/records.ts
var RECORDS = {
  minRounds: 10,
  // rounds played (seated) for a game to count
  joinBy: 1,
  // seated by this round (the game's start): later joiners play, but the game is not recorded for them
  last: 10,
  // games kept in a profile
  mates: 10,
  // other players kept in a profile (the opponents: one player per team)
  hof: 10,
  // rows per ranking
  mains: 60,
  // generals kept in a profile's 궁합 map (`mains`)
  matchMin: 3,
  // games with a general before it can be the 궁합 장수
  rankAll: 3e3
  // values kept per ranking for "my rank" outside the top 10
};
var RANKS = ["avg", "round", "clears"];
function rankValues(pr) {
  if (!pr?.games) return null;
  return { avg: [Math.round(pr.dmgSum / pr.games)], round: [pr.bestRound], clears: pr.clears ? [pr.clears * 1e3 + Math.floor(pr.clears / pr.games * 999)] : [] };
}
__name(rankValues, "rankValues");
function moveRank(all, from, to) {
  for (const k of RANKS) {
    const list = all[k];
    for (const v of from?.[k] ?? []) {
      const i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1);
    }
    for (const v of to?.[k] ?? []) {
      let i = list.findIndex((x) => x < v);
      if (i < 0) i = list.length;
      list.splice(i, 0, v);
    }
    if (list.length > RECORDS.rankAll) list.length = RECORDS.rankAll;
  }
  return all;
}
__name(moveRank, "moveRank");
function buildRankAll(profiles, four) {
  const all = { avg: [], round: [], clears: [] };
  for (const p of profiles) {
    const v = rankValues(four ? p.four : p);
    if (v) for (const k of RANKS) all[k].push(...v[k]);
  }
  for (const k of RANKS) all[k] = all[k].sort((a, b) => b - a).slice(0, RECORDS.rankAll);
  return all;
}
__name(buildRankAll, "buildRankAll");
function myRanks(all, pr) {
  const v = rankValues(pr);
  if (!v || !pr) return null;
  const rank = /* @__PURE__ */ __name((k) => v[k].length ? 1 + (all?.[k] ?? []).filter((x) => x > v[k][0]).length : 0, "rank");
  return {
    avg: { v: v.avg[0], n: pr.games, rank: rank("avg") },
    round: { v: pr.bestRound, n: pr.bestRoundAt, rank: rank("round") },
    clears: { v: pr.clears, n: pr.games, rank: rank("clears") }
  };
}
__name(myRanks, "myRanks");
var emptyHof = /* @__PURE__ */ __name(() => ({ avg: [], round: [], clears: [] }), "emptyHof");
var teamOfSeat = /* @__PURE__ */ __name((seat) => seat - 1, "teamOfSeat");
function summaryKey(s) {
  return JSON.stringify({ kills: s.kills, dmg: s.dmg, stats: s.stats, field: s.field, vs: s.vs, awk: s.awk });
}
__name(summaryKey, "summaryKey");
function validSummary(x, round, teams) {
  const s = x;
  const perTeam = /* @__PURE__ */ __name((v) => Array.isArray(v) && v.length === teams && v.every((n) => Number.isFinite(n) && n >= 0), "perTeam");
  if (!s || typeof s !== "object" || !perTeam(s.kills) || !s.dmg || !perTeam(s.dmg.total) || !s.stats || !perTeam(s.stats.draws)) return null;
  const keys = /* @__PURE__ */ __name((v) => Array.isArray(v) && v.length <= 40 && v.every((k) => typeof k === "string" && k.length <= 40), "keys");
  if (s.field !== void 0 && !(Array.isArray(s.field) && s.field.length === teams && s.field.every(keys))) return null;
  if (s.vs !== void 0 && !(s.vs && typeof s.vs === "object" && [-1, 0, 1].includes(s.vs.winner))) return null;
  if (s.awk !== void 0 && !(Array.isArray(s.awk) && s.awk.length === teams && s.awk.every(keys))) return null;
  if (round >= 0 && Math.abs((s.round | 0) - round) > 1) return null;
  if (JSON.stringify(s).length > 2e4) return null;
  return s;
}
__name(validSummary, "validSummary");
function agreedSummary(reports, seatedOnline) {
  if (seatedOnline <= 1) return reports[0] ?? null;
  const count = /* @__PURE__ */ new Map();
  for (const r of reports) {
    const k = summaryKey(r);
    const n = (count.get(k) ?? 0) + 1;
    count.set(k, n);
    if (n >= 2) return r;
  }
  return null;
}
__name(agreedSummary, "agreedSummary");
function roundsPlayed(p, round) {
  return round - p.joinRound;
}
__name(roundsPlayed, "roundsPlayed");
function eligible(p, round) {
  return p.joinRound <= RECORDS.joinBy && roundsPlayed(p, round) >= RECORDS.minRounds;
}
__name(eligible, "eligible");
function knownDef(k) {
  try {
    return getDef(k);
  } catch {
    return void 0;
  }
}
__name(knownDef, "knownDef");
function topGenerals(byDef, n) {
  return Object.entries(byDef).filter(([k]) => k.startsWith("g:")).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}
__name(topGenerals, "topGenerals");
function gameRecords(sum, players, at) {
  const out = [];
  for (const p of players) {
    if (!eligible(p, sum.round)) continue;
    const t = Math.min(teamOfSeat(p.seat), sum.dmg.total.length - 1);
    const byDef = sum.dmg.byDef[t];
    const cat = {};
    for (const [k, v] of Object.entries(byDef)) {
      const c = getDef(k)?.category;
      if (c) cat[c] = (cat[c] ?? 0) + v;
    }
    const at0 = /* @__PURE__ */ __name((arr) => arr[p.joinRound] ?? 0, "at0");
    out.push({
      p,
      row: { at, round: sum.round, won: sum.won, ...sum.conquered ? { conquered: true } : {}, ...sum.mongol ? { mongol: true } : {}, dmg: sum.dmg.total[t], team: t, top: topGenerals(byDef, 1)[0] ?? "", ...sum.awk?.[t]?.length ? { awk: sum.awk[t].length } : {} },
      cat,
      top3: topGenerals(byDef, 3),
      field: [...new Set(sum.field?.[t] ?? [])].filter((k) => k.startsWith("g:") && knownDef(k)).slice(0, 40),
      kills: Math.max(0, sum.kills[t] - at0(sum.stats.killsAt[t])),
      draws: Math.max(0, sum.stats.draws[t] - at0(sum.stats.drawsAt[t])),
      firstAncient: sum.stats.firstAncient[t],
      // passed: a later round was reached, or the game was won at it (60: the CLEAR, 70: 완전 정복)
      // the boss of the last round reached: 90 (손오공) = 완전 정복, 80 (진시황) = 진시황 격파, 70 (징기스칸) = 몽고
      // 격퇴, 60 = the CLEAR
      bosses: BOSS_ROUNDS.filter((r) => r > p.joinRound && r <= sum.round).map((r) => [r, r < sum.round || (r === BALANCE.rounds.total ? !!sum.conquered : r === BALANCE.wukong.from - 1 ? !!sum.qin : r === BALANCE.terracotta.from - 1 ? !!sum.mongol : sum.won)]),
      mates: players.filter((o) => o !== p).map((o) => ({ pub: o.pub, nick: o.nick })),
      // one player per team: the other side
      awk: (sum.awk?.[t] ?? []).filter((n) => knownDef(`g:${n}`)).slice(0, 60)
    });
  }
  return out;
}
__name(gameRecords, "gameRecords");
function emptyProfile(pub, nick) {
  return {
    pub,
    nick,
    games: 0,
    clears: 0,
    bestRound: 0,
    bestRoundAt: 0,
    bestDmg: 0,
    dmgSum: 0,
    roundSum: 0,
    playMs: 0,
    kills: 0,
    draws: 0,
    ancSum: 0,
    ancN: 0,
    side: [0, 0],
    cat: {},
    gens: {},
    lossAt: {},
    boss: {},
    mates: {},
    last: []
  };
}
__name(emptyProfile, "emptyProfile");
function addGame(pr, g) {
  const r = g.row;
  pr.nick = g.p.nick;
  pr.games++;
  if (r.won) pr.clears++;
  if (r.conquered) pr.conquests = (pr.conquests ?? 0) + 1;
  if (r.mongol) pr.mongols = (pr.mongols ?? 0) + 1;
  if (r.round > pr.bestRound) {
    pr.bestRound = r.round;
    pr.bestRoundAt = r.at;
  }
  pr.bestDmg = Math.max(pr.bestDmg, r.dmg);
  pr.dmgSum += r.dmg;
  pr.roundSum += r.round;
  pr.playMs += g.p.playMs;
  pr.kills += g.kills;
  pr.draws += g.draws;
  if (g.firstAncient) {
    pr.ancSum += g.firstAncient;
    pr.ancN++;
  }
  pr.side[r.team] = (pr.side[r.team] ?? 0) + 1;
  for (const [c, v] of Object.entries(g.cat)) pr.cat[c] = (pr.cat[c] ?? 0) + v;
  for (const k of g.top3) {
    const v = pr.gens[k] ??= [0, 0];
    v[0]++;
    if (r.won) v[1]++;
  }
  if (!r.won) pr.lossAt[r.round] = (pr.lossAt[r.round] ?? 0) + 1;
  for (const [round, passed] of g.bosses) {
    const v = pr.boss[round] ??= [0, 0];
    v[0]++;
    if (passed) v[1]++;
  }
  for (const m of g.mates) {
    const v = pr.mates[m.pub] ??= [m.nick, 0, 0];
    v[0] = m.nick;
    v[1]++;
    if (r.won) v[2]++;
  }
  const mates = Object.entries(pr.mates);
  if (mates.length > RECORDS.mates) {
    mates.sort((a, b) => b[1][1] - a[1][1]);
    pr.mates = Object.fromEntries(mates.slice(0, RECORDS.mates));
  }
  pr.last = [r, ...pr.last].slice(0, RECORDS.last);
  for (const n of g.awk ?? []) (pr.awk ??= {})[n] = (pr.awk[n] ?? 0) + 1;
  return pr;
}
__name(addGame, "addGame");
function addMains(pr, g) {
  if (!g.field?.length) return pr;
  const m = pr.mains ??= {};
  for (const k of g.field) {
    const v = m[k] ??= [0, 0];
    v[0]++;
    v[1] += g.row.dmg;
  }
  const list = Object.entries(m);
  if (list.length > RECORDS.mains) {
    const now = new Set(g.field);
    list.sort((a, b) => b[1][0] - a[1][0] || +now.has(b[0]) - +now.has(a[0]) || b[1][1] - a[1][1]);
    pr.mains = Object.fromEntries(list.slice(0, RECORDS.mains));
  }
  return pr;
}
__name(addMains, "addMains");
function updateHof(h, pr) {
  const put = /* @__PURE__ */ __name((list, row, order) => [...(list ?? []).filter((x) => x.pub !== row.pub), row].sort(order).slice(0, RECORDS.hof), "put");
  const base = { pub: pr.pub, nick: pr.nick };
  h.avg = put(h.avg, { ...base, v: Math.round(pr.dmgSum / Math.max(1, pr.games)), n: pr.games }, (a, b) => b.v - a.v);
  h.round = put(h.round, { ...base, v: pr.bestRound, n: pr.bestRoundAt || Number.MAX_SAFE_INTEGER }, (a, b) => b.v - a.v || a.n - b.n);
  h.clears = put(h.clears, { ...base, v: pr.clears, n: pr.games }, (a, b) => b.v - a.v || b.v / Math.max(1, b.n) - a.v / Math.max(1, a.n));
  return h;
}
__name(updateHof, "updateHof");
async function pubId(uid) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`samguk:${uid}`));
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}
__name(pubId, "pubId");
var SEASON_KEY = "season";
var PAST_SEASONS_KEY = "seasons";
var PAST_TOP = 3;
var profileKey = /* @__PURE__ */ __name((pub, season = 0) => season > 0 ? `p${season}:${pub}` : `p:${pub}`, "profileKey");
var nameKey = /* @__PURE__ */ __name((nick) => `n:${nick.toLowerCase()}`, "nameKey");
var hofKey = /* @__PURE__ */ __name((season = 0) => season > 0 ? `hof:${season}` : "hof", "hofKey");
var hof4Key = /* @__PURE__ */ __name((season = 0) => season > 0 ? `hof4:${season}` : "hof4", "hof4Key");
var hofVsKey = /* @__PURE__ */ __name((season = 0) => season > 0 ? `hofvs:${season}` : "hofvs", "hofVsKey");
var VS = {
  rateMin: 10
  // games before a player shows in the 승률 ranking
};
var emptyHofVs = /* @__PURE__ */ __name(() => ({ wins: [], rate: [] }), "emptyHofVs");
function vsResults(winner, players) {
  if (players.length < 2) return [];
  return players.map((p) => ({ pub: p.pub, nick: p.nick, res: winner === -1 ? 2 : teamOfSeat(p.seat) === winner ? 0 : 1 }));
}
__name(vsResults, "vsResults");
var vsGames = /* @__PURE__ */ __name((v) => v[0] + v[1] + v[2], "vsGames");
function vsValues(v) {
  if (!v || !vsGames(v)) return null;
  const n = vsGames(v);
  return { wins: [v[0]], rate: n >= VS.rateMin ? [Math.round(v[0] / n * 1e3)] : [] };
}
__name(vsValues, "vsValues");
function myVsRanks(all, v) {
  const val = vsValues(v);
  if (!val || !v) return null;
  const rank = /* @__PURE__ */ __name((k) => val[k].length ? 1 + (all?.[k] ?? []).filter((x) => x > val[k][0]).length : 0, "rank");
  return { wins: { v: v[0], n: vsGames(v), rank: rank("wins") }, rate: { v: val.rate[0] ?? 0, n: vsGames(v), rank: rank("rate") } };
}
__name(myVsRanks, "myVsRanks");
function updateHofVs(h, pub, nick, v, before) {
  const n = vsGames(v);
  const put = /* @__PURE__ */ __name((list, row, order) => [...list.filter((x) => x.pub !== pub), ...row ? [row] : []].sort(order).slice(0, RECORDS.hof), "put");
  h.wins = put(h.wins ?? [], { pub, nick, v: v[0], n }, (a, b) => b.v - a.v || a.n - b.n);
  h.rate = put(h.rate ?? [], n >= VS.rateMin ? { pub, nick, v: Math.round(v[0] / n * 1e3), n } : null, (a, b) => b.v - a.v || b.n - a.n);
  if (h.all) {
    const from = vsValues(before);
    const to = vsValues(v);
    for (const k of ["wins", "rate"]) {
      const list = h.all[k];
      for (const x of from?.[k] ?? []) {
        const i = list.indexOf(x);
        if (i >= 0) list.splice(i, 1);
      }
      for (const x of to?.[k] ?? []) {
        let i = list.findIndex((y) => y < x);
        if (i < 0) i = list.length;
        list.splice(i, 0, x);
      }
      if (list.length > RECORDS.rankAll) list.length = RECORDS.rankAll;
    }
  }
  return h;
}
__name(updateHofVs, "updateHofVs");
function buildVsAll(profiles) {
  const all = { wins: [], rate: [] };
  for (const p of profiles) {
    const v = vsValues(p.vs);
    if (v) all.wins.push(...v.wins), all.rate.push(...v.rate);
  }
  all.wins.sort((a, b) => b - a);
  all.rate.sort((a, b) => b - a);
  return all;
}
__name(buildVsAll, "buildVsAll");
async function recordVs(kv, rows, season = 0) {
  if (!rows.length) return 0;
  let writes = 0;
  const key2 = hofVsKey(season);
  const hof = { ...emptyHofVs(), ...await kv.get(key2) ?? {} };
  for (const r of rows) {
    const old = await kv.get(profileKey(r.pub, season));
    const pr = old ?? emptyProfile(r.pub, r.nick);
    const before = pr.vs ? [...pr.vs] : void 0;
    pr.nick = r.nick;
    const v = pr.vs ??= [0, 0, 0];
    v[r.res]++;
    await kv.put(profileKey(r.pub, season), pr);
    writes++;
    if (old?.nick !== pr.nick) {
      await kv.put(nameKey(pr.nick), pr.pub);
      writes++;
    }
    updateHofVs(hof, pr.pub, pr.nick, v, before);
  }
  await kv.put(key2, hof);
  return writes + 1;
}
__name(recordVs, "recordVs");
var HOF_KEY = "hof";
function forgetPlayer(store, pub) {
  const put = /* @__PURE__ */ new Map();
  const del = [];
  const dropRows = /* @__PURE__ */ __name((o, fields) => {
    let changed = false;
    for (const f of fields) {
      const rows = o[f];
      if (rows?.some((r) => r.pub === pub)) o[f] = rows.filter((r) => r.pub !== pub), changed = true;
    }
    return changed;
  }, "dropRows");
  const RANK_FIELDS = ["avg", "round", "clears", "wins", "rate"];
  for (const [k, v] of store) {
    if (/^p\d*:/.test(k)) {
      if (k.endsWith(`:${pub}`)) {
        del.push(k);
        continue;
      }
      const pr = structuredClone(v);
      let changed = false;
      for (const p of [pr, pr.four]) if (p?.mates && pub in p.mates) delete p.mates[pub], changed = true;
      if (changed) put.set(k, pr);
    } else if (k.startsWith("n:")) {
      if (v === pub) del.push(k);
    } else if (/^hof(4|vs)?(:\d+)?$/.test(k)) {
      const h = structuredClone(v);
      if (dropRows(h, RANK_FIELDS)) put.set(k, h);
    } else if (k === PAST_SEASONS_KEY) {
      const past = structuredClone(v);
      let changed = false;
      for (const s of past) if (dropRows(s.top, RANK_FIELDS)) changed = true;
      if (changed) put.set(k, past);
    }
  }
  return { put, del };
}
__name(forgetPlayer, "forgetPlayer");
var isSeasonRecordKey = /* @__PURE__ */ __name((key2, season) => season > 0 && (key2.startsWith(`p${season}:`) || key2 === hofKey(season) || key2 === hof4Key(season) || key2 === hofVsKey(season)), "isSeasonRecordKey");
function archiveSeason(cur, hof, now) {
  if (cur.no <= 0) return null;
  return { no: cur.no, startedAt: cur.startedAt, endedAt: now, top: { avg: hof.avg.slice(0, PAST_TOP), round: hof.round.slice(0, PAST_TOP), clears: hof.clears.slice(0, PAST_TOP) } };
}
__name(archiveSeason, "archiveSeason");
async function recordGames(kv, games, season = 0, mode = 2) {
  if (!games.length) return 0;
  let writes = 0;
  const four = mode === 4;
  const key2 = four ? hof4Key(season) : hofKey(season);
  const hof = { ...emptyHof(), ...await kv.get(key2) ?? {} };
  for (const g of games) {
    const old = await kv.get(profileKey(g.p.pub, season));
    const oldNick = old?.nick;
    const before = rankValues(four ? old?.four : old);
    const base = old ?? emptyProfile(g.p.pub, g.p.nick);
    let pr;
    if (four) {
      base.nick = g.p.nick;
      base.four = addGame(base.four ?? emptyProfile(g.p.pub, g.p.nick), g);
      pr = base;
    } else pr = addGame(base, g);
    addMains(pr, g);
    if (hof.all) moveRank(hof.all, before, rankValues(four ? pr.four : pr));
    await kv.put(profileKey(g.p.pub, season), pr);
    writes++;
    if (oldNick !== pr.nick) {
      await kv.put(nameKey(pr.nick), pr.pub);
      writes++;
    }
    updateHof(hof, four ? pr.four : pr);
  }
  await kv.put(key2, hof);
  return writes + 1;
}
__name(recordGames, "recordGames");

// ../src/net/budget.ts
var BUDGET = {
  freeGbs: 13e3,
  // per UTC day (Workers Free)
  guard: 0.8,
  // room 2 closes for new games at this share of the free amount
  gbPerSecond: 0.128,
  // a Durable Object is billed for 128 MB
  secondsPerMessage: 0.01,
  // estimated billed time per handled message (measured live: see docs/network.md)
  baseGbs: 300
  // headroom for what the rooms do not count: the Lobby, alarms, connects (generous)
};
var budgetKey = /* @__PURE__ */ __name((now) => `gbs:${new Date(now).toISOString().slice(0, 10)}`, "budgetKey");
function gameGbs(messages, awakeMs) {
  return BUDGET.gbPerSecond * (messages * BUDGET.secondsPerMessage + awakeMs / 1e3);
}
__name(gameGbs, "gameGbs");
function secondRoomOpen(todayGbs) {
  return todayGbs + BUDGET.baseGbs < BUDGET.freeGbs * BUDGET.guard;
}
__name(secondRoomOpen, "secondRoomOpen");

// ../src/edition.ts
var EDITION = false ? "onestore" : "web";
var ONESTORE = EDITION === "onestore";

// ../src/net/rooms.ts
var MAX_ROOMS = ONESTORE ? 40 : 4;
var EMPTY_CLOSE_MS = 3e4;
var ROOMS_FULL = "\uBC29\uC774 \uBAA8\uB450 \uB9CC\uB4E4\uC5B4\uC84C\uC2B5\uB2C8\uB2E4. \uBE48 \uBC29\uC774 \uC0DD\uAE30\uBA74 \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694.";
var ROOMS_BUDGET = "\uC624\uB298\uC740 \uC0AC\uC6A9\uB7C9\uC774 \uB9CE\uC544 \uBC29\uC744 1\uAC1C\uB9CC \uC5F4 \uC218 \uC788\uC5B4\uC694";
function freeSlot(rooms) {
  for (let n = 1; n <= MAX_ROOMS; n++) if (!rooms[n]) return n;
  return 0;
}
__name(freeSlot, "freeSlot");
function newRoom(room, mode, now) {
  const n = mode === 4 ? NET.seats4 : NET.seats;
  return { room, round: 0, playing: false, seated: 0, freeSeats: n, spectators: 0, names: Array.from({ length: n }, () => ""), ...modeField(mode), emptySince: now };
}
__name(newRoom, "newRoom");
var isEmptyRoom = /* @__PURE__ */ __name((r) => !r.playing && r.seated === 0 && r.spectators === 0, "isEmptyRoom");
function withEmptySince(prev, info, now) {
  const { emptySince: _, ...rest } = info;
  if (!isEmptyRoom(info)) return rest;
  return { ...rest, emptySince: prev?.emptySince ?? now };
}
__name(withEmptySince, "withEmptySince");
function dueToClose(rooms, now) {
  return Object.values(rooms).filter((r) => r.emptySince !== void 0 && isEmptyRoom(r) && now - r.emptySince >= EMPTY_CLOSE_MS).map((r) => r.room);
}
__name(dueToClose, "dueToClose");
function nextCloseAt(rooms) {
  let at = 0;
  for (const r of Object.values(rooms)) if (r.emptySince !== void 0 && isEmptyRoom(r) && (!at || r.emptySince + EMPTY_CLOSE_MS < at)) at = r.emptySince + EMPTY_CLOSE_MS;
  return at;
}
__name(nextCloseAt, "nextCloseAt");
function roomWakeAction(st, now) {
  if (st.started || st.connected > 0) return "keep";
  if (st.emptyAt && now - st.emptyAt < EMPTY_CLOSE_MS) return "wait";
  return "close";
}
__name(roomWakeAction, "roomWakeAction");
function afterCloseAsk(rooms, n, result) {
  const out = { ...rooms };
  if (!out[n]) return out;
  if (result === "busy") {
    const { emptySince: _, ...rest } = out[n];
    out[n] = rest;
  } else delete out[n];
  return out;
}
__name(afterCloseAsk, "afterCloseAsk");
var STALE_EMPTY_MS = 6e4;
function staleEmpty(rooms, now, seen, asked) {
  const out = [];
  for (const k of [...seen.keys()]) if (!rooms[k]) seen.delete(k);
  for (const r of Object.values(rooms)) {
    if (!isEmptyRoom(r)) {
      seen.delete(r.room);
      continue;
    }
    const since = Math.min(seen.get(r.room) ?? now, r.emptySince ?? now);
    seen.set(r.room, since);
    if (now - since > STALE_EMPTY_MS && now - (asked.get(r.room) ?? -Infinity) > STALE_EMPTY_MS) {
      asked.set(r.room, now);
      out.push(r.room);
    }
  }
  return out;
}
__name(staleEmpty, "staleEmpty");
function createRefusal(rooms, budgetOpen) {
  if (!freeSlot(rooms)) return ROOMS_FULL;
  if (!budgetOpen && Object.keys(rooms).length >= 1) return ROOMS_BUDGET;
  return "";
}
__name(createRefusal, "createRefusal");
function mayStart(rooms, room, budgetOpen) {
  return budgetOpen || !Object.values(rooms).some((r) => r.room !== room && r.playing);
}
__name(mayStart, "mayStart");
var roomList = /* @__PURE__ */ __name((rooms) => Object.values(rooms).sort((a, b) => a.room - b.room), "roomList");

// ../src/net/accounts.ts
var ACCOUNTS = {
  minPassword: 8,
  maxPassword: 64,
  iterations: 1e5,
  // PBKDF2-SHA-256 (the Workers runtime allows up to 100k)
  tokenDays: 30,
  failMax: 5,
  // failed log-ins per nickname and per IP ...
  failWindowMs: 10 * 6e4
  // ... in this window
};
var NICK_RE = /^[가-힣A-Za-z0-9]{2,12}$/;
var accountKey = /* @__PURE__ */ __name((nick) => `a:${nick.toLowerCase()}`, "accountKey");
var SECRET_KEY = "acct-secret";
var hex = /* @__PURE__ */ __name((b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join(""), "hex");
var unhex = /* @__PURE__ */ __name((h) => Uint8Array.from((h.match(/../g) ?? []).map((x) => parseInt(x, 16))), "unhex");
var b64u = /* @__PURE__ */ __name((s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64u");
var unb64u = /* @__PURE__ */ __name((s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))), "unb64u");
async function pbkdf2(password, salt, iter) {
  const key2 = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key2, 256));
}
__name(pbkdf2, "pbkdf2");
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
__name(same, "same");
function checkSignUp(nick, password) {
  if (!NICK_RE.test(nick)) return "\uB2C9\uB124\uC784\uC740 \uD55C\uAE00\xB7\uC601\uBB38\xB7\uC22B\uC790 2~12\uC790\uC785\uB2C8\uB2E4";
  if (password.length < ACCOUNTS.minPassword) return `\uBE44\uBC00\uBC88\uD638\uB294 ${ACCOUNTS.minPassword}\uC790 \uC774\uC0C1\uC785\uB2C8\uB2E4`;
  if (password.length > ACCOUNTS.maxPassword) return `\uBE44\uBC00\uBC88\uD638\uB294 ${ACCOUNTS.maxPassword}\uC790 \uC774\uD558\uC785\uB2C8\uB2E4`;
  return null;
}
__name(checkSignUp, "checkSignUp");
async function signUp(kv, nick, password, uid, now) {
  const bad = checkSignUp(nick, password);
  if (bad) return { ok: false, error: bad };
  if (await kv.get(accountKey(nick))) return { ok: false, error: "\uC774\uBBF8 \uC788\uB294 \uB2C9\uB124\uC784\uC785\uB2C8\uB2E4" };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const account = { nick, pub: await pubId(uid), salt: hex(salt), hash: await pbkdf2(password, salt, ACCOUNTS.iterations), iter: ACCOUNTS.iterations, at: now };
  await kv.put(accountKey(nick), account);
  const pr = await kv.get(profileKey(account.pub));
  if (pr) {
    pr.nick = nick;
    await kv.put(profileKey(account.pub), pr);
    const hof = await kv.get(HOF_KEY);
    if (hof) {
      const h = { ...emptyHof(), ...hof };
      for (const list of [h.avg, h.round, h.clears]) for (const r of list) if (r.pub === account.pub) r.nick = nick;
      await kv.put(HOF_KEY, h);
    }
  }
  await kv.put(nameKey(nick), account.pub);
  return { ok: true, account };
}
__name(signUp, "signUp");
async function logIn(kv, nick, password) {
  if (!NICK_RE.test(nick) || password.length > ACCOUNTS.maxPassword) return null;
  const a = await kv.get(accountKey(nick));
  if (!a) {
    await pbkdf2(password, new Uint8Array(16), ACCOUNTS.iterations);
    return null;
  }
  return same(await pbkdf2(password, unhex(a.salt), a.iter), a.hash) ? a : null;
}
__name(logIn, "logIn");
async function tokenSecret(kv) {
  let raw = await kv.get(SECRET_KEY);
  if (!raw) {
    raw = hex(crypto.getRandomValues(new Uint8Array(32)));
    await kv.put(SECRET_KEY, raw);
  }
  return crypto.subtle.importKey("raw", unhex(raw), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
__name(tokenSecret, "tokenSecret");
async function makeToken(secret, a, now) {
  const body = b64u(JSON.stringify({ n: a.nick, p: a.pub, e: now + ACCOUNTS.tokenDays * 864e5 }));
  return `${body}.${hex(await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(body)))}`;
}
__name(makeToken, "makeToken");
async function verifyToken(secret, token, now) {
  const [body, sig] = token.split(".");
  if (!body || !sig || sig.length !== 64 || !/^[0-9a-f]+$/.test(sig)) return null;
  if (!await crypto.subtle.verify("HMAC", secret, unhex(sig), new TextEncoder().encode(body))) return null;
  try {
    const t = JSON.parse(unb64u(body));
    return t.e > now && typeof t.n === "string" && t.n.length > 0 && t.n.length <= 16 && typeof t.p === "string" ? { nick: t.n, pub: t.p } : null;
  } catch {
    return null;
  }
}
__name(verifyToken, "verifyToken");
var FailLimiter = class {
  static {
    __name(this, "FailLimiter");
  }
  fails = /* @__PURE__ */ new Map();
  blocked(key2, now) {
    return this.recent(key2, now).length >= ACCOUNTS.failMax;
  }
  fail(key2, now) {
    this.fails.set(key2, [...this.recent(key2, now), now]);
  }
  clear(key2) {
    this.fails.delete(key2);
  }
  recent(key2, now) {
    const list = (this.fails.get(key2) ?? []).filter((t) => now - t < ACCOUNTS.failWindowMs);
    if (list.length) this.fails.set(key2, list);
    else this.fails.delete(key2);
    return list;
  }
};

// ../src/net/lolcast.ts
var LOLCAST = {
  apiKey: "AIzaSyBE0jnW4b09Fh7xLcuPHrYFZXh4HbmyZHg",
  authDomain: "lolcast.kr",
  projectId: "lolcast-dab2d",
  databaseURL: "https://lolcast-dab2d-default-rtdb.firebaseio.com",
  appId: "1:706992585618:web:5ba24340aed85b06995f4b"
};
var LOLCAST_MARK = "\xB7\uB864\uCE90";
var KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
var SKEW_S = 60;
var lolcastKey = /* @__PURE__ */ __name((uid) => `lc:${uid}`, "lolcastKey");
var keyCache = null;
var keyLoad = null;
function maxAge(cc) {
  const m = /(?:^|,)\s*max-age=(\d+)/i.exec(cc ?? "");
  return m && !/no-store|no-cache/i.test(cc ?? "") ? Number(m[1]) : 0;
}
__name(maxAge, "maxAge");
async function googleKeys(fetcher, now) {
  if (keyCache && keyCache.until > now) return keyCache.keys;
  keyLoad ??= (async () => {
    try {
      const r = await fetcher(KEYS_URL);
      if (!r.ok) throw new Error(`keys ${r.status}`);
      const { keys } = await r.json();
      const map = /* @__PURE__ */ new Map();
      for (const k of keys) {
        if (k.kty !== "RSA" || !k.kid) continue;
        map.set(k.kid, await crypto.subtle.importKey("jwk", { kty: "RSA", n: k.n, e: k.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]));
      }
      keyCache = { keys: map, until: now + maxAge(r.headers.get("Cache-Control")) * 1e3 };
      return map;
    } finally {
      keyLoad = null;
    }
  })();
  return keyLoad;
}
__name(googleKeys, "googleKeys");
var unb64u2 = /* @__PURE__ */ __name((s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), "unb64u");
var json = /* @__PURE__ */ __name((s) => JSON.parse(new TextDecoder().decode(unb64u2(s))), "json");
async function verifyIdToken(token, fetcher, now = Date.now(), projectId = LOLCAST.projectId) {
  const parts = token.split(".");
  if (parts.length !== 3 || token.length > 4096) return null;
  try {
    const head = json(parts[0]);
    const p = json(parts[1]);
    if (head.alg !== "RS256" || !head.kid) return null;
    const t = now / 1e3;
    if (p.aud !== projectId || p.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof p.exp !== "number" || p.exp <= t) return null;
    if (typeof p.iat !== "number" || p.iat > t + SKEW_S) return null;
    if (typeof p.auth_time === "number" && p.auth_time > t + SKEW_S) return null;
    if (typeof p.sub !== "string" || !p.sub || p.sub.length > 128) return null;
    let keys = await googleKeys(fetcher, now);
    if (!keys.has(head.kid)) {
      keyCache = null;
      keys = await googleKeys(fetcher, now);
    }
    const key2 = keys.get(head.kid);
    if (!key2) return null;
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key2, unb64u2(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return ok ? p.sub : null;
  } catch {
    return null;
  }
}
__name(verifyIdToken, "verifyIdToken");
function cleanNick(n) {
  return [...n.replace(/[<>&"\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "").trim()].slice(0, 10).join("").trim();
}
__name(cleanNick, "cleanNick");
var defaultNick = /* @__PURE__ */ __name((uid) => `\uC0AC\uC6A9\uC790${uid.slice(-4)}`, "defaultNick");
async function readNickname(uid, idToken, fetcher, projectId = LOLCAST.projectId) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}?mask.fieldPaths=nickname`;
  try {
    const r = await fetcher(url, { headers: { Authorization: `Bearer ${idToken}` } });
    if (r.status === 404) return "";
    if (!r.ok) return void 0;
    const doc = await r.json();
    return cleanNick(doc.fields?.nickname?.stringValue ?? "");
  } catch {
    return void 0;
  }
}
__name(readNickname, "readNickname");
async function lolcastLogIn(kv, uid, chatNick, now) {
  const old = await kv.get(lolcastKey(uid));
  const nick = chatNick || old?.nick || defaultNick(uid);
  const shown = await kv.get(accountKey(nick)) ? `${nick}${LOLCAST_MARK}` : nick;
  const link = { nick, shown, pub: old?.pub ?? await pubId(`lolcast:${uid}`), at: now };
  if (!old || old.nick !== nick || old.shown !== shown) await kv.put(lolcastKey(uid), link);
  return { nick: link.shown, pub: link.pub };
}
__name(lolcastLogIn, "lolcastLogIn");

// ../src/net/match.ts
var MATCH = {
  offerMs: 15e3,
  // an offer to a player who started alone waits this long for 수락
  soloAfterMs: 25e3,
  // the client offers 혼자 시작 after this long without a match
  vsGapStart: 150,
  // 경쟁: the rating gap allowed at once ...
  vsGapPerSec: 25,
  // ... + this per second of the longer wait ...
  vsGapMax: 1200,
  // ... up to this (then anyone)
  recheckMs: 3e3,
  // 경쟁 with 2+ unmatched waiting: look again this often (the DO alarm; no client polling)
  ratingStart: 1e3,
  eloK: 32
};
var vsGap = /* @__PURE__ */ __name((waitMs) => Math.min(MATCH.vsGapMax, MATCH.vsGapStart + MATCH.vsGapPerSec * waitMs / 1e3), "vsGap");
var canPair = /* @__PURE__ */ __name((a, b, now) => a.kind === b.kind && a.kind !== "coop4" && a.pid !== b.pid && !a.offer && !b.offer && (a.kind === "coop" || Math.abs(a.rating - b.rating) <= vsGap(now - Math.min(a.since, b.since))), "canPair");
function pairs(ws, now) {
  const free = ws.filter((w) => !w.offer).sort((a, b) => a.since - b.since);
  const used = /* @__PURE__ */ new Set();
  const out = [];
  for (const a of free) {
    if (used.has(a.pid)) continue;
    let best;
    for (const b of free) {
      if (used.has(b.pid) || b === a || a.soft && b.soft || !canPair(a, b, now)) continue;
      if (!best || (a.kind === "vs" ? Math.abs(a.rating - b.rating) < Math.abs(a.rating - best.rating) : b.since < best.since)) best = b;
    }
    if (best) {
      used.add(a.pid);
      used.add(best.pid);
      out.push([a, best]);
    }
  }
  return out;
}
__name(pairs, "pairs");
function group4(ws) {
  const free = ws.filter((w) => w.kind === "coop4" && !w.offer && !w.soft).sort((a, b) => a.since - b.since);
  return free.length >= 4 ? free.slice(0, 4) : [];
}
__name(group4, "group4");
var offerReady = /* @__PURE__ */ __name((a, b) => (!a.soft || !!a.accepted) && (!b.soft || !!b.accepted), "offerReady");

// src/index.ts
function isAdmin(req, env2) {
  const want = env2.ADMIN_SECRET;
  const got = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!want || got.length !== want.length) return false;
  const enc = new TextEncoder();
  return crypto.subtle.timingSafeEqual(enc.encode(got), enc.encode(want));
}
__name(isAdmin, "isAdmin");
var TPS2 = 20;
var RESTART_AFTER_MS = 1e4;
var CMD_TYPES = /* @__PURE__ */ new Set(["draw", "place", "store", "merge", "keep", "sell", "upgrade", "mergeTier", "refund", "deposit", "withdraw"]);
var ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?samguk-td(-one)?\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
var teamOf = /* @__PURE__ */ __name((seat) => seat - 1, "teamOf");
var APAC = { locationHint: "apac" };
var LOBBY_NAME = "main-apac";
var OLD_LOBBY_NAME = "main";
var lobbyOf = /* @__PURE__ */ __name((env2) => env2.LOBBY.get(env2.LOBBY.idFromName(LOBBY_NAME), APAC), "lobbyOf");
var matchOf = /* @__PURE__ */ __name((env2) => env2.MATCH.get(env2.MATCH.idFromName("match-apac"), APAC), "matchOf");
var ROOM_NAMES = ["", `${ROOM_CODE}-apac`, `${ROOM_CODE}-2-apac`, `${ROOM_CODE}-3-seoul`, `${ROOM_CODE}-4-seoul`];
var roomName = /* @__PURE__ */ __name((no) => no >= 1 && no < ROOM_NAMES.length ? ROOM_NAMES[no] : no > 4 && no <= MAX_ROOMS ? `${ROOM_CODE}-${no}-seoul` : ROOM_NAMES[1], "roomName");
var roomOf = /* @__PURE__ */ __name((env2, no) => env2.ROOM.get(env2.ROOM.idFromName(roomName(no)), APAC), "roomOf");
var roomParam = /* @__PURE__ */ __name((v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_ROOMS ? n : 1;
}, "roomParam");
var index_default = {
  async fetch(req, env2) {
    const url = new URL(req.url);
    if (url.pathname === "/admin/export" || url.pathname === "/admin/season/end" || url.pathname === "/admin/season/wipe" || url.pathname === "/admin/maintenance" || url.pathname === "/admin/forget") {
      if (!isAdmin(req, env2)) return new Response("forbidden", { status: 403 });
      if (url.pathname === "/admin/maintenance" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const msg = b.on ? String(b.msg || "\uC11C\uBC84 \uD328\uCE58 \uC911\uC785\uB2C8\uB2E4. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uC811\uC18D\uD574 \uC8FC\uC138\uC694").slice(0, 120) : "";
        await lobbyOf(env2).setMaintenance(msg);
        if (ONESTORE) await matchOf(env2).setMaintenance(msg);
        if (msg) for (const n of ONESTORE ? await lobbyOf(env2).roomNumbers() : [1, 2, 3, 4]) await roomOf(env2, n).notice("\uACE7 \uC11C\uBC84 \uD328\uCE58\uAC00 \uC788\uC2B5\uB2C8\uB2E4. \uC9C0\uAE08 \uAC8C\uC784\uC740 \uACC4\uC18D\uD560 \uC218 \uC788\uC5B4\uC694 (\uC0C8 \uAC8C\uC784\uC740 \uD328\uCE58 \uB4A4\uC5D0)").catch(() => {
        });
        return Response.json({ maintenance: msg || null });
      }
      if (url.pathname === "/admin/export" && req.method === "GET") return Response.json(await lobbyOf(env2).exportAll(), { headers: { "Cache-Control": "no-store" } });
      if (url.pathname === "/admin/season/end" && req.method === "POST") return Response.json(await lobbyOf(env2).endSeason());
      if (url.pathname === "/admin/forget" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const nick = String(b.nick ?? "").trim();
        if (!nick) return Response.json({ error: "nick is required" }, { status: 400 });
        const lobby2 = await lobbyOf(env2).forget(nick);
        let rooms = 0;
        for (let n = 1; n <= MAX_ROOMS; n++) rooms += await roomOf(env2, n).forgetNick(nick).catch(() => 0);
        return Response.json({ ...lobby2, roomResults: rooms });
      }
      if (url.pathname === "/admin/season/wipe" && req.method === "POST") {
        const b = await req.json().catch(() => ({}));
        const no = Number(b.season);
        if (!Number.isInteger(no) || no < 1) return Response.json({ error: "season must be 1 or more" }, { status: 400 });
        return Response.json(await lobbyOf(env2).wipeSeason(no));
      }
      return new Response(null, { status: 405 });
    }
    const room = url.pathname === "/room";
    const lobby = url.pathname === "/lobby";
    const match = ONESTORE && url.pathname === "/match";
    const post = url.pathname === "/account/signup" || url.pathname === "/account/login" || url.pathname === "/account/lolcast" || url.pathname === "/create";
    if (url.pathname === "/profile" || url.pathname === "/hof" || url.pathname === "/find" || post) {
      const origin2 = req.headers.get("Origin") ?? "";
      const cors = ORIGINS.some((r) => r.test(origin2)) ? { "Access-Control-Allow-Origin": origin2, Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type" } : {};
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      if (req.method !== (post ? "POST" : "GET")) return new Response(null, { status: 405, headers: cors });
      if (post && origin2 && !cors["Access-Control-Allow-Origin"]) return new Response("forbidden", { status: 403 });
      const res = url.pathname === "/account/lolcast" ? await lolcast(req, env2) : await lobbyOf(env2).fetch(req);
      return new Response(res.body, { status: res.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors } });
    }
    if (!room && !lobby && !match) return new Response("samguk-td room server", { status: 404 });
    const where = room && url.searchParams.get("where") === "1";
    if (!where && req.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
    const origin = req.headers.get("Origin");
    if (origin && !ORIGINS.some((r) => r.test(origin))) return new Response("forbidden", { status: 403 });
    if (lobby) return lobbyOf(env2).fetch(req);
    if (match) return matchOf(env2).fetch(req);
    return roomOf(env2, roomParam(url.searchParams.get("room"))).fetch(req);
  }
};
async function lolcast(req, env2) {
  const body = await req.json().catch(() => ({}));
  const idToken = typeof body.idToken === "string" ? body.idToken : "";
  const uid = idToken && await verifyIdToken(idToken, fetch);
  if (!uid) return Response.json({ error: "\uB864\uCE90 \uB85C\uADF8\uC778\uC744 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uC2DC \uC2DC\uB3C4\uD574 \uC8FC\uC138\uC694" }, { status: 401 });
  const nick = await readNickname(uid, idToken, fetch);
  return Response.json(await lobbyOf(env2).lolcast(uid, nick));
}
__name(lolcast, "lolcast");
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  book = newBook();
  loaded = false;
  // book rebuilt from the sockets after a wake-up
  seed = 0;
  tickF = 0;
  upTo = -1;
  last = 0;
  speed = NET.speedBase;
  paused = false;
  pausedBy = "";
  pausedByPid = "";
  pauseUntil = 0;
  // only while a game runs and nobody who sends heartbeats is online (dropped players' 30 s hold, the empty-room
  // grace): keeps the object awake so the game is not lost; billed, but only then
  keepAwake = null;
  roomNo = 1;
  // 방 1-4
  msgs = 0;
  // messages handled during the current game (duration estimate for the daily budget)
  awakeMs = 0;
  // time the current game kept the object awake on purpose (keepAwake)
  awakeSince = 0;
  lastRound = -1;
  // the round last reported to the lobby
  deadlineTimer = null;
  pending = [];
  seq = 0;
  log = [];
  // every sealed command of the current game (late join, reconnect)
  hashes = /* @__PURE__ */ new Map();
  resyncing = false;
  // late joiners: the latest snapshot the other seated players' hashes confirmed (memory only), one waiting for its
  // confirmation, and the latest tick every seated player agreed on
  snap = null;
  snapWaiting = null;
  agreed = null;
  emptySince = 0;
  lastNotice = "";
  chat = [];
  startedAt = 0;
  lastProgressAt = 0;
  lastCmd = /* @__PURE__ */ new Map();
  // pid -> sealed tick of the player's last command (AFK)
  afkUntil = /* @__PURE__ */ new Map();
  // pid -> AFK warning deadline
  surrender = /* @__PURE__ */ new Map();
  // pids voting to surrender -> when (votes clear after 15 s)
  nextVotes = /* @__PURE__ */ new Set();
  // pids voting for 다음 웨이브 (reset when a round starts)
  surrendered = false;
  // the room sealed a surrender: the game's end is a surrender
  reported = 0;
  // the round the seated players report (rounds can end early: the room has no sim)
  reports = /* @__PURE__ */ new Map();
  // end-of-game summaries by pid (records; 2 must agree)
  sumWait = null;
  newerSeen = false;
  // a client of a later deploy came while a game ran: restart once the game is over
  bornAt = Date.now();
  // a restarted object still on the old code (the deploy not everywhere yet) restarts no more
  get started() {
    return this.book.started;
  }
  /** The seat book lives in memory; after a hibernation wake-up it is rebuilt from the sockets (between games). */
  load() {
    if (this.loaded) return;
    this.loaded = true;
    this.roomNo = this.online().find((a) => a.room)?.room ?? this.roomNo;
    this.book = newBook();
    const m = this.online().find((a) => a.mode)?.mode;
    if (m) this.book.mode = m;
    for (const a of this.online())
      if (a.seat) this.book.seats.push({ pid: a.pid, nick: a.nick, seat: a.seat, seatedAt: a.seatedAt, ready: a.ready, goneAt: 0, pauses: 0, inGame: false, pub: a.pub, joinRound: a.joinRound ?? 0 });
  }
  /** Mirror the book into the socket attachments (hibernation) and re-arm the deadline timer. */
  sync() {
    for (const w of this.sockets()) {
      const a = this.att(w);
      if (!a?.pid) continue;
      const s = seatOf(this.book, a.pid);
      if ((s?.seat ?? 0) !== a.seat || (s?.ready ?? false) !== a.ready || (s?.joinRound ?? 0) !== (a.joinRound ?? 0))
        this.update(w, { seat: s?.seat ?? 0, seatedAt: s?.seatedAt ?? 0, ready: s?.ready ?? false, joinRound: s?.joinRound ?? 0 });
    }
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.deadlineTimer = null;
    const next = nextDeadline(this.book, Date.now());
    if (next) this.deadlineTimer = setTimeout(() => this.sweep(), Math.max(0, next - Date.now()) + 30);
  }
  /** Ready deadlines (-> spectator), holds of dropped players, the end of the post-game priority. */
  sweep() {
    this.load();
    for (const { pid, why } of expired(this.book, Date.now())) {
      if (why === "gone") this.vsLeave(pid);
      stand(this.book, pid);
      this.lastCmd.delete(pid);
      this.afkUntil.delete(pid);
      this.surrender.delete(pid);
      const w = this.socketOf(pid);
      if (w && why === "ready") this.send(w, { t: "reject", reason: "\uCD9C\uC9C4 \uC900\uBE44\uB97C \uB204\uB974\uC9C0 \uC54A\uC544 \uAD00\uC804\uC73C\uB85C \uBC14\uB00C\uC5C8\uC5B4\uC694" });
      this.nextVotes.delete(pid);
    }
    this.checkVotes();
    this.sync();
    this.recomputeSpeed();
    this.changed();
  }
  // ---------------------------------------------------------------- connect
  async fetch(req) {
    const url = new URL(req.url);
    if (url.searchParams.get("where") === "1") {
      const trace = await (await fetch("https://www.cloudflare.com/cdn-cgi/trace")).text();
      const colo = /colo=(\w+)/.exec(trace)?.[1] ?? "?";
      this.load();
      return Response.json({ room: colo, edge: req.cf?.colo ?? "?", started: this.started, seated: this.book.seats.length, sockets: this.sockets().length });
    }
    this.load();
    const pid = (url.searchParams.get("pid") || crypto.randomUUID()).slice(0, 40);
    this.roomNo = roomParam(url.searchParams.get("room"));
    if (isNewerBuild(url.searchParams.get("v") ?? "", BUILD_ID)) {
      this.newerSeen = true;
      if (!this.started && Date.now() - this.bornAt > RESTART_AFTER_MS) {
        console.log(`room ${this.roomNo}: a newer build connected, restarting onto it (was ${BUILD_ID})`);
        this.ctx.abort("newer build");
      }
    }
    const fresh = !this.started && this.sockets().length === 0;
    let nick = (url.searchParams.get("nick") || "").replace(/[<>&"]/g, "").trim().slice(0, 12) || "\uBB34\uBA85";
    let pub = await pubId((url.searchParams.get("u") || "").slice(0, 64) || pid);
    const who = await lobbyOf(this.env).identify((url.searchParams.get("t") || "").slice(0, 400), nick).catch(() => null);
    if (who) {
      nick = who.nick;
      if (who.pub) pub = who.pub;
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    let prev;
    for (const w of this.sockets()) {
      if (w === server) continue;
      const a = this.att(w);
      if (a?.pid === pid) {
        prev = a;
        this.update(w, { pid: "" });
        w.close(4001, "replaced");
      }
    }
    const holder = seatOf(this.book, pid);
    const adm = await this.lobby().admit(this.roomNo).catch(() => ({ maint: "", exists: true, mode: roomMode(this.book.mode) }));
    if (adm.maint && !this.started) {
      this.send(server, { t: "err", code: "maintenance", msg: adm.maint });
      server.close(4005, "maintenance");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!adm.exists && !this.started) {
      this.send(server, { t: "err", code: "gone", msg: "\uBC29\uC774 \uB2EB\uD614\uC5B4\uC694. \uBC29 \uBAA9\uB85D\uC5D0\uC11C \uB2E4\uC2DC \uACE8\uB77C \uC8FC\uC138\uC694" });
      server.close(4006, "gone");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (fresh) setMode(this.book, adm.mode);
    const v = url.searchParams.get("v") ?? "";
    if (v !== BUILD_ID && !(holder && this.started)) {
      if (isNewerBuild(v, BUILD_ID)) this.send(server, { t: "err", code: "oldroom", msg: "\uC774 \uBC29\uC740 \uC774\uC804 \uBC84\uC804\uC73C\uB85C \uAC8C\uC784 \uC911\uC774\uC5D0\uC694. \uC774 \uAC8C\uC784\uC774 \uB05D\uB098\uBA74 \uB4E4\uC5B4\uC62C \uC218 \uC788\uC5B4\uC694 (\uB2E4\uB978 \uBC29\uC744 \uC774\uC6A9\uD558\uAC70\uB098 \uBC29\uC744 \uB9CC\uB4E4\uC5B4 \uC8FC\uC138\uC694)" });
      else this.send(server, { t: "err", code: "version", msg: "\uC0C8 \uBC84\uC804\uC774 \uC788\uC2B5\uB2C8\uB2E4. \uC0C8\uB85C\uACE0\uCE68\uD574 \uC8FC\uC138\uC694" });
      server.close(4004, "version");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!holder && this.spectatorCount(server) >= NET.maxSpectators) {
      this.send(server, { t: "err", code: "full", msg: `\uAD00\uC804\uC790\uB294 ${NET.maxSpectators}\uBA85\uAE4C\uC9C0\uC608\uC694` });
      server.close(4e3, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (holder) back(this.book, pid);
    const att = {
      pid,
      nick: holder?.nick ?? prev?.nick ?? nick,
      joined: prev?.joined ?? Date.now(),
      x2: false,
      lastChat: 0,
      inGame: this.started,
      seat: holder?.seat ?? 0,
      seatedAt: holder?.seatedAt ?? 0,
      ready: holder?.ready ?? false,
      pub: holder?.pub ?? pub,
      room: this.roomNo,
      ...modeField(roomMode(this.book.mode))
    };
    server.serializeAttachment(att);
    this.send(server, { t: "hello", pid, code: ROOM_CODE });
    this.sendChatLog(server, att);
    if (this.started) {
      this.sendResume(server);
      this.sendStatus();
    }
    this.sync();
    this.changed();
    return new Response(null, { status: 101, webSocket: client });
  }
  // ---------------------------------------------------------------- messages
  async webSocketMessage(ws, data) {
    if (typeof data !== "string" || data.length > 9e5) return;
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const a = this.att(ws);
    if (!a?.pid) return;
    this.load();
    if (this.started) {
      this.msgs++;
      this.turn();
      if (!this.started) return;
      if (this.keepAwake) this.checkAwake();
    }
    const now = Date.now();
    const me = seatOf(this.book, a.pid);
    switch (m.t) {
      case "hb":
        this.onRound(m.r, !!me);
        return;
      case "chat": {
        const spec = !me;
        const text = String(m.text ?? "").replace(/\s+/g, " ").trim().slice(0, spec ? NET.specChatMax : NET.chatMax);
        if (!text) return;
        const every = spec ? NET.specChatEveryMs : NET.chatEveryMs;
        if (now - a.lastChat < every) return this.send(ws, { t: "reject", reason: `\uCC44\uD305\uC740 ${every / 1e3}\uCD08\uC5D0 \uD55C \uBC88\uB9CC \uBCF4\uB0BC \uC218 \uC788\uC5B4\uC694` });
        this.update(ws, { lastChat: now });
        const line = { nick: a.nick, seat: me?.seat ?? 0, team: m.team && me ? teamOf(me.seat) : -1, spec, text, at: now };
        this.chat.push(line);
        if (this.chat.length > NET.chatKeep) this.chat.shift();
        const msg = JSON.stringify({ t: "chat", line });
        for (const w of this.sockets()) {
          const wa = this.att(w);
          if (!wa?.pid || !this.canRead(wa.pid, line)) continue;
          try {
            w.send(msg);
          } catch {
          }
        }
        return;
      }
      case "seat": {
        const seat = m.seat | 0;
        if (seat === 0) {
          if (me) this.leaveSeat(a.pid);
          return;
        }
        if (this.started && this.book.mode === "vs" && !me) return this.send(ws, { t: "reject", reason: "\uACBD\uC7C1 \uAC8C\uC784 \uC911\uC5D0\uB294 \uAD00\uC804\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694" });
        const why = sit(this.book, a.pid, a.nick, seat, now, this.curRound());
        if (why) return this.send(ws, { t: "reject", reason: why });
        const s = seatOf(this.book, a.pid);
        s.pub = a.pub;
        if (this.started && !me) {
          this.lastCmd.set(a.pid, this.upTo);
        }
        this.sync();
        this.recomputeSpeed();
        return this.changed();
      }
      case "mode": {
        if (!me || a.pid !== hostOf(this.book) || this.started) return this.send(ws, { t: "reject", reason: "\uBC29\uC7A5\uB9CC \uAC8C\uC784 \uC804\uC5D0 \uBC14\uAFC0 \uC218 \uC788\uC5B4\uC694" });
        const moved = setMode(this.book, roomMode(m.mode));
        if (!moved) return;
        for (const p of moved) {
          const w = this.socketOf(p.pid);
          if (w) this.send(w, { t: "reject", reason: "2\uC778\uC6A9\uC73C\uB85C \uBC14\uB00C\uC5B4 \uAD00\uC804\uC73C\uB85C \uC62E\uACA8\uC84C\uC5B4\uC694" });
        }
        for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { mode: this.book.mode });
        this.sync();
        return this.changed();
      }
      case "ready":
        if (!setReady(this.book, a.pid, !!m.on)) return;
        this.sync();
        return this.changed();
      case "start":
        if (!canStart(this.book, a.pid)) return this.send(ws, { t: "reject", reason: "\uBAA8\uB450 \uCD9C\uC9C4 \uC900\uBE44\uB97C \uD574\uC57C \uC2DC\uC791\uD560 \uC218 \uC788\uC5B4\uC694" });
        if (await this.lobby().maintenance().catch(() => "")) return this.send(ws, { t: "reject", reason: "\uC11C\uBC84 \uD328\uCE58 \uC911\uC774\uB77C \uAC8C\uC784\uC744 \uC2DC\uC791\uD560 \uC218 \uC5C6\uC5B4\uC694" });
        if (!await this.lobby().roomOpen(this.roomNo).catch(() => true)) return this.send(ws, { t: "reject", reason: "\uC624\uB298\uC740 \uC0AC\uC6A9\uB7C9\uC774 \uB9CE\uC544 \uD55C \uBC88\uC5D0 \uD55C \uBC29\uB9CC \uAC8C\uC784\uD560 \uC218 \uC788\uC5B4\uC694. \uB2E4\uB978 \uBC29\uC758 \uAC8C\uC784\uC774 \uB05D\uB098\uBA74 \uC2DC\uC791\uD574 \uC8FC\uC138\uC694" });
        return this.startGame();
      case "surrender":
      case "next": {
        if (!this.started) return this.send(ws, { t: "reject", reason: "\uAC8C\uC784 \uC911\uC774 \uC544\uB2C8\uC5D0\uC694" });
        if (!me) return this.send(ws, { t: "reject", reason: "\uC790\uB9AC\uC5D0 \uC549\uC740 \uD50C\uB808\uC774\uC5B4\uB9CC \uD22C\uD45C\uD560 \uC218 \uC788\uC5B4\uC694" });
        if (m.t === "next") this.onRound(m.r, true);
        const surrender = m.t === "surrender";
        if (surrender && m.on && this.book.mode === "vs") return this.sealRoomCmd({ t: "surrender", seat: me.seat });
        if (surrender) {
          if (m.on) this.surrender.set(a.pid, Date.now());
          else this.surrender.delete(a.pid);
        } else if (m.on) this.nextVotes.add(a.pid);
        else this.nextVotes.delete(a.pid);
        this.checkVotes();
        return this.changed();
      }
      case "afk_ok":
        if (!me) return;
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        return;
      case "cmd": {
        if (!this.started) return this.send(ws, { t: "reject", reason: "\uAC8C\uC784 \uC911\uC774 \uC544\uB2C8\uC5D0\uC694" });
        if (!me) return this.send(ws, { t: "reject", reason: "\uC790\uB9AC\uC5D0 \uC549\uC740 \uD50C\uB808\uC774\uC5B4\uB9CC \uD560 \uC218 \uC788\uC5B4\uC694" });
        this.onRound(m.r, true);
        const cmd = m.cmd;
        if (!cmd || !CMD_TYPES.has(cmd.t)) return this.send(ws, { t: "reject", reason: "\uC774 \uBC29\uC774 \uBAA8\uB974\uB294 \uBA85\uB839\uC774\uC5D0\uC694 (\uC0C8\uB85C\uACE0\uCE68\uD574 \uC8FC\uC138\uC694)" });
        delete cmd.solo;
        if (cmd.t === "refund" && alone(this.book)) cmd.solo = true;
        if (cmd.seat && teamOf(cmd.seat) !== teamOf(me.seat)) return this.send(ws, { t: "reject", reason: "\uB2E4\uB978 \uD300 \uBA85\uB839" });
        cmd.seat = me.seat;
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        const want = Number.isInteger(m.tick) ? m.tick : 0;
        const tick = Math.min(Math.max(want, this.upTo + 1), this.upTo + NET.maxAhead);
        this.pending.push({ tick, seq: this.seq++, cmd });
        if (!this.paused) this.seal(tick);
        return;
      }
      case "hash":
        this.onRound(m.r, !!me);
        return this.onHash(a.pid, m.tick | 0, String(m.h).slice(0, 16));
      case "snapshot": {
        if (!this.started || a.pid !== hostOf(this.book) || typeof m.data !== "string" || m.data.length > 6e5) return;
        this.snapWaiting = { tick: m.tick | 0, h: String(m.h).slice(0, 16), data: m.data };
        return this.confirmSnap();
      }
      case "resume_full":
        if (this.started) this.sendResume(ws, true);
        return;
      case "snap": {
        if (!this.started || a.pid !== hostOf(this.book) || typeof m.state !== "string" || !this.resyncing) return;
        this.resyncing = false;
        const tick = m.tick | 0;
        const cmds = this.log.filter(([t]) => t >= tick);
        for (const w of this.sockets()) if (w !== ws) this.send(w, { t: "load", tick, state: m.state, cmds });
        return;
      }
      case "speed":
        if (!me) return;
        this.update(ws, { x2: !!m.x2 });
        this.recomputeSpeed();
        return this.changed();
      case "pause":
        if (!this.started) return;
        if (m.on && !this.paused) {
          if (!me) return;
          if (me.pauses >= NET.pausesPerGame) return this.send(ws, { t: "reject", reason: `\uC77C\uC2DC\uC815\uC9C0\uB294 \uD55C \uAC8C\uC784\uC5D0 ${NET.pausesPerGame}\uBC88\uAE4C\uC9C0\uC608\uC694` });
          me.pauses++;
          this.paused = true;
          this.pausedBy = a.nick;
          this.pausedByPid = a.pid;
          this.pauseUntil = now + NET.pauseMaxMs;
        } else if (!m.on && this.paused) {
          if (a.pid !== this.pausedByPid && a.pid !== hostOf(this.book)) return this.send(ws, { t: "reject", reason: "\uC77C\uC2DC\uC815\uC9C0\uD55C \uC0AC\uB78C\uC774\uB098 \uBC29\uC7A5\uB9CC \uD574\uC81C\uD560 \uC218 \uC788\uC5B4\uC694" });
          this.paused = false;
          this.last = now;
        }
        this.changed();
        return this.sendStatus();
      case "end":
        if (!this.started || a.pid !== hostOf(this.book)) return;
        {
          const sum = validSummary(m.sum, this.curRound(), seatCount(this.book));
          if (sum) this.reports.set(a.pid, sum);
        }
        return this.endGame(!!m.won, m.round | 0, m.castleHp | 0, this.surrendered ? "surrender" : void 0, !!m.conquered && !!m.won);
      case "summary": {
        const vsReport = this.started && this.book.mode === "vs" && this.vsPlayers.some((p) => p.pub === a.pub);
        const sum = this.sumWait && seatOf(this.book, a.pid) || vsReport ? validSummary(m.sum, -1, seatCount(this.book)) : null;
        if (sum) this.reports.set(a.pid, sum);
        this.sumWait?.();
        return;
      }
      default:
        return;
    }
  }
  async webSocketClose(ws, code, reason) {
    this.onLeave(ws, code === 1e3 && reason === "leave");
  }
  async webSocketError(ws) {
    this.onLeave(ws, false);
  }
  /** 나가기 frees the seat at once; a dropped connection keeps it RULES.holdMs. */
  onLeave(ws, left) {
    const a = this.att(ws);
    try {
      ws.close(1e3, "bye");
    } catch {
    }
    this.load();
    if (a?.pid && seatOf(this.book, a.pid) && !this.online(ws).some((o) => o.pid === a.pid)) {
      if (left) this.leaveSeat(a.pid, ws);
      else drop(this.book, a.pid, Date.now()), this.checkVotes();
    }
    this.sync();
    this.recomputeSpeed(ws);
    this.changed(ws);
    this.checkAwake();
    void this.armEmpty(ws);
  }
  /**
   * The last person left and no game runs: the room's own close timer, a storage alarm (it survives a deploy,
   * restart or eviction, unlike a timer in memory) with the room number and the time it emptied.
   */
  async armEmpty(except) {
    if (this.started || this.sockets().some((w) => w !== except)) return;
    const at = Date.now();
    await this.ctx.storage.put({ empty: { no: this.roomNo, at }, no: this.roomNo });
    await this.ctx.storage.setAlarm(at + EMPTY_CLOSE_MS);
  }
  /** The close check (the alarm, or a wake-up with nobody here): closes an empty room and tells the lobby. */
  async closeCheck() {
    const st = await this.ctx.storage.get("empty");
    const no = st?.no || await this.ctx.storage.get("no") || 0;
    if (no) this.roomNo = no;
    const act = roomWakeAction({ started: this.started, connected: this.sockets().length, emptyAt: st?.at ?? 0 }, Date.now());
    if (act === "keep") {
      if (st) await this.ctx.storage.delete("empty");
      return;
    }
    if (act === "wait") return void await this.ctx.storage.setAlarm(st.at + EMPTY_CLOSE_MS);
    await this.ctx.storage.delete("empty");
    if (!no) return;
    await this.closeIfEmpty();
    console.log(`room ${no}: empty (no game), closed`);
    await this.lobby().roomClosed(no).catch(() => {
    });
  }
  /** 2인 경쟁: a player who leaves their seat during the game (나가기, AFK, the 30 s hold ran out) loses (nothing for
   *  one who already fell or won and leaves). */
  vsLeave(pid) {
    const s = seatOf(this.book, pid);
    if (this.started && this.book.mode === "vs" && s) this.sealRoomCmd({ t: "surrender", seat: s.seat });
  }
  leaveSeat(pid, except) {
    this.vsLeave(pid);
    stand(this.book, pid);
    this.lastCmd.delete(pid);
    this.afkUntil.delete(pid);
    this.surrender.delete(pid);
    this.nextVotes.delete(pid);
    this.checkVotes();
    this.sync();
    this.recomputeSpeed(except);
    this.changed(except);
  }
  // ---------------------------------------------------------------- game clock
  startGame() {
    startGame(this.book);
    this.vsPlayers = this.book.mode === "vs" ? this.book.seats.map((s) => ({ pub: s.pub ?? "", nick: s.nick, seat: s.seat })) : [];
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { inGame: true });
    this.startedAt = this.lastProgressAt = Date.now();
    this.lastCmd = new Map(this.book.seats.map((s) => [s.pid, 0]));
    this.afkUntil.clear();
    this.surrender.clear();
    this.nextVotes.clear();
    this.surrendered = false;
    this.reported = 0;
    void this.ctx.storage.setAlarm(Date.now() + 6e4);
    void this.ctx.storage.put("no", this.roomNo);
    this.tickF = 0;
    this.upTo = -1;
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.snap = this.snapWaiting = this.agreed = null;
    this.last = Date.now();
    this.emptySince = 0;
    this.broadcast({ t: "start", seed: this.seed, ...modeField(roomMode(this.book.mode)) });
    if (this.book.mode === void 0 && alone(this.book)) this.pending.push({ tick: 0, seq: this.seq++, cmd: { t: "upmode", seat: this.book.seats[0].seat, solo: true } });
    this.sync();
    this.changed();
    this.turn();
    this.checkAwake();
  }
  /** Keep the game in memory when no heartbeat can arrive (no seated player and no spectator online). */
  checkAwake() {
    const alone2 = this.started && !this.book.seats.some((s) => !s.goneAt) && this.spectatorCount() === 0;
    if (alone2 && !this.keepAwake) {
      this.keepAwake = setInterval(() => this.turn(), 1e3);
      this.awakeSince = Date.now();
    }
    if (!alone2 && this.keepAwake) {
      clearInterval(this.keepAwake);
      this.keepAwake = null;
      this.awakeMs += Date.now() - this.awakeSince;
    }
  }
  /** Seal ticks up to `sealed` (if later than the sealed edge) and broadcast them with their commands. */
  seal(sealed) {
    if (sealed <= this.upTo) return;
    const batch = this.pending.filter((p) => p.tick <= sealed).sort((x, y) => x.tick - y.tick || x.seq - y.seq);
    this.pending = this.pending.filter((p) => p.tick > sealed);
    const from = this.upTo;
    this.upTo = sealed;
    const cmds = batch.map((p) => [p.tick, p.cmd]);
    this.log.push(...cmds);
    this.broadcast({ t: "turn", from, upTo: sealed, cmds });
    this.lastProgressAt = Date.now();
    if (roundAtTick(sealed) !== this.lastRound) this.changed();
  }
  turn() {
    const now = Date.now();
    if (this.paused) {
      if (now < this.pauseUntil) {
        this.last = now;
      } else {
        this.paused = false;
        this.sendStatus();
      }
    }
    if (!this.paused) {
      this.tickF += (now - this.last) * TPS2 * this.speed / 1e3;
      this.last = now;
      this.seal(Math.floor(this.tickF) - 1);
    }
    let expired2 = false;
    for (const [pid, at] of this.surrender) if (now - at > 15e3) this.surrender.delete(pid), expired2 = true;
    if (expired2) this.changed();
    for (const s of this.book.seats) {
      if (s.goneAt) continue;
      const until = this.afkUntil.get(s.pid);
      if (until && now > until) {
        this.freeSeat(s.pid, "\uC790\uB9AC \uBE44\uC6C0: \uC790\uB9AC\uAC00 \uBE44\uC6CC\uC838 \uAD00\uC804\uC73C\uB85C \uBC14\uB00C\uC5C8\uC5B4\uC694");
        break;
      } else if (!until && isAfk(this.lastCmd.get(s.pid) ?? 0, this.upTo)) {
        const u = now + RULES.afkWarnMs;
        this.afkUntil.set(s.pid, u);
        const w = this.socketOf(s.pid);
        if (w) this.send(w, { t: "afk", until: u });
      }
    }
    const why = watchdogReason(now, this.startedAt, this.lastProgressAt, this.paused);
    if (why) return this.endGame(false, this.curRound(), 0, why);
    if (this.book.seats.length === 0) return this.endGame(false, this.curRound(), 0, "abandoned");
    if (this.online().length === 0) {
      if (!this.emptySince) this.emptySince = now;
      else if (now - this.emptySince > NET.emptyGraceMs) return this.endGame(false, this.curRound(), 0, "abandoned");
    } else this.emptySince = 0;
  }
  /** AFK: the player becomes a spectator; the game goes on (their units stay), the seat is open to anyone. */
  freeSeat(pid, reason) {
    const w = this.socketOf(pid);
    if (w) {
      this.update(w, { x2: false });
      this.send(w, { t: "reject", reason });
    }
    this.leaveSeat(pid);
  }
  /** Watchdog alarm (every minute during a game). */
  async alarm() {
    const now = Date.now();
    if (this.started) {
      const why = watchdogReason(now, this.startedAt, this.lastProgressAt, this.paused);
      if (why) return this.endGame(false, this.curRound(), 0, why);
      await this.ctx.storage.setAlarm(now + 6e4);
      return;
    }
    if (this.sockets().some((w) => this.att(w)?.inGame)) {
      console.log("room watchdog: game lost (object restarted) -> reset");
      this.load();
      endGame(this.book, now);
      for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { x2: false, inGame: false });
      this.broadcast({ t: "ended", won: false, round: 0, reason: "stuck" });
      this.sync();
      this.changed();
    } else if (this.sockets().length) {
      this.load();
      this.changed();
    }
    await this.closeCheck();
  }
  ending = false;
  vsPlayers = [];
  // 2인 경쟁: who played (the result is theirs)
  async endGame(won, round, castleHp, reason, conquered = false) {
    const mode4 = this.book.mode === 4;
    if (!this.started || this.ending) return;
    this.ending = true;
    if (reason) console.log(`room: game ended (${reason}) at round ${round}, tick ${this.upTo}`);
    if (this.keepAwake) {
      clearInterval(this.keepAwake);
      this.awakeMs += Date.now() - this.awakeSince;
    }
    this.keepAwake = null;
    void this.lobby().addUsage(gameGbs(this.msgs, this.awakeMs)).catch(() => {
    });
    this.msgs = 0;
    this.awakeMs = 0;
    const players = this.book.seats.map((p) => `${p.seat}:${p.nick}`).join(",");
    const ticks = this.upTo + 1;
    const now = Date.now();
    const atEnd = this.book.seats.map((s) => ({
      pub: s.pub ?? "",
      nick: s.nick,
      seat: s.seat,
      joinRound: s.joinRound ?? 0,
      playMs: now - Math.max(s.seatedAt, this.startedAt)
    }));
    let summary = null;
    const seatedOnline = this.book.seats.filter((s) => !s.goneAt && this.socketOf(s.pid));
    const vs = this.book.mode === "vs";
    const vsSum = vs ? agreedSummary([...this.reports.values()], Math.min(2, this.reports.size)) : null;
    if (!vs && atEnd.some((p) => eligible(p, round))) {
      const ask = seatedOnline.filter((s) => !this.reports.has(s.pid));
      for (const s of ask) this.send(this.socketOf(s.pid), { t: "sum_req" });
      if (ask.length) {
        await new Promise((res) => {
          const t = setTimeout(res, 3e3);
          this.sumWait = () => {
            if (seatedOnline.every((s) => this.reports.has(s.pid))) {
              clearTimeout(t);
              res();
            }
          };
        });
      }
      this.sumWait = null;
      const agreed = agreedSummary([...this.reports.values()], seatedOnline.length);
      if (agreed) summary = { ...agreed, round, won, conquered };
      else console.log(`records skipped: ${this.reports.size} summaries from ${seatedOnline.length} seated clients did not agree`);
    }
    this.reports.clear();
    endGame(this.book, Date.now());
    this.ending = false;
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.snap = this.snapWaiting = this.agreed = null;
    this.paused = false;
    this.speed = NET.speedBase;
    this.resyncing = false;
    this.afkUntil.clear();
    this.surrender.clear();
    this.nextVotes.clear();
    this.surrendered = false;
    this.reported = 0;
    void this.ctx.storage.deleteAlarm();
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { x2: false, inGame: false });
    this.broadcast({ t: "ended", won, ...conquered ? { conquered } : {}, round, reason });
    this.sync();
    this.changed();
    await this.armEmpty();
    await this.ctx.storage.put(`result:${Date.now()}`, { won, round, castleHp, ticks, players, reason: reason ?? "" });
    if (summary) {
      const games = gameRecords(summary, atEnd.filter((p) => p.pub), now);
      if (games.length) await lobbyOf(this.env).record(games, mode4 ? 4 : 2).catch((e) => console.log("records failed", String(e)));
    }
    if (vsSum?.vs) {
      const rows = vsResults(vsSum.vs.winner, this.vsPlayers.filter((p) => p.pub));
      if (rows.length) await lobbyOf(this.env).recordVs(rows).catch((e) => console.log("vs records failed", String(e)));
    }
    this.vsPlayers = [];
    if (this.newerSeen && Date.now() - this.bornAt > RESTART_AFTER_MS) {
      await new Promise((r) => setTimeout(r, 2e3));
      if (this.started) return;
      console.log(`room ${this.roomNo}: game over, restarting onto the newer build (was ${BUILD_ID})`);
      this.ctx.abort("newer build");
    }
  }
  recomputeSpeed(except) {
    const seated = this.online(except).filter((o) => seatOf(this.book, o.pid));
    const want = (seated.length > 0 && seated.every((o) => o.x2) ? 2 : 1) * NET.speedBase;
    if (want !== this.speed) {
      if (this.started && !this.paused) this.tickF += (Date.now() - this.last) * TPS2 * this.speed / 1e3;
      this.last = Date.now();
      this.speed = want;
      this.sendStatus();
    }
  }
  // ---------------------------------------------------------------- desync check (players only)
  /** A late joiner / reconnect: the latest confirmed snapshot + the commands after it, else the whole log. */
  sendResume(ws, full = false) {
    const s = !full && this.snap && this.snap.tick <= this.upTo + 1 ? this.snap : null;
    this.send(ws, { t: "resume", seed: this.seed, upTo: this.upTo, cmds: s ? this.log.filter(([t]) => t >= s.tick) : this.log, snap: s ?? void 0, ...modeField(roomMode(this.book.mode)) });
  }
  /** Keep the waiting snapshot once every seated player's hash for its tick agrees with it. */
  confirmSnap() {
    const w = this.snapWaiting;
    if (!w || !this.agreed || this.agreed.tick !== w.tick) return;
    if (this.agreed.h === w.h) this.snap = { tick: w.tick, data: w.data };
    this.snapWaiting = null;
  }
  /** The current round: what the seated players report (never less than the time-based minimum). */
  curRound() {
    return Math.max(this.reported, roundAtTick(this.upTo));
  }
  /** A seated player's round report (heartbeat / command / hash): a new round resets the 다음 웨이브 votes. */
  onRound(r, seated) {
    const n = typeof r === "number" ? r | 0 : 0;
    if (!this.started || !seated || n <= this.reported || n > BALANCE.rounds.total) return;
    this.reported = n;
    if (this.nextVotes.size) this.nextVotes.clear();
    this.changed();
  }
  /**
   * 항복 / 다음 웨이브: when every player seated in this game right now has voted, the room seals the command. Run on
   * each vote and whenever the seated players change (left, dropped, hold over), so a leaver never blocks a vote.
   */
  checkVotes() {
    if (!this.started) return;
    if (votePasses(this.book, this.surrender)) {
      this.surrendered = true;
      this.surrender.clear();
      if (this.paused) this.paused = false, this.last = Date.now(), this.sendStatus();
      this.sealRoomCmd({ t: "surrender", seat: 1 });
    } else if (votePasses(this.book, this.nextVotes)) {
      this.nextVotes.clear();
      this.sealRoomCmd({ t: "advance", seat: 1 });
    }
  }
  /** A command from the room itself (a vote passed): sealed at once, every client runs it on the same tick. */
  sealRoomCmd(cmd) {
    const tick = this.upTo + 1;
    this.pending.push({ tick, seq: this.seq++, cmd });
    if (!this.paused) this.seal(tick);
  }
  onHash(pid, tick, h) {
    if (!this.started || !seatOf(this.book, pid)) return;
    let row = this.hashes.get(tick);
    if (!row) this.hashes.set(tick, row = /* @__PURE__ */ new Map());
    row.set(pid, h);
    const seated = this.book.seats.filter((s) => !s.goneAt);
    if (row.size < seated.length) return;
    this.hashes.delete(tick);
    for (const t of this.hashes.keys()) if (t < tick - NET.hashEvery * 5) this.hashes.delete(t);
    if (new Set(row.values()).size === 1) {
      this.agreed = { tick, h };
      this.confirmSnap();
    }
    if (new Set(row.values()).size > 1 && !this.resyncing) {
      this.resyncing = true;
      this.broadcast({ t: "desync", tick });
      const host = this.socketOf(hostOf(this.book));
      if (host) this.send(host, { t: "snap_req" });
      else this.resyncing = false;
    }
  }
  // ---------------------------------------------------------------- helpers
  sockets() {
    return this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
  }
  socketOf(pid) {
    return pid ? this.sockets().find((x) => this.att(x)?.pid === pid) : void 0;
  }
  att(ws) {
    return ws.deserializeAttachment();
  }
  online(except) {
    return this.sockets().filter((w) => w !== except).map((w) => this.att(w)).filter((a) => !!a?.pid);
  }
  spectatorCount(except) {
    return this.online(except).filter((a) => !seatOf(this.book, a.pid)).length;
  }
  update(ws, patch) {
    ws.serializeAttachment({ ...this.att(ws), ...patch });
  }
  canRead(pid, line) {
    const s = seatOf(this.book, pid);
    return line.team < 0 || !!s && teamOf(s.seat) === line.team;
  }
  sendChatLog(ws, a) {
    this.send(ws, { t: "chat_log", lines: this.chat.filter((l) => this.canRead(a.pid, l)) });
  }
  send(ws, msg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
    }
  }
  broadcast(msg, except) {
    const s = JSON.stringify(msg);
    for (const w of this.sockets()) {
      if (w === except || !this.att(w)?.pid) continue;
      try {
        w.send(s);
      } catch {
      }
    }
  }
  sendStatus() {
    this.broadcast({
      t: "status",
      speed: this.speed,
      paused: this.paused,
      pausedBy: this.pausedBy,
      pausedByPid: this.pausedByPid,
      pauseLeftMs: this.paused ? Math.max(0, this.pauseUntil - Date.now()) : 0
    });
  }
  /** Something changed: tell the room (seats, host, ready deadlines) and the start screen (Lobby DO). */
  /** Admin (서버 패치): a notice to everyone connected to this room. */
  async notice(text) {
    if (this.sockets().length) this.broadcast({ t: "notice", text });
  }
  /** 삭제 요청: this nickname out of the room's result rows ("seat:nick" -> "seat:(삭제됨)"); how many rows changed. */
  async forgetNick(nick) {
    const rows = await this.ctx.storage.list({ prefix: "result:" });
    const low = nick.toLowerCase();
    const next = {};
    for (const [k, r] of rows) {
      const players = r.players.split(",").map((p) => p.slice(p.indexOf(":") + 1).toLowerCase() === low ? `${p.slice(0, p.indexOf(":"))}:(\uC0AD\uC81C\uB428)` : p).join(",");
      if (players !== r.players) next[k] = { ...r, players };
    }
    if (Object.keys(next).length) await this.ctx.storage.put(next);
    return Object.keys(next).length;
  }
  /** The Lobby closes this room (empty for 30 s): only if nobody is here and no game runs; then a clean slate. */
  async closeIfEmpty() {
    this.load();
    if (this.started || this.sockets().length) return false;
    this.book = newBook();
    this.chat = [];
    this.lastNotice = "";
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.deadlineTimer = null;
    return true;
  }
  lobby() {
    return lobbyOf(this.env);
  }
  changed(except) {
    const on = this.online(except);
    const b = this.book;
    const players = b.seats.map((s) => {
      const o = on.find((a) => a.pid === s.pid);
      return {
        pid: s.pid,
        nick: s.nick,
        seat: s.seat,
        ready: s.ready,
        online: !s.goneAt && !!o,
        x2: !!o?.x2,
        pausesLeft: this.started ? NET.pausesPerGame - s.pauses : void 0,
        readyBy: readyBy(b, s),
        pub: s.pub ?? "",
        joinRound: this.started ? s.joinRound ?? 0 : void 0
      };
    });
    const spectators = on.filter((a) => !seatOf(b, a.pid)).length;
    const surrender = [...this.surrender.keys()];
    const next = [...this.nextVotes];
    const priorityUntil = b.priorityUntil > Date.now() ? b.priorityUntil : 0;
    this.broadcast(
      { t: "lobby", code: ROOM_CODE, host: hostOf(b), started: this.started, players, spectators, priorityUntil, priority: priorityUntil ? b.priorityPids : [], surrender, next, ...modeField(roomMode(b.mode)) },
      except
    );
    const round = this.started ? Math.max(1, this.curRound()) : 0;
    this.lastRound = this.started ? this.curRound() : -1;
    const nameAt = /* @__PURE__ */ __name((seat) => b.seats.find((x) => x.seat === seat)?.nick ?? "", "nameAt");
    const n = seatCount(b);
    const info = { room: this.roomNo, round, playing: this.started, seated: b.seats.length, freeSeats: n - b.seats.length, spectators, names: Array.from({ length: n }, (_, k) => nameAt(k + 1)), ...modeField(roomMode(b.mode)) };
    const key2 = JSON.stringify(info);
    if (key2 === this.lastNotice) return;
    this.lastNotice = key2;
    this.lobby().update(info).catch(() => {
      this.lastNotice = "";
    });
  }
};
var Lobby = class extends DurableObject {
  static {
    __name(this, "Lobby");
  }
  rooms = null;
  bornAt = Date.now();
  // see Room.bornAt
  today = null;
  // the daily duration estimate (src/net/budget.ts)
  secret = null;
  // token signing key (one storage read per wake-up)
  fails = new FailLimiter();
  // failed log-ins per nickname / IP (memory only)
  constructor(ctx, env2) {
    super(ctx, env2);
    ctx.blockConcurrencyWhile(() => this.migrate());
  }
  /** First start of the Asia-Pacific lobby: copy every key of the old one (accounts, records, signing key, budget). */
  async migrate() {
    if (ONESTORE) return;
    if (this.ctx.id.equals(this.env.LOBBY.idFromName(OLD_LOBBY_NAME))) return;
    if (await this.ctx.storage.get("migratedFrom")) return;
    if ((await this.ctx.storage.list({ limit: 1 })).size) return;
    const old = this.env.LOBBY.get(this.env.LOBBY.idFromName(OLD_LOBBY_NAME));
    let start;
    let n = 0;
    for (; ; ) {
      const page = await old.exportPage(start);
      if (!page.length) break;
      await this.ctx.storage.put(Object.fromEntries(page));
      n += page.length;
      start = page[page.length - 1][0] + "\0";
    }
    await this.ctx.storage.put("migratedFrom", { name: OLD_LOBBY_NAME, keys: n, at: Date.now() });
    console.log("lobby migrated", n, "keys");
  }
  /** The old lobby's storage, a page at a time (key order), for the migration above. */
  async exportPage(start) {
    return [...await this.ctx.storage.list({ start, limit: 100 })];
  }
  async key() {
    return this.secret ??= await tokenSecret(this.ctx.storage);
  }
  /** Sign-up / log-in. Never logs the password or the token. */
  async account(req, path) {
    let body;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "\uC798\uBABB\uB41C \uC694\uCCAD" }, { status: 400 });
    }
    const nick = String(body.nick ?? "").trim();
    const password = String(body.password ?? "");
    const now = Date.now();
    if (path === "/account/signup") {
      const r = await signUp(this.ctx.storage, nick, password, String(body.uid ?? "").slice(0, 64) || crypto.randomUUID(), now);
      if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
      return Response.json({ nick: r.account.nick, token: await makeToken(await this.key(), r.account, now) });
    }
    const ip = req.headers.get("CF-Connecting-IP") ?? "local";
    const keys = [`n:${nick.toLowerCase()}`, `ip:${ip}`];
    if (keys.some((k) => this.fails.blocked(k, now))) return Response.json({ error: "\uB85C\uADF8\uC778 \uC2E4\uD328\uAC00 \uB9CE\uC2B5\uB2C8\uB2E4. 10\uBD84 \uB4A4\uC5D0 \uB2E4\uC2DC \uC2DC\uB3C4\uD558\uC138\uC694" }, { status: 429 });
    const a = await logIn(this.ctx.storage, nick, password);
    if (!a) {
      for (const k of keys) this.fails.fail(k, now);
      return Response.json({ error: "\uB2C9\uB124\uC784 \uB610\uB294 \uBE44\uBC00\uBC88\uD638\uAC00 \uB9DE\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4" }, { status: 401 });
    }
    this.fails.clear(keys[0]);
    return Response.json({ nick: a.nick, token: await makeToken(await this.key(), a, now) });
  }
  /** 롤캐 계정 (uid already verified by the Worker): link / update, then our own session token. */
  async lolcast(uid, chatNick) {
    const now = Date.now();
    const id = await lolcastLogIn(this.ctx.storage, uid, chatNick, now);
    return { nick: id.nick, token: await makeToken(await this.key(), id, now) };
  }
  /**
   * Called by the room (RPC) when someone connects: a valid token -> the account's nickname and profile id;
   * a guest whose nickname belongs to an account -> "~" + nickname (one read); otherwise null (keep as is).
   */
  async identify(token, nick) {
    if (token) {
      const id = await verifyToken(await this.key(), token, Date.now());
      if (id) return id;
    }
    if (NICK_RE.test(nick) && await this.ctx.storage.get(accountKey(nick))) return { nick: `~${nick}`.slice(0, 13) };
    return null;
  }
  /** The room registry (src/net/rooms.ts): one storage key per existing room, read once per wake-up. */
  async load() {
    if (!this.rooms) {
      const got = await this.ctx.storage.list({ prefix: "room:" });
      const rooms = {};
      for (const r of got.values()) if (r.room >= 1 && r.room <= MAX_ROOMS) rooms[r.room] = r;
      this.rooms = rooms;
      const now = Date.now();
      let late = false;
      for (const r of Object.values(rooms)) {
        const next = withEmptySince(r, r, now);
        if (next.emptySince !== r.emptySince) {
          rooms[r.room] = next;
          await this.ctx.storage.put(`room:${r.room}`, next);
          late = true;
        }
      }
      for (const r of Object.values(rooms)) if (r.emptySince === void 0) this.verify.add(r.room);
      if (this.verify.size) this.verifyAt = now + EMPTY_CLOSE_MS;
      if (late || nextCloseAt(rooms) || this.verify.size) await this.armClose();
    }
    return this.rooms;
  }
  verify = /* @__PURE__ */ new Set();
  // rooms to ask after a wake-up (memory only)
  verifyAt = 0;
  /** The alarm for the next empty room to close (a storage write: only when that time changes). */
  async armClose() {
    const close = nextCloseAt(this.rooms ?? {});
    const at = this.verify.size && (!close || this.verifyAt < close) ? this.verifyAt : close;
    if (!at) return;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > at + 1e3 || cur < Date.now()) await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1e3));
  }
  /** Empty rooms past 30 s: each room confirms it is empty (authoritative), then its entry goes. */
  async alarm() {
    const fresh = !this.rooms;
    const rooms = await this.load();
    if (fresh) this.verifyAt = 0;
    let changed = false;
    const ask = Date.now() >= this.verifyAt ? [...this.verify].filter((n) => rooms[n]) : [];
    if (ask.length) this.verify.clear();
    for (const n of [.../* @__PURE__ */ new Set([...dueToClose(rooms, Date.now()), ...ask])]) {
      await this.askClose(n);
      changed = true;
    }
    if (changed) await this.push();
    await this.armClose();
  }
  /** Ask room n to close if it is empty: closed or unreachable -> its entry goes; someone there -> it stays (the
   *  room's own close timer tells us later). Never left listed without a timer (a ghost room). */
  async askClose(n) {
    const rooms = await this.load();
    const res = await roomOf(this.env, n).closeIfEmpty().then((ok) => ok ? "closed" : "busy").catch(() => "error");
    const next = afterCloseAsk(rooms, n, res);
    if (next[n]) rooms[n] = next[n];
    else if (rooms[n]) {
      delete rooms[n];
      await this.ctx.storage.delete(`room:${n}`);
      if (res === "error") console.log(`lobby: room ${n} unreachable, removed from the list`);
    }
  }
  /** A room closed itself (its own close timer): remove its entry. */
  async roomClosed(n) {
    const rooms = await this.load();
    if (!rooms[n]) return;
    delete rooms[n];
    await this.ctx.storage.delete(`room:${n}`);
    await this.push();
    await this.armClose();
  }
  seen = /* @__PURE__ */ new Map();
  // rooms shown empty since (memory)
  asked = /* @__PURE__ */ new Map();
  // rooms asked by heal() (memory)
  /** Self-heal when the room list is requested: a room shown empty for over 60 s is asked once if it is alive. */
  async heal() {
    const ask = staleEmpty(await this.load(), Date.now(), this.seen, this.asked);
    for (const n of ask) await this.askClose(n);
    if (ask.length) {
      await this.push();
      await this.armClose();
    }
  }
  /** 방 만들기: the lowest free number with the chosen mode (one write), or why not. */
  async create(mode) {
    let rooms = await this.load();
    if (createRefusal(rooms, true) === ROOMS_FULL) await this.heal(), rooms = await this.load();
    const no = createRefusal(rooms, secondRoomOpen((await this.usage()).gbs));
    if (no) return { error: no };
    const info = newRoom(freeSlot(rooms), mode, Date.now());
    rooms[info.room] = info;
    await this.ctx.storage.put(`room:${info.room}`, info);
    await this.push();
    await this.armClose();
    return { room: info.room };
  }
  /** Matchmaking (onestore): a room for a matched pair (the same as 방 만들기). */
  async createRoom(mode) {
    return this.create(mode);
  }
  /** The rooms that exist (onestore: the patch notice goes only to them). */
  async roomNumbers() {
    return Object.keys(await this.load()).map(Number);
  }
  /** Called by a room when someone connects: the patch notice, whether the room exists and its mode. */
  async admit(room) {
    const r = (await this.load())[room];
    return { maint: await this.maintenance(), exists: !!r, mode: roomMode(r?.mode) };
  }
  async usage() {
    const key2 = budgetKey(Date.now());
    if (this.today?.key !== key2) this.today = { key: key2, gbs: await this.ctx.storage.get(key2) ?? 0 };
    return this.today;
  }
  async msg() {
    const rooms = await this.load();
    return JSON.stringify({ t: "rooms", rooms: roomList(rooms), open2: secondRoomOpen((await this.usage()).gbs), season: (await this.season()).no, maint: await this.maintenance() || void 0 });
  }
  async push() {
    const msg = await this.msg();
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.send(msg);
      } catch {
      }
    }
  }
  async fetch(req) {
    const url = new URL(req.url);
    const season = (await this.season()).no;
    const withSeason = /* @__PURE__ */ __name((pr) => pr ? { ...pr, season } : null, "withSeason");
    if (url.pathname === "/profile") {
      const p = (url.searchParams.get("p") ?? "").replace(/[^0-9a-f]/g, "").slice(0, 16);
      return Response.json(withSeason(p ? await this.ctx.storage.get(profileKey(p, season)) : void 0));
    }
    if (url.pathname === "/hof" && url.searchParams.get("mode") === "vs") {
      const { all, ...h } = await this.vsReady(season);
      const me = (url.searchParams.get("me") ?? "").replace(/[^0-9a-f]/g, "").slice(0, 16);
      const pr = me ? await this.ctx.storage.get(profileKey(me, season)) : void 0;
      return Response.json({ ...h, season, me: myVsRanks(all, pr?.vs) ?? void 0 });
    }
    if (url.pathname === "/hof") {
      const past = await this.ctx.storage.get(PAST_SEASONS_KEY) ?? [];
      const four = url.searchParams.get("mode") === "4";
      const { all, ...h } = await this.rankReady(season, four);
      const me = (url.searchParams.get("me") ?? "").replace(/[^0-9a-f]/g, "").slice(0, 16);
      const pr = me ? await this.ctx.storage.get(profileKey(me, season)) : void 0;
      return Response.json({ ...h, season, past, me: myRanks(all, four ? pr?.four : pr) ?? void 0 });
    }
    if (url.pathname === "/find") {
      const n = (url.searchParams.get("n") ?? "").trim().slice(0, 13);
      const p = n && await this.ctx.storage.get(nameKey(n));
      return Response.json(withSeason(p ? await this.ctx.storage.get(profileKey(p, season)) : void 0));
    }
    if (url.pathname.startsWith("/account/")) return this.account(req, url.pathname);
    if (isNewerBuild(url.searchParams.get("v") ?? "", BUILD_ID) && Date.now() - this.bornAt > RESTART_AFTER_MS) {
      console.log(`lobby: a newer build connected, restarting onto it (was ${BUILD_ID})`);
      this.ctx.abort("newer build");
    }
    if (url.pathname === "/create") {
      const b = await req.json().catch(() => ({}));
      return Response.json(await this.create(roomMode(b.mode)));
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(await this.msg());
    this.ctx.waitUntil(this.heal().catch(() => {
    }));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  /** Called by the room (RPC) at a game's end: one profile write per recorded player + the hall of fame. */
  /** Called by a room at a 2인 경쟁 game's end: one profile write per player + the 경쟁 rankings. */
  async recordVs(rows) {
    const season = (await this.season()).no;
    if (!this.rankBuilt.has(hofVsKey(season))) await this.vsReady(season);
    return recordVs(this.ctx.storage, rows, season);
  }
  /** The 경쟁 rankings with their `all` lists (built once from every profile of the season when missing). */
  async vsReady(season) {
    const key2 = hofVsKey(season);
    const h = { ...emptyHofVs(), ...await this.ctx.storage.get(key2) ?? {} };
    if (!h.all) {
      const profiles = await this.ctx.storage.list({ prefix: profileKey("", season) });
      h.all = buildVsAll(profiles.values());
      await this.ctx.storage.put(key2, h);
    }
    this.rankBuilt.add(key2);
    return h;
  }
  async record(games, mode = 2) {
    const season = (await this.season()).no;
    if (!this.rankBuilt.has(mode === 4 ? hof4Key(season) : hofKey(season))) await this.rankReady(season, mode === 4);
    return recordGames(this.ctx.storage, games, season, mode);
  }
  rankBuilt = /* @__PURE__ */ new Set();
  // ranking keys known to have their `all` lists (this wake-up)
  /** A ranking key with its `all` lists ("my rank"): built once from every profile of the season when missing. */
  async rankReady(season, four) {
    const key2 = four ? hof4Key(season) : hofKey(season);
    const h = { ...emptyHof(), ...await this.ctx.storage.get(key2) ?? {} };
    if (!h.all) {
      const profiles = await this.ctx.storage.list({ prefix: profileKey("", season) });
      h.all = buildRankAll(profiles.values(), four);
      await this.ctx.storage.put(key2, h);
      console.log(`records: built the rank lists of ${key2} from ${profiles.size} profiles`);
    }
    this.rankBuilt.add(key2);
    return h;
  }
  maint = null;
  // 서버 패치 중 message ('' = off), one read per wake-up
  async maintenance() {
    this.maint ??= await this.ctx.storage.get("maintenance") ?? "";
    return this.maint;
  }
  /** Admin: turn 서버 패치 중 on (message) or off (''); the start screens update at once. */
  async setMaintenance(msg) {
    this.maint = msg;
    await this.ctx.storage.put("maintenance", msg);
    await this.push();
  }
  seasonInfo = null;
  /** The current season (one read per wake-up); 0 = before seasons. */
  async season() {
    this.seasonInfo ??= await this.ctx.storage.get(SEASON_KEY) ?? { no: 0, startedAt: 0 };
    return this.seasonInfo;
  }
  /** Admin: archive this season's top 3 of each ranking (지난 시즌) and start the next one (two writes). */
  async endSeason() {
    const cur = await this.season();
    const now = Date.now();
    const past = archiveSeason(cur, { ...emptyHof(), ...await this.ctx.storage.get(hofKey(cur.no)) ?? {} }, now);
    if (past) await this.ctx.storage.put(PAST_SEASONS_KEY, [...await this.ctx.storage.get(PAST_SEASONS_KEY) ?? [], past]);
    this.seasonInfo = { no: cur.no + 1, startedAt: now };
    await this.ctx.storage.put(SEASON_KEY, this.seasonInfo);
    console.log("season", cur.no, "->", this.seasonInfo.no);
    await this.push();
    return { ended: cur.no, started: this.seasonInfo.no, archived: !!past };
  }
  /** Admin: delete one season's records (profiles + rankings); back up first (scripts/admin.mjs backup). */
  /** 삭제 요청: everything kept about the player with this nickname (records.ts forgetPlayer). */
  async forget(nick) {
    const pub = await this.ctx.storage.get(nameKey(nick));
    if (!pub) return { pub: null, deleted: 0, updated: 0 };
    const { put, del } = forgetPlayer(await this.ctx.storage.list(), pub);
    for (let i = 0; i < del.length; i += 128) await this.ctx.storage.delete(del.slice(i, i + 128));
    const entries = [...put.entries()];
    for (let i = 0; i < entries.length; i += 128) await this.ctx.storage.put(Object.fromEntries(entries.slice(i, i + 128)));
    console.log("forget: a player removed", del.length, "keys deleted", put.size, "updated");
    return { pub, deleted: del.length, updated: put.size };
  }
  async wipeSeason(no) {
    const keys = [...(await this.ctx.storage.list({ start: `p${no}:`, end: `p${no};` })).keys(), hofKey(no), hof4Key(no), hofVsKey(no)].filter((k) => isSeasonRecordKey(k, no));
    let deleted = 0;
    for (let i = 0; i < keys.length; i += 128) deleted += await this.ctx.storage.delete(keys.slice(i, i + 128));
    console.log("season wipe", no, deleted, "keys");
    return { season: no, deleted };
  }
  /** Admin: every key of this object's storage (backup before a season reset). */
  async exportAll() {
    return Object.fromEntries(await this.ctx.storage.list());
  }
  /** Called by the room (RPC) when its status changes. */
  async update(info) {
    const rooms = await this.load();
    this.verify.delete(info.room);
    const prev = rooms[info.room];
    if (!prev && !info.playing && !info.seated && !info.spectators) return;
    const next = withEmptySince(prev, info, Date.now());
    rooms[info.room] = next;
    const strip = /* @__PURE__ */ __name((r) => JSON.stringify(r ? { ...r, round: 0 } : null), "strip");
    if (strip(prev) !== strip(next)) await this.ctx.storage.put(`room:${info.room}`, { ...next, round: 0 });
    await this.push();
    if (next.emptySince !== prev?.emptySince && next.emptySince) await this.armClose();
  }
  /** Called by a room at a game end: its duration estimate is added to today's total (one write). */
  async addUsage(gbs) {
    const u = await this.usage();
    const wasOpen = secondRoomOpen(u.gbs);
    u.gbs += Math.max(0, Math.min(gbs, 5e3));
    await this.ctx.storage.put(u.key, u.gbs);
    if (secondRoomOpen(u.gbs) !== wasOpen) await this.push();
  }
  /** May this room start a new game? Below the budget guard always; over it while no other room is playing. */
  async roomOpen(room) {
    return mayStart(await this.load(), room, secondRoomOpen((await this.usage()).gbs));
  }
  async webSocketMessage() {
  }
  async webSocketClose(ws) {
    try {
      ws.close(1e3, "bye");
    } catch {
    }
  }
};
var Match = class extends DurableObject {
  static {
    __name(this, "Match");
  }
  maint = "";
  async fetch(_req) {
    const pair = new WebSocketPair();
    if (this.maint) {
      pair[1].accept();
      pair[1].send(JSON.stringify({ t: "err", msg: `\uC11C\uBC84 \uD328\uCE58 \uC911: ${this.maint}` }));
      pair[1].close(1e3, "maintenance");
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  /** The patch screen (admin): new searches are refused while it is on. */
  async setMaintenance(msg) {
    this.maint = msg;
  }
  waiter(ws) {
    try {
      return ws.deserializeAttachment() ?? null;
    } catch {
      return null;
    }
  }
  waiting(kind) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const w = this.waiter(ws);
      if (w && (!kind || w.kind === kind)) out.push({ ws, w });
    }
    return out;
  }
  send(ws, m) {
    try {
      ws.send(JSON.stringify(m));
    } catch {
    }
  }
  /** The searching count of a kind to everyone in it (only to those who have not seen this count yet). */
  counts(kind) {
    const list = this.waiting(kind);
    for (const { ws, w } of list) {
      if (w.n === list.length) continue;
      ws.serializeAttachment({ ...w, n: list.length });
      this.send(ws, { t: "wait", n: list.length });
    }
  }
  async webSocketMessage(ws, data) {
    let m;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    const now = Date.now();
    const w = this.waiter(ws);
    if (m.t === "join" && !w) {
      const kind = m.kind === "vs" ? "vs" : m.kind === "coop4" ? "coop4" : "coop";
      const rating = Number.isFinite(m.rating) ? Math.max(0, Math.min(4e3, Math.round(m.rating))) : MATCH.ratingStart;
      ws.serializeAttachment({ pid: String(m.pid).slice(0, 40), nick: String(m.nick || "\uBB34\uBA85").slice(0, 12), kind, rating, since: now });
      if (kind === "coop4") await this.tryGroup4(now);
      else await this.tryPair(kind, now);
      this.counts(kind);
      return;
    }
    if (!w) return;
    if (m.t === "soft") {
      ws.serializeAttachment({ ...w, soft: true });
      await this.tryPair(w.kind, now);
    } else if (m.t === "accept" && w.offer) {
      ws.serializeAttachment({ ...w, accepted: true });
      await this.settle(w.offer, now);
    } else if (m.t === "decline" && w.offer) {
      this.unoffer(w.offer);
      ws.serializeAttachment(null);
      ws.close(1e3, "declined");
      this.counts(w.kind);
    }
  }
  /** Make the pairs that may be made now; a pair with a player who started alone becomes an offer first. */
  async tryPair(kind, now) {
    const list = this.waiting(kind);
    for (const [a, b] of pairs(list.map((x) => x.w), now)) {
      const wa = list.find((x) => x.w.pid === a.pid);
      const wb = list.find((x) => x.w.pid === b.pid);
      if (!a.soft && !b.soft) {
        await this.makeRoom(wa, wb);
        continue;
      }
      const until = now + MATCH.offerMs;
      wa.ws.serializeAttachment({ ...a, offer: b.pid, offerUntil: until });
      wb.ws.serializeAttachment({ ...b, offer: a.pid, offerUntil: until });
      if (a.soft) this.send(wa.ws, { t: "offer", opp: { nick: b.nick, rating: b.rating } });
      if (b.soft) this.send(wb.ws, { t: "offer", opp: { nick: a.nick, rating: a.rating } });
    }
    await this.arm(now);
  }
  /** 4인 협동: the first four waiting players make a 4-player room together (no offer: all are at the screen). */
  async tryGroup4(now) {
    const list = this.waiting("coop4");
    const g = group4(list.map((x) => x.w));
    if (g.length < 4) return void await this.arm(now);
    const picked = g.map((w) => list.find((x) => x.w.pid === w.pid));
    await this.makeRoom4(picked);
    await this.arm(now);
  }
  /** An offer partner answered: if every soft one accepted, the room. */
  async settle(pid, now) {
    const all = this.waiting();
    const b = all.find((x) => x.w.pid === pid);
    const a = b && all.find((x) => x.w.pid === b.w.offer);
    if (!a || !b) return;
    if (offerReady(a.w, b.w)) await this.makeRoom(a, b);
    else await this.arm(now);
  }
  /** An offer fell through: both free again (the one waiting at the screen keeps its place). */
  unoffer(pid) {
    for (const { ws, w } of this.waiting()) {
      if (w.pid !== pid && w.offer !== pid) continue;
      const { offer: _o, offerUntil: _u, accepted: _a, ...rest } = w;
      ws.serializeAttachment(rest);
      if (!w.soft) this.send(ws, { t: "requeue" });
    }
  }
  async makeRoom(a, b) {
    a.ws.serializeAttachment({ ...a.w, offer: b.w.pid });
    b.ws.serializeAttachment({ ...b.w, offer: a.w.pid });
    let r;
    try {
      r = await this.env.LOBBY.get(this.env.LOBBY.idFromName(LOBBY_NAME), APAC).createRoom(a.w.kind === "vs" ? "vs" : 2);
    } catch (e) {
      r = { error: "\uBC29\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694." };
      console.log("match createRoom", String(e));
    }
    if (!("room" in r)) {
      for (const x of [a, b]) {
        this.send(x.ws, { t: "err", msg: r.error });
        x.ws.serializeAttachment(null);
        x.ws.close(1e3, "error");
      }
      this.counts(a.w.kind);
      return;
    }
    const [first, second] = a.w.since <= b.w.since ? [a, b] : [b, a];
    this.send(first.ws, { t: "matched", room: r.room, seat: 1, opp: { nick: second.w.nick, rating: second.w.rating } });
    this.send(second.ws, { t: "matched", room: r.room, seat: 2, opp: { nick: first.w.nick, rating: first.w.rating } });
    for (const x of [first, second]) {
      x.ws.serializeAttachment(null);
      x.ws.close(1e3, "matched");
    }
    this.counts(a.w.kind);
  }
  /** 4인 협동: a 4-player room, the longest waiter in seat 1 (host), then the others in order. */
  async makeRoom4(g) {
    for (const x of g) x.ws.serializeAttachment({ ...x.w, offer: "group" });
    let r;
    try {
      r = await this.env.LOBBY.get(this.env.LOBBY.idFromName(LOBBY_NAME), APAC).createRoom(4);
    } catch (e) {
      r = { error: "\uBC29\uC744 \uB9CC\uB4E4\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694." };
      console.log("match createRoom4", String(e));
    }
    if (!("room" in r)) {
      for (const x of g) {
        this.send(x.ws, { t: "err", msg: r.error });
        x.ws.serializeAttachment(null);
        x.ws.close(1e3, "error");
      }
      this.counts("coop4");
      return;
    }
    const sorted = [...g].sort((a, b) => a.w.since - b.w.since);
    sorted.forEach((x, i) => {
      const mates = sorted.filter((y) => y !== x).map((y) => ({ nick: y.w.nick, rating: y.w.rating }));
      this.send(x.ws, { t: "matched", room: r.room, seat: i + 1, opp: mates[0], mates });
    });
    for (const x of sorted) {
      x.ws.serializeAttachment(null);
      x.ws.close(1e3, "matched");
    }
    this.counts("coop4");
  }
  /** The alarm: only while an offer is pending or 2+ 경쟁 players wait unmatched (their gap widens). */
  async arm(now) {
    const list = this.waiting();
    const offers = list.filter((x) => x.w.offerUntil).map((x) => x.w.offerUntil);
    const vsFree = list.filter((x) => x.w.kind === "vs" && !x.w.offer).length;
    const at = Math.min(...offers, vsFree >= 2 ? now + MATCH.recheckMs : Infinity);
    if (Number.isFinite(at)) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const now = Date.now();
    for (const { w } of this.waiting()) if (w.offerUntil && w.offerUntil <= now && !w.soft) this.unoffer(w.pid);
    await this.tryPair("vs", now);
    await this.tryPair("coop", now);
    await this.tryGroup4(now);
  }
  async webSocketClose(ws) {
    const w = this.waiter(ws);
    try {
      ws.close(1e3, "bye");
    } catch {
    }
    if (!w) return;
    if (w.offer) this.unoffer(w.offer);
    ws.serializeAttachment(null);
    this.counts(w.kind);
    await this.arm(Date.now());
  }
};
export {
  Lobby,
  Match,
  Room,
  index_default as default
};
//# sourceMappingURL=index.js.map

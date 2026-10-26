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

export type TraitKind =
  | 'atk' // +value attack (fraction)
  | 'speed' // +value attack speed (fraction)
  | 'range' // +value range (tiles)
  | 'crit' // value chance to deal critMult damage
  | 'splash' // hits also land in value-tile radius (50% damage)
  | 'slow' // hits slow target by value for traitSlowTicks
  | 'gold' // +value coins per kill made by this unit
  | 'aura'; // adjacent allies (8-neighbour) +value attack (fraction)

export interface GeneralDef {
  name: string;
  short: string; // 1-2 letter label
  category: Category;
  trait: { name: string; kind: TraitKind; value: number };
}

export const BALANCE = {
  ticksPerSecond: 20,

  map: {
    gridW: 7,
    gridH: 5,
    zoneGap: 3, // columns between the loops: center cells | corridor | center cells
    corridorExtraRows: 3, // the corridor continues this many rows below the loops; castle in the last row
  },

  castle: {
    hp: 100,
    damageByEnemyTier: { normal: 1, rare: 2, elite: 4, legend: 8, boss: 25 } as Record<EnemyTier, number>,
  },

  // Bosses resist control and cannot be executed (applies to every current and future effect).
  boss: {
    controlFactor: 0.3, // stop / freeze / stun / slow: duration AND strength x0.3
    executeImmune: true,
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
    tierWeights: [50, 30, 10, 8, 1.5, 0.5],
  },

  merge: {
    count: 3,
    // weights for tier gain 0, +1, +2, +3, in percent
    tierGainWeights: [20, 70, 9, 1],
    keepCategory: true, // false = result category fully random
    autoEveryTicks: 10, // auto-merge (team toggle) checks every N ticks
    // soldiers: any 3 of the SAME CATEGORY (roll starts from the lowest tier among them);
    // generals: any 3 of the SAME TIER (result: prefers the most common category among them)
  },

  // Counter multiplier by cycle distance (target index - attacker index) mod 5.
  counter: [1.0, 1.6, 1.25, 0.8, 0.6],

  units: {
    // single-target DPS of a ratio-1.0 unit (bow) per tier; damage per hit =
    // attackByTier * dpsRatio * cooldown * categoryMult (then upgrades, traits, counters)
    attackByTier: [10, 24, 55, 120, 280, 700],
    sellRefundByTier: [2, 5, 10, 20, 50, 120],
    // Roles (cooldown s, range tiles). melee = road-side cells only.
    byCategory: {
      sword: { cooldown: 0.6, range: 1.5, melee: true, dpsRatio: 1.5 }, // fast hits, top single-target DPS
      spear: { cooldown: 1.2, range: 1.8, melee: true, dpsRatio: 1.35, pierce: 2 }, // slow hits that pierce 2 enemies
      cavalry: { cooldown: 0.4, range: 2.5, melee: false, dpsRatio: 1.2 }, // medium range, very fast attacks
      bow: { cooldown: 1.0, range: 3.8, melee: false, dpsRatio: 1.0 }, // longest range, medium DPS
      strategist: { cooldown: 1.5, range: 3.0, melee: false, dpsRatio: 0.6, splash: 0.9, slow: 0.3 }, // area + slow (+armor down)
    } as Record<Category, { cooldown: number; range: number; melee: boolean; dpsRatio: number; pierce?: number; splash?: number; slow?: number }>,
    // Per-category damage multiplier, set by `npm run tune-categories` (balance tests in the simulator).
    categoryMult: { sword: 1.189, spear: 0.797, cavalry: 1.108, bow: 0.561, strategist: 1.695 } as Record<Category, number>,
    pierceGap: 1.2, // spear: extra targets must be within this many tiles of the main target
    strategistSlowTicks: 30,
    // strategist hits make the enemy take more damage for a while, from elite tier up
    armorDownByTier: [0, 0, 0.1, 0.15, 0.2, 0.25],
    armorDownTicks: 60,
    traitSlowTicks: 40,
    critMult: 2.0,
    traitSplashDamage: 0.5,
  },

  upgrades: {
    // tier groups: 0 = normal/skilled/elite, 1 = rare/legend, 2 = ancient
    groupOfTier: [0, 0, 0, 1, 1, 2],
    baseCost: [20, 40, 80],
    costPerLevel: [10, 20, 40],
    atkPerLevel: [0.1, 0.1, 0.1],
    maxLevel: 20,
  },

  rounds: {
    total: 60,
    seconds: 40,
    prepSeconds: 5, // before round 1
    bossEvery: 10,
    allowanceBase: 8,
    allowancePerRound: 1,
    // enemies per side per normal round = base + perRound * (round - 1)
    enemiesBase: 10,
    enemiesPerRound: 0.25,
    spawnIntervalSeconds: 1.0,
    mainCategoryShare: 0.75, // rest of the wave is random category
    // per-enemy chance of rarer tier: base + perRound * (round - 1)
    tierChance: {
      rare: { base: 0.03, perRound: 0.006, fromRound: 3 },
      elite: { base: 0.02, perRound: 0.003, fromRound: 12 },
      legend: { base: 0.01, perRound: 0.002, fromRound: 25 },
    },
  },

  enemies: {
    // hp = baseHp * (1 + linear*(r-1) + quad*(r-1)^2) * tierHp * hpMult
    baseHp: 30,
    // single difficulty: overall enemy HP multiplier, set by `npm run tune` (greedy bot clear rate ~5%, hell level)
    hpMult: 1.345,
    hpLinear: 0.3,
    hpQuad: 0.065,
    tierHp: { normal: 1, rare: 3, elite: 7, legend: 16, boss: 60 } as Record<EnemyTier, number>,
    speed: { normal: 2.0, rare: 1.9, elite: 1.8, legend: 1.7, boss: 1.3 } as Record<EnemyTier, number>, // tiles/s
    killCoins: { normal: 1, rare: 3, elite: 6, legend: 15, boss: 40 } as Record<EnemyTier, number>,
  },

  bot: {
    upgradeFromFieldUnits: 20, // greedy bot upgrades once this many units are on the field
    centerFromFieldUnits: 15, // greedy bot fills the center line once its zone has this many units
  },

  factions: ['황건적', '동탁군', '원소군', '남만', '오환'] as const,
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

// Roster, tiers and categories as in docs/generals.md. Traits are placeholders until the real skills land.
export const GENERALS: Record<'rare' | 'legend' | 'ancient', GeneralDef[]> = {
  ancient: [
    { name: '조조', short: '조조', category: 'sword', trait: { name: '난세의 간웅', kind: 'aura', value: 0.25 } },
    { name: '관우', short: '관우', category: 'spear', trait: { name: '무성', kind: 'crit', value: 0.35 } },
    { name: '여포', short: '여포', category: 'cavalry', trait: { name: '비장', kind: 'atk', value: 0.5 } },
    { name: '주유', short: '주유', category: 'bow', trait: { name: '화공', kind: 'splash', value: 1.2 } },
    { name: '제갈량', short: '제갈', category: 'strategist', trait: { name: '팔진도', kind: 'slow', value: 0.5 } },
  ],
  legend: [
    { name: '유비', short: '유비', category: 'sword', trait: { name: '인덕', kind: 'gold', value: 1 } },
    { name: '장료', short: '장료', category: 'sword', trait: { name: '합비 돌격', kind: 'atk', value: 0.35 } },
    { name: '장비', short: '장비', category: 'spear', trait: { name: '장판교', kind: 'slow', value: 0.4 } },
    { name: '손책', short: '손책', category: 'bow', trait: { name: '소패왕', kind: 'speed', value: 0.35 } },
    { name: '조운', short: '조운', category: 'cavalry', trait: { name: '일신시담', kind: 'crit', value: 0.25 } },
    { name: '마초', short: '마초', category: 'cavalry', trait: { name: '금마초', kind: 'speed', value: 0.3 } },
    { name: '사마의', short: '사마', category: 'strategist', trait: { name: '응시낭고', kind: 'range', value: 1.5 } },
    { name: '육손', short: '육손', category: 'strategist', trait: { name: '이릉 화계', kind: 'splash', value: 1.0 } },
  ],
  rare: [
    { name: '하후돈', short: '돈', category: 'sword', trait: { name: '발시담정', kind: 'atk', value: 0.25 } },
    { name: '허저', short: '허', category: 'sword', trait: { name: '호치', kind: 'crit', value: 0.2 } },
    { name: '위연', short: '위', category: 'sword', trait: { name: '반골', kind: 'atk', value: 0.3 } },
    { name: '감녕', short: '감', category: 'sword', trait: { name: '금범적', kind: 'gold', value: 1 } },
    { name: '전위', short: '전', category: 'spear', trait: { name: '고대지신', kind: 'aura', value: 0.15 } },
    { name: '장합', short: '합', category: 'spear', trait: { name: '교변', kind: 'speed', value: 0.2 } },
    { name: '서황', short: '서', category: 'spear', trait: { name: '단량', kind: 'slow', value: 0.25 } },
    { name: '하후연', short: '연', category: 'bow', trait: { name: '신속', kind: 'speed', value: 0.25 } },
    { name: '황충', short: '황', category: 'bow', trait: { name: '노익장', kind: 'range', value: 1.0 } },
    { name: '태사자', short: '태', category: 'bow', trait: { name: '신사', kind: 'crit', value: 0.2 } },
    { name: '안량', short: '안', category: 'cavalry', trait: { name: '선봉', kind: 'atk', value: 0.25 } },
    { name: '공손찬', short: '공', category: 'cavalry', trait: { name: '백마의종', kind: 'atk', value: 0.25 } },
    { name: '손견', short: '견', category: 'cavalry', trait: { name: '강동의 호랑이', kind: 'gold', value: 1 } },
    { name: '여몽', short: '몽', category: 'strategist', trait: { name: '백의도강', kind: 'splash', value: 0.8 } },
    { name: '노숙', short: '노', category: 'strategist', trait: { name: '군량 지원', kind: 'gold', value: 1 } },
    { name: '곽가', short: '곽', category: 'strategist', trait: { name: '십승십패', kind: 'slow', value: 0.25 } },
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
  factionColor: [0xc9a227, 0x6b4a3a, 0x3a5a8c, 0x2f7d5b, 0x8c3a6a],
  // damage number color by counter index (same order as BALANCE.counter)
  damageColor: ['#ffffff', '#ff4d4d', '#ffb347', '#9ec5ff', '#7a8aa0'],
};

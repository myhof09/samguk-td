import {
  BALANCE,
  CATEGORIES,
  FIRST_GENERAL_TIER,
  GENERALS,
  SOLDIERS,
  SOLDIER_SHORT,
  TIERS,
  type Category,
} from '../../config/balance';
import { MYTH_ONLY } from '../../config/mythic';
import { AUG_ONLY } from '../../config/augment';

export interface UnitDef {
  key: string; // "s:<category>:<tier>" or "g:<name>"
  name: string;
  short: string;
  category: Category;
  tier: number; // index into TIERS
  skill?: string; // generals: id into BALANCE.skills (docs/generals.md)
  faction?: string; // special faction (조선)
}

const DEFS = new Map<string, UnitDef>();

for (const category of CATEGORIES) {
  for (let tier = 0; tier < FIRST_GENERAL_TIER; tier++) {
    const key = `s:${category}:${tier}`;
    DEFS.set(key, { key, name: SOLDIERS[category][tier], short: SOLDIER_SHORT[category][tier], category, tier });
  }
}

export const GENERALS_BY_TIER: UnitDef[][] = [[], [], [], [], [], []];
for (let tier = FIRST_GENERAL_TIER; tier < TIERS.length; tier++) {
  for (const g of GENERALS[TIERS[tier] as 'rare' | 'legend' | 'ancient']) {
    const def: UnitDef = { key: `g:${g.name}`, name: g.name, short: g.short, category: g.category, tier, skill: g.id, ...(g.faction ? { faction: g.faction } : {}) };
    DEFS.set(def.key, def);
    GENERALS_BY_TIER[tier].push(def);
  }
}

// mythic-only generals (config/mythic.ts MYTH_ONLY): known by getDef, in no draw / merge pool
for (const g of MYTH_ONLY) DEFS.set(`g:${g.name}`, { key: `g:${g.name}`, name: g.name, short: g.short, category: g.category, tier: TIERS.length - 1, skill: g.id, faction: g.faction });

// 증강 개인's Western legends (config/augment.ts AUG_ONLY): known by getDef, in no draw / merge pool (bow, the top tier)
for (const g of AUG_ONLY) DEFS.set(`g:${g.name}`, { key: `g:${g.name}`, name: g.name, short: g.short, category: 'bow', tier: TIERS.length - 1, skill: g.id, faction: '서양' });

export function getDef(key: string): UnitDef {
  const d = DEFS.get(key);
  if (!d) throw new Error(`unknown unit def ${key}`);
  return d;
}

export function soldierKey(category: Category, tier: number): string {
  return `s:${category}:${tier}`;
}

export function allDefs(): UnitDef[] {
  return [...DEFS.values()];
}

export function categoryIndex(c: Category): number {
  return CATEGORIES.indexOf(c);
}

/** Index into BALANCE.counter for attacker vs target. */
export function counterIndex(attacker: Category, target: Category): number {
  return (categoryIndex(target) - categoryIndex(attacker) + CATEGORIES.length) % CATEGORIES.length;
}

/** Damage multiplier of `attacker` against a `target` category; against a boss the effect is boss.counterScale x. */
export function counterMultiplier(attacker: Category, target: Category, boss = false): number {
  const m = BALANCE.counter[counterIndex(attacker, target)];
  return boss ? Math.max(BALANCE.boss.counterFloor, 1 + (m - 1) * BALANCE.boss.counterScale) : m;
}

/** Categories that deal more than normal damage to `target` (strongest first). */
export function countersOf(target: Category): Category[] {
  return CATEGORIES.filter((c) => counterMultiplier(c, target) > 1).sort((a, b) => counterMultiplier(b, target) - counterMultiplier(a, target));
}

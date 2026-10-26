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

export interface UnitDef {
  key: string; // "s:<category>:<tier>" or "g:<name>"
  name: string;
  short: string;
  category: Category;
  tier: number; // index into TIERS
  skill?: string; // generals: id into BALANCE.skills (docs/generals.md)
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
    const def: UnitDef = { key: `g:${g.name}`, name: g.name, short: g.short, category: g.category, tier, skill: g.id };
    DEFS.set(def.key, def);
    GENERALS_BY_TIER[tier].push(def);
  }
}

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

export function counterMultiplier(attacker: Category, target: Category): number {
  return BALANCE.counter[counterIndex(attacker, target)];
}

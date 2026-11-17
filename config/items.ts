// 일기토 rewards (2026-11-17): 50 items, 40 horses + 10 pieces of horse gear, for this game only. A won duel gives one
// (rolled by grade: DUEL_ITEM.odds) to one general of the winning side; it sits in a slot of its own (not the exclusive
// weapon / 무기 각성). A horse makes its general count as its own category AND cavalry (counters: the better of the two;
// a cavalry general instead gets the horse's effect x cavalryMult); gear is x1 and never cavalry; a famous horse on its
// historical owner x ownerMult (+ a line). Numbers tuned by scripts/items-bal.ts (per-grade totals ~+10 / 15 / 22 / 30 %),
// each at most twice its first draft (crit damage / kill haste / range barely show on the dummy wave: kept sane).

export type ItemStat =
  | 'atk' // damage +v
  | 'aspd' // attack speed +v
  | 'crit' // critical chance +v
  | 'critDmg' // critical damage +v
  | 'range' // attack range +v tiles
  | 'skillCd' // skill cooldown -v
  | 'skillDmg' // skill damage +v
  | 'amp' // the enemy it hits takes +v damage (3 s)
  | 'killHaste' // a kill: attack speed +v for `sec` s
  | 'eliteDmg' // damage to elite / legend / boss +v
  | 'farDmg' // damage to an enemy more than 3 tiles away +v
  | 'nearDmg' // damage to an enemy within 1 tile +v
  | 'firstHit' // its first hit on each enemy +v
  | 'slowDmg' // damage to a slowed enemy +v
  | 'splash' // basic hits splash v of their damage within 0.6 tiles
  | 'hp' // HP +v (일기토)
  | 'guard' // damage taken -v (일기토)
  | 'ccRes' // stun / seal time on it -v
  | 'move' // move speed +v (일기토)
  | 'aura' // allies within 1.5 tiles: attack speed +v
  | 'bossDmg' // damage to a boss +v
  | 'skillHaste'; // its skill went off: attack speed +v for `sec` s

export interface ItemDef {
  id: string;
  name: string;
  kind: 'horse' | 'gear';
  grade: 0 | 1 | 2 | 3; // 일반 / 희귀 / 전설 / 고대
  stat: ItemStat;
  v: number;
  sec?: number; // killHaste / skillHaste: how long
  owners?: string[]; // a famous horse's historical riders (player generals' names)
}

export const ITEM_GRADES = ['일반', '희귀', '전설', '고대'] as const;

export const DUEL_ITEM = {
  odds: [55, 30, 12, 3], // per grade, the same for every duel size
  cavalryMult: 1.5, // a horse on a cavalry general (no second category for it)
  // a horse's second category: how much of cavalry's counter edge it brings (1 = the full better-of-two rule; measured
  // by scripts/items-bal.ts dual: at 1 the second category alone was worth more than a 일반 item's whole target)
  dualW: 0.15,
  ownerMult: 1.3, // a famous horse on its historical owner
  splashR: 0.6,
  auraR: 1.5,
  ampSec: 3,
  far: 3, // farDmg: tiles
  near: 1.3, // nearDmg: tiles (a cell next to the road is 1 tile from it)
};

const H = (id: string, name: string, grade: ItemDef['grade'], stat: ItemStat, v: number, extra: Partial<ItemDef> = {}): ItemDef => ({ id, name, kind: 'horse', grade, stat, v, ...extra });
const G = (id: string, name: string, grade: ItemDef['grade'], stat: ItemStat, v: number, extra: Partial<ItemDef> = {}): ItemDef => ({ id, name, kind: 'gear', grade, stat, v, ...extra });

export const ITEMS: ItemDef[] = [
  // 고대: famous horses
  H('chitu', '적토마', 3, 'aspd', 0.318, { owners: ['여포', '관우'] }),
  H('wuzhui', '오추마', 3, 'atk', 0.238, { owners: ['항우'] }),
  H('dilu', '적로', 3, 'skillCd', 0.526, { owners: ['유비'] }),
  H('jueying', '절영', 3, 'crit', 0.371, { owners: ['조조'] }),
  // 전설
  H('zhuahuang', '조황비전', 2, 'critDmg', 0.608, { owners: ['조조'] }),
  H('zhaoye', '조야옥사자', 2, 'range', 1.8, { owners: ['조운'] }),
  H('yurincheong', '유린청', 2, 'skillDmg', 0.75, { owners: ['이성계'] }),
  H('tsukige', '호조쓰키게', 2, 'amp', 0.085, { owners: ['우에스기 겐신'] }),
  H('hanxue', '한혈마', 2, 'killHaste', 0.82, { sec: 3 }),
  H('bailong', '백룡마', 2, 'eliteDmg', 0.673),
  H('qianli', '천리마', 2, 'aspd', 0.198),
  H('wulong', '오룡구', 2, 'atk', 0.131),
  G('goldsaddle', '금안장', 2, 'splash', 0.917),
  G('dragonmail', '용린 마갑', 2, 'guard', 0.8),
  // 희귀
  H('guaha', '과하마', 1, 'range', 1.2),
  H('qingcong', '청총마', 1, 'aspd', 0.062),
  H('wuhua', '오화마', 1, 'crit', 0.055),
  H('ziliu', '자류마', 1, 'atk', 0.049),
  H('yincong', '은총마', 1, 'skillCd', 0.227),
  H('baixue', '백설마', 1, 'skillDmg', 0.307),
  H('heiyun', '흑운마', 1, 'critDmg', 0.265),
  H('baowen', '표문마', 1, 'slowDmg', 0.54),
  H('mongoljun', '몽골 준마', 1, 'killHaste', 0.539, { sec: 2 }),
  H('xiyu', '서역 준마', 1, 'farDmg', 0.45),
  H('tieji', '철기마', 1, 'hp', 0.102),
  H('tuji', '돌격마', 1, 'firstHit', 0.104),
  H('shanyue', '산악마', 1, 'ccRes', 0.181),
  G('stirrup', '쇠 등자', 1, 'eliteDmg', 0.42),
  G('bridle', '굴레', 1, 'aura', 0.273),
  G('leathermail', '가죽 마갑', 1, 'guard', 0.54),
  // 일반
  H('pony', '조랑말', 0, 'aspd', 0.008),
  H('brown', '갈색 군마', 0, 'atk', 0.008),
  H('whitehorse', '백마', 0, 'crit', 0.005),
  H('blackhorse', '흑마', 0, 'critDmg', 0.031),
  H('spotted', '점박이 군마', 0, 'slowDmg', 0.037),
  H('chestnut', '밤색 말', 0, 'skillDmg', 0.026),
  H('greyhorse', '회색 말', 0, 'skillCd', 0.013),
  H('jeju', '제주마', 0, 'range', 0.09),
  H('mongol', '몽골말', 0, 'killHaste', 0.069, { sec: 2 }),
  H('packhorse', '짐말', 0, 'hp', 0.007),
  H('posthorse', '역마', 0, 'move', 0.011),
  H('hunter', '사냥말', 0, 'farDmg', 0.036),
  H('mule', '노새', 0, 'ccRes', 0.009),
  H('racer', '날쌘 말', 0, 'firstHit', 0.021),
  H('veteran', '늙은 군마', 0, 'eliteDmg', 0.021),
  G('saddle', '가죽 안장', 0, 'guard', 0.3),
  G('horseshoe', '말편자', 0, 'bossDmg', 0.854),
  G('reins', '고삐', 0, 'nearDmg', 0.186),
  G('bell', '말방울', 0, 'aura', 0.12),
  G('saddlebag', '안장 주머니', 0, 'skillHaste', 0.9, { sec: 3 }),
];

export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const itemsOfGrade = (g: number): ItemDef[] => ITEMS.filter((i) => i.grade === g);

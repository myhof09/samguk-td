// 일기토 rewards (2026-11-17): 50 items, 40 horses + 10 pieces of horse gear, for this game only. A won duel gives one
// (rolled by grade: DUEL_ITEM.odds) to one general of the winning side; it sits in a slot of its own (not the exclusive
// weapon / 무기 각성). A horse makes its general count as its own category AND cavalry (counters: the better of the two;
// a cavalry general instead gets the horse's effect x cavalryMult); gear is x1 and never cavalry; a famous horse on its
// historical owner x ownerMult (+ a line). Every item its own effect (2026-11-20). Numbers tuned by scripts/items-bal.ts
// (per grade, the holder's worth ~+15 / 22 / 32 / 45 %),
// each at most twice its first draft (crit damage / kill haste / range barely show on the dummy wave: kept sane).

// every item its own effect (2026-11-20: 50 effects, none of them 일기토-only)
export type ItemStat =
  | 'atk' // 자류마: damage +v
  | 'aspd' // 청총마: attack speed +v
  | 'crit' // 오화마: critical chance +v
  | 'critDmg' // 흑운마: critical damage +v
  | 'range' // 과하마: attack range +v tiles
  | 'skillCd' // 은총마: skill cooldown -v
  | 'skillDmg' // 유린청: skill damage +v
  | 'amp' // 호조쓰키게: the enemy it hits takes +v damage (3 s)
  | 'killHaste' // 몽골 준마: a kill: attack speed +v for `sec` s
  | 'eliteDmg' // 백룡마: damage to elite / legend / boss +v
  | 'farDmg' // 서역 준마: damage to an enemy more than 3 tiles away +v
  | 'nearDmg' // 고삐: damage to an enemy within 1.3 tiles +v
  | 'firstHit' // 돌격마: its first hit on each enemy +v
  | 'slowDmg' // 표문마: damage to a slowed enemy +v
  | 'splash' // 금안장: basic hits splash v of their damage within 0.6 tiles
  | 'aura' // 굴레: allies within 1.5 tiles: attack speed +v
  | 'bossDmg' // 말편자: damage to a boss +v
  | 'skillHaste' // 안장 주머니: its skill went off: attack speed +v for `sec` s
  | 'gallop' // 적토마: every 3rd attack strikes again at once (x v)
  | 'sweep' // 오추마: every 3rd attack sweeps every enemy in his range (x v)
  | 'skillVolley' // 적로: each skill also fires at every enemy in range (x v of a hit)
  | 'markCrit' // 절영: every 4th hit a sure critical that marks the enemy: + v damage from everyone (4 s)
  | 'chain' // 조황비전: each basic hit jumps on to the nearest other enemy within 1.5 tiles (x v)
  | 'pierce' // 조야옥사자: each basic hit goes on through the 2 enemies behind (x v)
  | 'killStack' // 한혈마: every kill this round: damage + v (at most 15)
  | 'opening' // 천리마: attack speed + v in the first 12 s of a round
  | 'lonely' // 오룡구: damage + v for each empty cell next to him (of 8)
  | 'leakGuard' // 용린 마갑: an enemy he hit deals v less castle damage if it gets through
  | 'burnHit' // 백설마: basic hits set it burning: v of the hit a second, 3 s
  | 'leader' // 철기마: damage + v to the enemy furthest along the road (nearest the castle)
  | 'highHp' // 산악마: damage + v to an enemy above 70% HP
  | 'stack' // 쇠 등자: each hit it has landed on this enemy before + v (at most 4)
  | 'rearGuard' // 가죽 마갑: damage + v to an enemy that got past him (further along the road than his spot)
  | 'endurance' // 조랑말: attack speed + v from 20 s into a round
  | 'neighbors' // 갈색 군마: damage + v for each ally next to him (at most 4)
  | 'vsCat' // 백마 / 흑마 / 점박이 / 밤색 / 회색 말: damage + v to enemies of one category (cat)
  | 'crowd' // 제주마: damage + v for each other enemy within 1.5 tiles of the target (at most 5)
  | 'killBurst' // 몽골말: a kill bursts on the enemies within 1 tile (x v of the hit)
  | 'alone' // 짐말: damage + v to an enemy with no other enemy within 1.5 tiles
  | 'kingdom' // 역마: damage + v for each other general of his kingdom on the field (at most 6)
  | 'burnDmg' // 사냥말: damage + v to a burning enemy
  | 'stunDmg' // 노새: damage + v to a stunned / frozen enemy
  | 'ampDmg' // 날쌘 말: damage + v to an enemy that takes more damage (any 받는 피해 증가 on it)
  | 'veteran' // 늙은 군마: damage + v for every 10 rounds played
  | 'auraAtk' // 가죽 안장: allies within 1.5 tiles: damage + v
  | 'rhythm'; // 말방울: every 4th hit a sure critical

export interface ItemDef {
  id: string;
  name: string;
  kind: 'horse' | 'gear';
  grade: 0 | 1 | 2 | 3; // 일반 / 희귀 / 전설 / 고대
  stat: ItemStat;
  v: number;
  sec?: number; // killHaste / skillHaste: how long
  owners?: string[]; // a famous horse's historical riders (player generals' names)
  cat?: 'sword' | 'spear' | 'cavalry' | 'bow' | 'strategist'; // vsCat: the enemies' category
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
  H('chitu', '적토마', 3, 'gallop', 0.88, { owners: ['여포', '관우'] }),
  H('wuzhui', '오추마', 3, 'sweep', 0.2, { owners: ['항우'] }),
  H('dilu', '적로', 3, 'skillVolley', 1.617, { owners: ['유비'] }),
  H('jueying', '절영', 3, 'markCrit', 0.18, { owners: ['조조'] }),
  // 전설
  H('zhuahuang', '조황비전', 2, 'chain', 0.265, { owners: ['조조'] }),
  H('zhaoye', '조야옥사자', 2, 'pierce', 0.215, { owners: ['조운'] }),
  H('yurincheong', '유린청', 2, 'skillDmg', 1.08, { owners: ['이성계'] }),
  H('tsukige', '호조쓰키게', 2, 'amp', 0.094, { owners: ['우에스기 겐신'] }),
  H('hanxue', '한혈마', 2, 'killStack', 0.085),
  H('bailong', '백룡마', 2, 'eliteDmg', 0.767),
  H('qianli', '천리마', 2, 'opening', 0.783),
  H('wulong', '오룡구', 2, 'lonely', 0.022),
  G('goldsaddle', '금안장', 2, 'splash', 0.919),
  G('dragonmail', '용린 마갑', 2, 'leakGuard', 0.5),
  // 희귀
  H('guaha', '과하마', 1, 'range', 4.43),
  H('qingcong', '청총마', 1, 'aspd', 0.062),
  H('wuhua', '오화마', 1, 'crit', 0.075),
  H('ziliu', '자류마', 1, 'atk', 0.062),
  H('yincong', '은총마', 1, 'skillCd', 0.238),
  H('baixue', '백설마', 1, 'burnHit', 0.046),
  H('heiyun', '흑운마', 1, 'critDmg', 0.265),
  H('baowen', '표문마', 1, 'slowDmg', 1.466),
  H('mongoljun', '몽골 준마', 1, 'killHaste', 0.684, { sec: 2 }),
  H('xiyu', '서역 준마', 1, 'farDmg', 1.618),
  H('tieji', '철기마', 1, 'leader', 1.035),
  H('tuji', '돌격마', 1, 'firstHit', 0.124),
  H('shanyue', '산악마', 1, 'highHp', 0.076),
  G('stirrup', '쇠 등자', 1, 'stack', 0.279),
  G('bridle', '굴레', 1, 'aura', 0.276),
  G('leathermail', '가죽 마갑', 1, 'rearGuard', 0.278),
  // 일반
  H('pony', '조랑말', 0, 'endurance', 0.039),
  H('brown', '갈색 군마', 0, 'neighbors', 0.014),
  H('whitehorse', '백마', 0, 'vsCat', 0.101, { cat: 'cavalry' }),
  H('blackhorse', '흑마', 0, 'vsCat', 0.09, { cat: 'bow' }),
  H('spotted', '점박이 군마', 0, 'vsCat', 0.1, { cat: 'spear' }),
  H('chestnut', '밤색 말', 0, 'vsCat', 0.089, { cat: 'sword' }),
  H('greyhorse', '회색 말', 0, 'vsCat', 0.078, { cat: 'strategist' }),
  H('jeju', '제주마', 0, 'crowd', 0.007),
  H('mongol', '몽골말', 0, 'killBurst', 0.34),
  H('packhorse', '짐말', 0, 'alone', 0.12),
  H('posthorse', '역마', 0, 'kingdom', 0.015),
  H('hunter', '사냥말', 0, 'burnDmg', 0.043),
  H('mule', '노새', 0, 'stunDmg', 0.112),
  H('racer', '날쌘 말', 0, 'ampDmg', 0.032),
  H('veteran', '늙은 군마', 0, 'veteran', 0.005),
  G('saddle', '가죽 안장', 0, 'auraAtk', 0.195),
  G('horseshoe', '말편자', 0, 'bossDmg', 0.865),
  G('reins', '고삐', 0, 'nearDmg', 0.186),
  G('bell', '말방울', 0, 'rhythm', 0.887),
  G('saddlebag', '안장 주머니', 0, 'skillHaste', 1.227, { sec: 3 }),
];

export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const itemsOfGrade = (g: number): ItemDef[] => ITEMS.filter((i) => i.grade === g);

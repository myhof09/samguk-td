// 증강 개인: a card's text. Names / quest / reward come from src/data/aug-text/<lang>.json when it exists
// ({ "<make-up key>": { name, quest?, reward } }, src/game/aug-nums.ts textKeys; numbers as {0} {1} ... filled from the
// card: scripts/aug-texts.ts); without a file the text is built from the card's
// blocks and translated through t(). The block names live here as the Korean source (every key is in the catalogs).
import { AUG_BLOCK, type AugCard, DICE_LO, DICE_SPAN } from '../../config/augment';
import { lang, t, tt } from '../i18n';
import { AUG_CARDS } from '../sim/aug';
import { arrowPhrase, cardNums, chg, fillNums, textKeys } from './aug-nums';

interface CardText {
  name: string;
  quest?: string;
  reward: string;
}

const FILES = import.meta.glob<Record<string, CardText>>('../data/aug-text/*.json', { import: 'default' });
let table: Record<string, CardText> = {};
/** Load the card text file of the page's language (once, at the start); without one the built text is used. */
export async function loadAugText(): Promise<void> {
  const load = FILES[`../data/aug-text/${lang}.json`];
  if (load) table = await load();
}

/** v format: p = percent, x = multiplier, i = whole number, f = number with a sign. */
const FMT: Record<string, 'p' | 'x' | 'i' | 'f'> = {
  atk: 'p', aspd: 'p', crit: 'p', critdmg: 'p', final: 'p', arrows: 'f', split: 'i', pierce: 'i', bounce: 'i', boomerang: 'x', homing: 'p', burst: 'x', rain: 'x', giant: 'x', twin: 'x', store: 'x', fan: 'p',
  beam: 'x', railgun: 'x', lasernet: 'x', meteor: 'x', dragon: 'x', phoenix: 'x', tornado: 'x', blackhole: 'x', orbs: 'x', shadow: 'x', pillar: 'x', skystrike: 'x', storm: 'x', chakram: 'x', quake: 'x',
  burn: 'p', link: 'p', critbolt: 'x', corpse: 'p', frost: 'x', poison: 'p', mark: 'p', armorbreak: 'p', knock: 'f', stun: 'p', chain: 'x', bleed: 'p',
  lowcastle: 'p', execute: 'p', firstcrit: 'p', lastx3: 'x', boss: 'p', swift: 'p', focus: 'p', elite: 'p', crowd: 'p', clean: 'p', opener: 'p', momentum: 'p', overkill: 'p',
  hundred: 'i', manin: 'p', seven: 'i', samgo: 'i', critquest: 'p', roundquest: 'p',
  siege: 'i', dice: 'p', oddeven: 'p', counter: 'i', traps: 'x', cursecastle: 'p', cursespeed: 'p', cursecrit: 'i', cursefewer: 'i', fireup: 'p', frostup: 'p', poisonup: 'p', boltup: 'p',
  rift: 'x', convert: 'x', kongming: 'x', rewind: 'i', warp: 'p', gravity: 'f', musou: 'p', titan: 'p', turret: 'x', tame: 'x', constellation: 'x', drum: 'p', swap: 'x', chaos: 'i', mirror: 'x', wish: 'i', gambler: 'i', moon: 'x', streak: 'f', inverse: 'p', lubu: 'x',
};
/** Blocks whose number would only repeat the name (a flag): no number shown. */
const NO_V = new Set(['cursecrit', 'cursefewer', 'samgo', 'seven', 'hundred', 'wish', 'gambler']);
/** Blocks whose second number n is an "every n-th arrow" / seconds. */
const N_ARROW = new Set(['rain', 'giant', 'blackhole', 'phoenix']);
const N_SEC = new Set(['beam', 'railgun', 'lasernet', 'meteor', 'dragon', 'tornado', 'pillar', 'chakram', 'quake', 'gravity', 'swap']);

export function name(id: string): string {
  return t(NAMES[id] ?? id);
}
/** Korean block names (the catalog keys). */
const NAMES: Record<string, string> = {
  atk: '공격력', aspd: '공격 속도', crit: '치명타 확률', critdmg: '치명타 피해', final: '최종 피해', arrows: '화살 수', split: '갈라지는 화살', pierce: '관통', bounce: '도탄', boomerang: '부메랑', homing: '유도', burst: '연노', rain: '화살비', giant: '거대 화살', twin: '쌍궁', store: '초선차전', fan: '부채꼴',
  beam: '천궁 광선', railgun: '레일건', lasernet: '광선 그물', meteor: '유성우', dragon: '용 화살', phoenix: '불새', tornado: '회오리', blackhole: '블랙홀', orbs: '궤도 구슬', shadow: '그림자 궁수', pillar: '번개 기둥', skystrike: '천뢰', storm: '뇌우', chakram: '차크람', quake: '지진 균열',
  burn: '화상', link: '연환계', critbolt: '치명 번개', corpse: '시체 폭발', frost: '서리', poison: '독', mark: '표식', armorbreak: '방어 파괴', knock: '밀쳐내기', stun: '기절', chain: '연쇄 번개', bleed: '출혈',
  lowcastle: '배수진', execute: '처형', firstcrit: '첫 일격', lastx3: '마지막 한 명', boss: '보스 사냥', swift: '추격', focus: '정조준', elite: '정예 사냥', crowd: '군중 사냥', clean: '무결', opener: '선제공격', momentum: '가속', overkill: '초과 피해',
  hundred: '백발백중', manin: '만인적', seven: '칠종칠금', samgo: '삼고초려', critquest: '치명 단련', roundquest: '철벽 수비',
  siege: '공성계', dice: '주사위', oddeven: '홀짝', counter: '역린', traps: '팔진도', cursecastle: '저주: 성 피해', cursespeed: '저주: 느린 공격', cursecrit: '저주: 치명타 없음', cursefewer: '저주: 선택지 2장',
  fireup: '불꽃 강화', frostup: '서리 강화', poisonup: '독 강화', boltup: '번개 강화',
  rift: '이간계', convert: '귀순', kongming: '공명의 부채', rewind: '시간 역행', warp: '축지법', gravity: '중력 반전', musou: '무쌍 게이지', titan: '거인 장수', turret: '꽂힌 화살 포탑', tame: '보스 길들이기',
  constellation: '별자리', drum: '북소리', swap: '체력 바꾸기', chaos: '혼돈', mirror: '거울 궁수', wish: '원하는 카드', gambler: '도박사', moon: '달 떨어뜨리기', streak: '연쇄 처치', inverse: '화살 크기 반전', lubu: '인중여포',
};
export const AUG_NAME_KEYS = Object.values(NAMES);

const trim = (v: number) => String(+v.toFixed(3));
function num(id: string, v: number): string {
  if (NO_V.has(id)) return '';
  if (id === 'dice') return `${chg(DICE_LO)} ~ ${chg(DICE_LO + DICE_SPAN + v)}`; // (the roll's range as a change from normal: FX dice)
  if (id === 'lastx3') v += 2; // (its v is on top of x2: FX lastx3)
  switch (FMT[id] ?? 'p') {
    case 'p': return `${v >= 0 ? '+' : '−'}${trim(Math.abs(v) * 100)}%`;
    case 'x': return `${trim(Math.round(v * 100))}%`; // (a multiplier of the hit, as a percent of it)
    case 'i': return `+${trim(v)}`;
    default: return `${v >= 0 ? '+' : '−'}${trim(Math.abs(v))}`;
  }
}

/** One block as a line: "공격력 +25%", "화살비 ×0.6 (7번째 화살마다)". */
export function blockText(b: { id: string; v: number; n?: number }): string {
  let s = `${name(b.id)} ${num(b.id, b.v)}`.trim();
  if (b.id === 'arrows' || b.id === 'streak') s = arrowPhrase(b.v, b.id === 'arrows' ? 'shot' : 'step', lang); // (the whole phrase, no decimal)
  if (b.id === 'knock') s = `${name(b.id)} +${Math.round(b.v * 10) / 10}`;
  if (b.n !== undefined && !(b.id in QUEST) && b.id !== 'samgo') {
    if (N_ARROW.has(b.id)) s += tt` (${b.n}번째 화살마다)`;
    else if (N_SEC.has(b.id)) s += tt` (${b.n}초마다)`;
    else if (b.id === 'burst') s += tt` (${b.n}연발)`;
    else if (b.id === 'store') s += tt` (${b.n}발 모이면)`;
    else if (b.id === 'orbs') s += tt` (구슬 ${b.n}개)`;
    else if (b.id === 'link') s += tt` (${b.n}마리)`;
    else if (b.id === 'traps') s += tt` (함정 ${b.n}칸)`;
    else if (b.id === 'convert') s += tt` (${b.n}명 처치마다)`;
    else if (b.id === 'kongming') s += tt` (${b.n}라운드마다)`;
    else if (b.id === 'warp') s += tt` (${b.n}칸)`;
    else if (b.id === 'musou' || b.id === 'turret') s += tt` (${b.n}초)`;
    else if (b.id === 'drum') s += tt` (${Math.round(b.n * 5) / 100}초 박자)`;
  }
  return s;
}

/** The quest blocks: what to do (quest line) and what it gives (reward line). */
const QUEST: Record<string, (b: { v: number; n?: number }) => [string, string]> = {
  hundred: (b) => [tt`${b.n ?? 0}번 적중하기`, t('화살 +1')],
  manin: (b) => [t('적 처치'), tt`처치할 때마다 공격력 +${trim(b.v * 100)}% (영구)`],
  seven: () => [t('보스 7마리 처치'), t('보스에게 ×2 피해')],
  samgo: () => [t('선택을 3번 건너뛰기'), t('다음 선택지가 모두 프리즘')],
  critquest: (b) => [tt`치명타 ${b.n ?? 0}번`, tt`치명타 피해 +${trim(b.v * 100)}%`],
  roundquest: (b) => [tt`${b.n ?? 0}라운드 연속 무피해`, tt`공격력 +${trim(b.v * 100)}%`],
};

/** The quest block of a card, if any. */
export const questOf = (c: AugCard) => c.b.find((b) => b.id in QUEST);

let keys: Map<string, string> | null = null;
/** With `mark`, cardText wraps each filled number in these two characters (the card panel colours them). */
export const NUM_A = '';
export const NUM_B = '';
/** A card's name, quest and reward text (the file's text is filed by the card's make-up; its numbers come from the card). */
export function cardText(c: AugCard, mark = false): CardText {
  keys ??= textKeys(AUG_CARDS);
  const f = table[keys.get(c.id) ?? ''] ?? table[c.id];
  if (f) {
    const n = mark ? cardNums(c).map((x) => `${NUM_A}${x}${NUM_B}`) : cardNums(c);
    return { name: f.name, ...(f.quest ? { quest: fillNums(f.quest, n, lang) } : {}), reward: fillNums(f.reward, n, lang) };
  }
  const q = questOf(c);
  const main = c.b.filter((b) => b !== q);
  const nm = c.b.slice(0, 2).map((b) => name(b.id)).join(' · ');
  if (q) {
    const [qt, rw] = QUEST[q.id](q);
    return { name: nm, quest: qt, reward: [rw, ...main.map(blockText)].join('\n') };
  }
  return { name: nm, reward: c.b.map(blockText).join('\n') };
}

export const BLOCK_LABEL: Record<string, string> = {
  basic: '기본 공격', shape: '화살 모양', big: '대형 공격', hit: '적중 효과', cond: '조건', quest: '퀘스트', odd: '특수', elem: '원소',
};
/** The label above a card's icon: the main block's kind ([기본 공격], [화살 모양], ...). */
export const labelOf = (c: AugCard): string => t(BLOCK_LABEL[AUG_BLOCK[(questOf(c) ?? c.b[0]).id]?.label ?? 'basic']);

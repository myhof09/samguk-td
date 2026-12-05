// 증강 개인 card texts.
//   npx tsx scripts/aug-texts.ts job        -> drafts/aug_inputs.json + tools/jobs/aug_cards.json (then:
//                                              py -3.13 tools/deepseek_gen.py tools/jobs/aug_cards.json)
//   npx tsx scripts/aug-texts.ts integrate <drafts/aug_cards_*.json>
//                                           -> checks every card (all 500, 4 languages, numbers kept, no gold / skill
//                                              words) and writes src/data/aug-text/{ko,en,zh,ja}.json
// The effect lines are built here from the blocks (exact numbers); DeepSeek writes the names and the wording.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AUG_BLOCK, type AugCard } from '../config/augment';
import cards from '../src/data/augments.json';

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const x = (v: number) => `x${Math.round(v * 100) / 100}`;
/** Each block's effect: Korean and English, with the card's numbers. */
const FX: Record<string, (v: number, n?: number) => [string, string]> = {
  atk: (v) => [`공격력 +${pct(v)}`, `Attack +${pct(v)}`],
  aspd: (v) => [`공격 속도 +${pct(v)}`, `Attack speed +${pct(v)}`],
  crit: (v) => [`치명타 확률 +${pct(v)}`, `Crit chance +${pct(v)}`],
  critdmg: (v) => [`치명타 피해 +${pct(v)}`, `Crit damage +${pct(v)}`],
  final: (v) => [`모든 피해 +${pct(v)}`, `All damage +${pct(v)}`],
  arrows: (v) => [`한 번에 쏘는 화살 +${v} (소수는 쌓여서 채워짐)`, `+${v} arrows per volley (fractions add up)`],
  split: (v) => [`적중하면 화살 ${v}개가 갈라져 주변 적에게 (각 50%)`, `On hit, ${v} arrows split to nearby enemies (50% each)`],
  pierce: (v) => [`화살이 적 ${v}명을 더 관통 (관통마다 80%)`, `Arrows pierce ${v} more enemies (80% each)`],
  bounce: (v) => [`화살이 다른 적에게 ${v}번 튕김 (튕길 때마다 70%)`, `Arrows bounce to ${v} more enemies (70% each)`],
  boomerang: (v) => [`화살이 돌아오며 한 번 더 적중 (${x(v)})`, `Arrows return and hit again (${x(v)})`],
  homing: (v) => [`목표가 사라지면 새 목표를 찾아가고, 피해 +${pct(v)}`, `Arrows find a new target if theirs is gone, damage +${pct(v)}`],
  burst: (v) => [`연노: 공격마다 3연발 (각 ${x(v)}), 라운드 동안 공격 속도가 점점 빨라짐`, `Repeating crossbow: each attack fires 3 shots (${x(v)} each); attack speed builds up during a round`],
  rain: (v, n) => [`화살비: 화살 ${n}발마다 주변에 화살비 (${x(v)})`, `Arrow rain: every ${n}th arrow rains on an area (${x(v)})`],
  giant: (v, n) => [`화살 ${n}발마다 날아가며 커지는 거대 화살 (${x(v)}, 모두 관통)`, `Every ${n}th arrow is a giant arrow that grows as it flies (${x(v)}, pierces all)`],
  twin: (v) => [`쌍궁: 두 번째 활이 다른 적을 쏨 (${x(v)})`, `Twin bows: a second bow shoots another enemy (${x(v)})`],
  store: (v, n) => [`초선차전: 맞힌 화살을 모아 ${n}발이 되면 한꺼번에 되쏨 (각 ${x(v)})`, `Straw boats: hit arrows are stored; at ${n} they all fire back (${x(v)} each)`],
  fan: (v) => [`갈라지는 화살 피해 +${pct(v)}`, `Split arrows deal +${pct(v)}`],
  beam: (v, n) => [`천궁 광선: ${n}초마다 전장을 쓸고 지나가는 광선 (${x(v)}씩 계속)`, `Heavenly beam: every ${n}s a laser sweeps the field (${x(v)} per tick)`],
  railgun: (v, n) => [`레일건: ${n}초마다 충전 후 맵 끝까지 꿰뚫는 일격 (${x(v)})`, `Railgun: every ${n}s a charged shot pierces the whole map (${x(v)})`],
  lasernet: (v) => [`광선 그물: 방금 맞힌 적들 사이를 광선이 이음 (${x(v)}씩 계속)`, `Laser net: lasers link recently hit enemies (${x(v)} per tick)`],
  meteor: (v, n) => [`유성우: ${n}초마다 적이 가장 많은 곳에 유성 (${x(v)})`, `Meteor shower: every ${n}s meteors hit the densest spots (${x(v)})`],
  dragon: (v, n) => [`용 화살: ${n}초마다 용이 적 사이를 누비며 물어뜯음 (적마다 ${x(v)})`, `Dragon arrow: every ${n}s a dragon weaves through enemies (${x(v)} each)`],
  phoenix: (v, n) => [`불새: 치명타 ${n}번마다 불새가 맵을 가로지름 (${x(v)})`, `Phoenix: every ${n}th crit a phoenix crosses the map (${x(v)})`],
  tornado: (v, n) => [`회오리: ${n}초마다 적을 빨아들이는 회오리 (${x(v)}씩 계속)`, `Tornado: every ${n}s a tornado pulls enemies in (${x(v)} per tick)`],
  blackhole: (v, n) => [`블랙홀: 화살 ${n}발마다 적을 모은 뒤 터짐 (${x(v)})`, `Black hole: every ${n}th arrow gathers enemies, then bursts (${x(v)})`],
  orbs: (v, n) => [`궤도 구슬 ${n}개가 성 주위를 돌며 적을 침 (${x(v)})`, `${n} orbs circle the castle and strike enemies (${x(v)})`],
  shadow: (v) => [`그림자 궁수: 분신이 함께 쏨 (${x(v)}, 모양 효과도 같이)`, `Shadow archer: a clone shoots too (${x(v)}, with the same arrow shapes)`],
  pillar: (v, n) => [`번개 기둥: ${n}초마다 가장 강한 적에게 번개 (${x(v)})`, `Lightning pillar: every ${n}s lightning strikes the strongest enemy (${x(v)})`],
  chakram: (v, n) => [`차크람: ${n}초마다 길을 따라 날아갔다 돌아옴 (오갈 때마다 ${x(v)})`, `Chakram: every ${n}s a chakram flies along the road and back (${x(v)} each way)`],
  quake: (v, n) => [`지진 균열: ${n}초마다 길을 따라 땅이 갈라짐 (${x(v)}, 잠깐 기절)`, `Ground crack: every ${n}s the road cracks open (${x(v)}, brief stun)`],
  burn: (v) => [`적벽: 맞은 적이 3초 동안 불탐 (초당 적중 피해의 ${pct(v)}), 불탄 채 죽으면 옮겨붙음`, `Red Cliffs fire: hit enemies burn for 3s (${pct(v)} of the hit per second); it spreads when they die`],
  link: (v, n) => [`연환계: 적 ${n}명을 묶어 한 명이 받은 피해의 ${pct(v)}를 나머지도 받음`, `Chain links: ${n} enemies are linked; each takes ${pct(v)} of the damage dealt to another`],
  critbolt: (v) => [`치명타가 번개로 적 3명에게 이어짐 (${x(v)})`, `Crits chain lightning to 3 enemies (${x(v)})`],
  corpse: (v) => [`처치한 적이 폭발: 최대 체력의 ${pct(v)} (보스는 10%만)`, `Slain enemies explode for ${pct(v)} of their max HP (bosses 10% of it)`],
  frost: (v) => [`냉기: 느려지고, 3번째 적중에 얼어붙으며, 언 적을 다시 맞히면 산산조각 (${x(v)})`, `Frost: slows; the 3rd hit freezes; hitting a frozen enemy shatters it (${x(v)})`],
  poison: (v) => [`독: 적중마다 독이 쌓임 (초당 적중 피해의 ${pct(v)}), 10번 쌓이면 터짐`, `Poison: each hit adds a stack (${pct(v)} of the hit per second); 10 stacks burst`],
  mark: (v) => [`가장 강한 적에게 표식, 화살이 표식으로 튕기고 표식 적 피해 +${pct(v)}`, `Marks the strongest enemy; arrows bounce to it and deal +${pct(v)} to it`],
  armorbreak: (v) => [`적중마다 적이 받는 피해 +${pct(v)} (최대 5번)`, `Each hit makes the enemy take +${pct(v)} damage (up to 5 times)`],
  knock: (v) => [`맞은 적을 ${v}칸 밀어냄 (보스 제외)`, `Hits push enemies back ${v} tiles (not bosses)`],
  stun: (v) => [`${pct(v)} 확률로 0.5초 기절 (보스 제외)`, `${pct(v)} chance to stun for 0.5s (not bosses)`],
  chain: (v) => [`4번째 적중마다 번개가 적 2명에게 이어짐 (${x(v)})`, `Every 4th hit chains lightning to 2 enemies (${x(v)})`],
  bleed: (v) => [`출혈: 움직이는 동안 초당 적중 피해의 ${pct(v)}`, `Bleed: ${pct(v)} of the hit per second while the enemy moves`],
  overkill: (v) => [`넘친 피해의 ${pct(v)}가 가장 가까운 적에게`, `${pct(v)} of overkill damage carries to the nearest enemy`],
  lowcastle: (v) => [`배수진: 성 체력이 잃은 만큼 피해 증가 (최대 +${pct(v)})`, `Last stand: damage rises with the castle's lost HP (up to +${pct(v)})`],
  execute: (v) => [`체력 10% 아래의 적은 바로 쓰러뜨림 (보스는 피해 +${pct(v)})`, `Enemies under 10% HP die at once (bosses take +${pct(v)} instead)`],
  firstcrit: (v) => [`라운드 첫 화살 3발은 반드시 치명타, 피해 +${pct(v)}`, `The round's first 3 arrows always crit and deal +${pct(v)}`],
  lastx3: (v) => [`라운드 마지막 적에게 피해 ${x(2 + v)}`, `The round's last enemy takes ${x(2 + v)} damage`],
  boss: (v) => [`보스에게 피해 +${pct(v)}`, `+${pct(v)} damage to bosses`],
  focus: (v) => [`정조준: 같은 적을 계속 맞히면 적중마다 +${pct(v)} (최대 10번)`, `Steady aim: +${pct(v)} per hit on the same enemy (up to 10)`],
  elite: (v) => [`정예·전설 적에게 피해 +${pct(v)}`, `+${pct(v)} damage to elite and legend enemies`],
  crowd: (v) => [`필드의 적 하나마다 피해 +${pct(v)} (최대 50명)`, `+${pct(v)} damage per enemy on the field (up to 50)`],
  clean: (v) => [`지난 라운드에 적을 놓치지 않았으면 이번 라운드 피해 +${pct(v)}`, `If no enemy got through last round, +${pct(v)} damage this round`],
  opener: (v) => [`라운드 시작 5초 동안 피해 +${pct(v)}`, `+${pct(v)} damage in the first 5s of a round`],
  momentum: (v) => [`라운드가 진행될수록 5초마다 공격 속도 +${pct(v)} (최대 10번)`, `Attack speed +${pct(v)} every 5s of a round (up to 10)`],
  hundred: (_v, n) => [`백발백중: 적중 ${n}번을 채우면 한 번에 쏘는 화살 +1 (반복)`, `Never miss: every ${n} hits, +1 arrow per volley`],
  manin: (v) => [`만인적: 적을 처치할 때마다 공격력 +${pct(v)} (영구)`, `One against ten thousand: +${pct(v)} attack per kill (permanent)`],
  seven: () => [`칠종칠금: 보스를 7번 처치하면 보스에게 주는 피해 2배`, `Seven captures: after 7 boss kills, bosses take double damage`],
  samgo: () => [`삼고초려: 증강 선택을 3번 넘기면 다음 선택은 프리즘 3장`, `Three visits: skip 3 picks and the next offer is 3 prism cards`],
  critquest: (v, n) => [`치명타 ${n}번을 채우면 치명타 피해 +${pct(v)}`, `After ${n} crits, crit damage +${pct(v)}`],
  roundquest: (v, n) => [`적을 놓치지 않은 라운드 ${n}번을 채우면 공격력 +${pct(v)}`, `After ${n} rounds with no enemy through, attack +${pct(v)}`],
  siege: (v) => [`공성계: 라운드마다 한 번, 적이 성에 다가오면 모든 적이 ${v}초 얼어붙음`, `Empty fort: once a round, when an enemy nears the castle, every enemy freezes for ${v}s`],
  dice: (v) => [`주사위: 라운드마다 피해가 x0.5 ~ x${Math.round((3 + v) * 100) / 100} 사이로 정해짐`, `Dice: each round's damage rolls between x0.5 and x${Math.round((3 + v) * 100) / 100}`],
  oddeven: (v) => [`홀짝: 홀수 라운드는 공격 속도, 짝수 라운드는 피해 +${pct(v)}`, `Odd/even: odd rounds attack speed, even rounds damage +${pct(v)}`],
  counter: (v) => [`역린: 성이 공격받으면 반격 화살 ${v}발 (${x(3)})`, `Wrath: when the castle is hit, ${v} counter arrows fly back (${x(3)})`],
  traps: (v, n) => [`팔진도: 길 위 함정 ${n}칸, 밟은 적에게 ${x(v)} (3초마다 재충전)`, `Eight trigrams: ${n} trap tiles on the road (${x(v)}, re-arm every 3s)`],
  cursecastle: (v) => [`저주: 성이 받는 피해 +${pct(v)}`, `Curse: the castle takes +${pct(v)} damage`],
  cursespeed: (v) => [`저주: 공격 속도 -${pct(v)}`, `Curse: attack speed -${pct(v)}`],
  cursecrit: () => [`저주: 치명타가 나지 않음`, `Curse: no crits`],
  cursefewer: () => [`저주: 증강 선택이 2장만 나옴`, `Curse: offers show only 2 cards`],
  fireup: (v) => [`불 피해 +${pct(v)}`, `Fire damage +${pct(v)}`],
  frostup: (v) => [`냉기 피해 +${pct(v)}`, `Frost damage +${pct(v)}`],
  poisonup: (v) => [`독 피해 +${pct(v)}`, `Poison damage +${pct(v)}`],
  boltup: (v) => [`번개 피해 +${pct(v)}`, `Lightning damage +${pct(v)}`],
};
const QUESTS = new Set(['hundred', 'seven', 'samgo', 'critquest', 'roundquest']);
const BANNED = /골드|금화|금전|스킬|기술|gold|coin|skill|技能|金币|金幣|スキル|ゴールド|金貨/i;

export function effects(c: AugCard): { ko: string[]; en: string[]; quest: boolean } {
  const ko: string[] = [];
  const en: string[] = [];
  for (const b of c.b) {
    const f = FX[b.id];
    if (!f) throw new Error(`no text for block ${b.id}`);
    const [k, e] = f(b.v, b.n);
    ko.push(k);
    en.push(e);
  }
  return { ko, en, quest: c.b.some((b) => QUESTS.has(b.id)) };
}

const cmd = process.argv[2];
const all = cards as AugCard[];
if (cmd === 'job') {
  mkdirSync('drafts', { recursive: true });
  const inputs = all.map((c) => {
    const fx = effects(c);
    return { id: c.id, rarity: c.r, curse: c.b.some((b) => AUG_BLOCK[b.id].curse), quest: fx.quest, effect_ko: fx.ko, effect_en: fx.en, tags: c.tags ?? [] };
  });
  writeFileSync('drafts/aug_inputs.json', JSON.stringify(inputs, null, 1));
  const job = {
    name: 'aug_cards',
    provider: 'deepseek',
    system:
      'You write augment card text for a Three Kingdoms themed tower-defense game (Korean original; English, Simplified Chinese, Japanese translations). The player has ONE archer general who grows only through these cards. Tone: short, punchy, flavorful, like a card game. Names: 2-8 Korean characters, evocative (Three Kingdoms / East Asian archery / myth flavor), never just restating the number. NEVER mention gold, coins, money, or skills (스킬, 기술, skill, 技能, スキル) anywhere. Keep every number exactly as given in the effect lines; do not invent numbers or effects. Output only JSON.',
    task:
      'For each input card write: name (ko, en, zh, ja), and the card text. If quest is true: "quest" = the condition (the part before you get the reward) and "reward" = what you get. Otherwise only "reward" = the effect lines joined naturally (one or two short sentences). Translate faithfully into en / zh (Simplified) / ja with the same numbers. A curse card: start the reward with the bonus and end with the drawback. Inputs: {inputs}. Return a JSON array of {n} objects in the same order.',
    item: '{"id": str, "ko": {"name": str, "quest"?: str, "reward": str}, "en": {...}, "zh": {...}, "ja": {...}}',
    inputs,
    batch_size: 10,
    temperature: 0.8,
  };
  writeFileSync('tools/jobs/aug_cards.json', JSON.stringify(job, null, 1));
  console.log(`job: ${inputs.length} cards -> tools/jobs/aug_cards.json`);
} else if (cmd === 'integrate') {
  const files = process.argv.slice(3);
  const got = new Map<string, Record<string, { name: string; quest?: string; reward: string }>>();
  for (const f of files) {
    const raw = JSON.parse(readFileSync(f, 'utf8'));
    const items = Array.isArray(raw) ? raw : (raw.items ?? raw.outputs ?? []);
    for (const it of items.flat()) if (it?.id) got.set(it.id, it);
  }
  const bad: string[] = [];
  const out: Record<string, Record<string, { name: string; quest?: string; reward: string }>> = { ko: {}, en: {}, zh: {}, ja: {} };
  const names = new Map<string, string>();
  for (const c of all) {
    const it = got.get(c.id);
    if (!it) {
      bad.push(`${c.id}: missing`);
      continue;
    }
    const fx = effects(c);
    for (const lang of ['ko', 'en', 'zh', 'ja']) {
      const t = it[lang];
      if (!t?.name || !t.reward) {
        bad.push(`${c.id} ${lang}: empty`);
        continue;
      }
      const all = `${t.name} ${t.quest ?? ''} ${t.reward}`;
      if (BANNED.test(all)) bad.push(`${c.id} ${lang}: banned word`);
      // every number of the effect lines must be in the text
      const nums = (lang === 'ko' ? fx.ko : fx.en).join(' ').match(/\d+(\.\d+)?/g) ?? [];
      for (const n of nums) if (!all.includes(n)) bad.push(`${c.id} ${lang}: number ${n} lost`);
      if (fx.quest && !t.quest) bad.push(`${c.id} ${lang}: quest text missing`);
      out[lang][c.id] = { name: t.name.trim(), ...(t.quest ? { quest: t.quest.trim() } : {}), reward: t.reward.trim() };
    }
    const k = it.ko?.name?.trim();
    if (k) {
      if (names.has(k)) bad.push(`${c.id}: name "${k}" also on ${names.get(k)}`);
      names.set(k, c.id);
    }
  }
  console.log(`cards ${all.length}, texts ${got.size}, problems ${bad.length}`);
  for (const b of bad.slice(0, 60)) console.log('  ' + b);
  if (process.argv.includes('--write') || !bad.length) {
    mkdirSync('src/data/aug-text', { recursive: true });
    for (const lang of Object.keys(out)) writeFileSync(`src/data/aug-text/${lang}.json`, JSON.stringify(out[lang], null, 0).replace(/\},"/g, '},\n"'));
    console.log('written src/data/aug-text/*.json');
  }
}

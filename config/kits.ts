// 2026-11-01: the skills of the 24 generals of the two new kingdoms (조선, 일본; 이순신 keeps his own in BALANCE.skills);
// 2026-11-14: the 24 new generals of every kingdom too.
// One data-driven engine (sim.ts kitFire) instead of a case per general; the numbers live here, the text is built from them.
//   fx      the shared effects of config/weapons.ts (area / line / chain / multi / exec / burn / slow / knock / brk / aura) on the
//           densest group in his range (timed) or on the target of every n-th attack
//   cloud   a lingering cloud on the road: damage over time + slow for sec seconds (그 안의 적)
//   rain    a marked circle; `warn` s later `pulses` barrages, `gap` s apart
//   mine    a mine planted ahead of the front enemy on the road; goes off on contact (trigger tiles) or after `fuse` s
//   volley  `n` enemies (the strongest in range) each take the fx (a line through them)
//   bolts   `n` enemies (the strongest in range) each take the fx (strikes from the sky)
//   smoke   a smoke bomb: a stun and 받는 피해 증가 in a circle
//   decoy   a decoy: a circle of enemies stops and takes more damage
//   cycle   every cast the next fx of the list, round and round
// `base` = the multiplier of his own normal hits (the tuning knob: scripts/dummy-tiers.ts keeps each one within +-15% of the tier average).
import type { Fx } from './weapons';
import { KT } from './k';

export type KitKind = 'fx' | 'cloud' | 'rain' | 'mine' | 'volley' | 'bolts' | 'smoke' | 'decoy' | 'cycle';

export interface Kit {
  id: string;
  skill: string; // the skill's name
  trig: { t?: number; n?: number }; // t = every t seconds, n = every n-th attack
  base: number;
  kind: KitKind;
  fx?: Fx;
  cycle?: Fx[];
  cloud?: { r: number; sec: number; dps: number; slow: number };
  rain?: { r: number; warn: number; pulses: number; gap: number; mult: number };
  mine?: { max: number; r: number; fuse: number; trigger: number; mult: number };
  n?: number;
  smoke?: { r: number; sec: number; vuln: number; vsec: number };
  decoy?: { r: number; sec: number; vuln: number; vsec: number };
  look: string; // what you see
}

const e = (id: string, skill: string, trig: Kit['trig'], kind: KitKind, base: number, rest: Partial<Kit>, look: string): Kit => ({ id, skill, trig, kind, base, look, ...rest });

export const KITS: Kit[] = [
  // ---------------- 조선
  e('yiseonggye', '대우전 관통', { t: 7 }, 'fx', 1.18, { fx: { line: { len: 6, w: 0.4, mult: 5 }, brk: { pct: 0.15, sec: 3 } } }, 'one huge arrow shot in a straight line through the whole road, a white streak'),
  e('gwonyul', '행주 독전', { t: 10 }, 'fx', 0.39, { fx: { area: { r: 1.3, mult: 1.5 }, aura: { haste: 0.15, sec: 4 } } }, 'a war-drum shockwave, allies glow with a faint red banner'),
  e('gwakjaeu', '홍의 기만', { t: 11 }, 'decoy', 2.66, { decoy: { r: 1.3, sec: 1.5, vuln: 0.15, vsec: 4 } }, 'a red-robed decoy appears on the road, enemies around it stop'),
  e('gimsimin', '현자총통 일제', { n: 4 }, 'fx', 1.35, { fx: { line: { len: 5, w: 0.5, mult: 1.5 }, knock: { tiles: 0.3 } } }, 'a cannon blast down the road, smoke and a short knockback'),
  e('yieokgi', '수군 연환사', { n: 5 }, 'fx', 1.38, { fx: { chain: { n: 3, jump: 1.5, mult: 0.5, decay: 0.85 }, slow: { pct: 0.2, sec: 1.5 } } }, 'arrows leaping from enemy to enemy'),
  e('byeonijung', '화차 일제사', { t: 10 }, 'rain', 1.22, { rain: { r: 1.4, warn: 1, pulses: 5, gap: 0.3, mult: 0.35 } }, 'a red circle on the ground, then a rain of fire arrows from the 화차'),
  e('gimdeokryeong', '비호 철퇴', { n: 4 }, 'fx', 0.73, { fx: { multi: { hits: 2, mult: 0.6 }, knock: { tiles: 0.4 } } }, 'two heavy iron-mace blows, the enemy is knocked back'),
  e('jeongun', '정충보국', { t: 8 }, 'fx', 0.69, { fx: { area: { r: 1.2, mult: 0.9 }, brk: { pct: 0.15, sec: 3, r: 1.2 } } }, 'a loyal sword sweep, a red ring cracks the enemies guard'),
  e('samyeong', '선장 호법', { n: 5 }, 'fx', 1.11, { fx: { line: { len: 3, w: 0.5, mult: 1.1 }, slow: { pct: 0.25, sec: 1.5 } } }, 'a monk staff thrust, a gold ring slows the enemy'),
  e('jeonggiryong', '상주 돌격', { t: 7 }, 'fx', 2.12, { fx: { line: { len: 4, w: 0.5, mult: 3 }, knock: { tiles: 0.3 } } }, 'a cavalry charge down the road, dust and sparks'),
  e('ryuseongnyong', '징비 책략', { t: 10 }, 'fx', 3.65, { fx: { aura: { haste: 0.12, sec: 5 }, brk: { pct: 0.1, sec: 4, r: 2.5 } } }, 'a scroll unrolls over the field, a calm blue ring'),
  e('ijangson', '비격진천뢰', { t: 8 }, 'mine', 2.33, { mine: { max: 2, r: 1.2, fuse: 3, trigger: 0.5, mult: 2.5 } }, 'a round iron bomb sits on the road and bursts into fire and iron shards'),
  // ---------------- 일본
  e('nobunaga', '철포 3단 사격', { t: 6 }, 'volley', 0.306, { n: 8, fx: { line: { len: 6, w: 0.5, mult: 1.476 } } }, 'three matchlock volleys in a row, white gun smoke and long tracer lines'),
  e('kenshin', '비사문천의 낙뢰', { t: 8 }, 'bolts', 0.836, { n: 3, fx: { chain: { n: 2, jump: 1.5, mult: 1.32, decay: 0.8 } } }, 'three bolts from the sky, each jumping on to two more enemies'),
  e('shingen', '풍림화산', { t: 5 }, 'cycle', 1.29, {
    cycle: [
      { aura: { haste: 0.15, sec: 4 } }, // 風
      { aura: { atk: 0.15, sec: 4 } }, // 林
      { area: { r: 1.2, mult: 1.2 }, burn: { sec: 3, dps: 0.3 } }, // 火
      { slow: { pct: 0.5, sec: 1.5, r: 2 } }, // 山
    ],
  }, 'a banner of four colors: wind, forest, fire, mountain, one after the other'),
  e('tadakatsu', '톤보키리 일섬', { t: 7 }, 'fx', 0.89, { fx: { line: { len: 3.5, w: 0.45, mult: 4.5 }, exec: { below: 0.1 } } }, 'one clean spear flash, a thin white line'),
  e('yukimura', '십문자 돌파', { n: 4 }, 'fx', 0.56, { fx: { line: { len: 4, w: 0.5, mult: 1.3 }, area: { r: 1.3, mult: 0.7 } } }, 'a cross-shaped thrust, red sparks'),
  e('motonari', '삼시의 가르침', { t: 9 }, 'bolts', 2.06, { n: 3, fx: { multi: { hits: 1, mult: 1.6 }, brk: { pct: 0.12, sec: 4 } } }, 'three arrows fly together and none breaks'),
  e('ieyasu', '인내의 맹주', { t: 12 }, 'fx', 2.97, { fx: { aura: { atk: 0.15, sec: 6 }, slow: { pct: 0.25, sec: 3, r: 2.5 } } }, 'a gold fan banner, a heavy calm ring that slows the field'),
  e('hanzo', '닌자 연막', { t: 10 }, 'smoke', 0.8, { smoke: { r: 1.0, sec: 0.8, vuln: 0.2, vsec: 3 } }, 'a smoke bomb bursts, shuriken glints inside the cloud'),
  e('masakage', '적비 돌격', { t: 8 }, 'fx', 2.25, { fx: { line: { len: 3.5, w: 0.5, mult: 2.2 } } }, 'a red-armored cavalry charge, a crimson streak'),
  e('naomasa', '적귀 일섬', { n: 4 }, 'fx', 1.6, { fx: { area: { r: 1, mult: 0.9 }, brk: { pct: 0.12, sec: 3 } } }, 'a red demon slash, the guard breaks'),
  e('magoichi', '철포대 일제사격', { n: 5 }, 'fx', 1.63, { fx: { line: { len: 6, w: 0.35, mult: 1.1 } } }, 'a matchlock volley, thin piercing tracer lines'),
  e('katsuie', '병할', { n: 4 }, 'fx', 1.03, { fx: { area: { r: 1, mult: 0.9 }, knock: { tiles: 0.5 }, brk: { pct: 0.12, sec: 3, r: 1 } } }, 'a jar-smashing spear blow, a shock ring'),
  e('kansuke', '안개 독운', { t: 9 }, 'cloud', 2.35, { cloud: { r: 1.3, sec: 4, dps: 0.4, slow: 0.25 } }, 'a green mist rolls onto the road and lingers, enemies inside stagger'),

  // ---------------- 2026-11-14: the 24 new generals of every kingdom (base: scripts/kits-calibrate.ts)
  e('dengai', '음평 강하', { t: 9 }, 'rain', 1.44, { rain: { r: 1.4, warn: 1, pulses: 4, gap: 0.35, mult: 0.6 } }, 'a marked circle on the road, then soldiers drop from the cliffs in waves'),
  e('lukang', '서릉 방진', { t: 8 }, 'bolts', 2.22, { n: 3, fx: { area: { r: 1, mult: 0.6 }, slow: { pct: 0.25, sec: 1.5 } } }, 'three heavy crossbow bolts from the walls, each bursting in a ring'),
  e('gwanggaeto', '개마무사 돌격', { t: 7 }, 'fx', 1.531, { fx: { line: { len: 5, w: 0.6, mult: 3.429 }, knock: { tiles: 0.4 }, brk: { pct: 0.15, sec: 3 } } }, 'armored horsemen thunder down the road, a wide golden streak'),
  e('zhonghui', '검각 우회', { t: 9 }, 'volley', 0.45, { n: 4, fx: { multi: { hits: 1, mult: 1.5 } } }, 'four sword strikes leap from enemy to enemy along the pass'),
  e('caopi', '기사 연사', { n: 4 }, 'fx', 1.53, { fx: { multi: { hits: 3, mult: 0.5 }, slow: { pct: 0.2, sec: 1.5 } } }, 'three quick arrows from horseback'),
  e('yuejin', '선등 돌격', { t: 7 }, 'fx', 1.43, { fx: { line: { len: 4, w: 0.5, mult: 2.5 }, knock: { tiles: 0.4 } } }, 'a vanguard charge, dust and a short knockback'),
  e('dingfeng', '설중 단병', { n: 4 }, 'fx', 0.48, { fx: { multi: { hits: 2, mult: 0.7 }, exec: { below: 0.1 } } }, 'two short-blade slashes in a flurry of snow'),
  e('xusheng', '의성 위장', { t: 11 }, 'decoy', 1.31, { decoy: { r: 1.3, sec: 1.5, vuln: 0.15, vsec: 4 } }, 'a fake wall rises on the road, enemies stop in front of it'),
  e('yuanshu', '옥새의 위세', { t: 10 }, 'fx', 0.43, { fx: { area: { r: 1.3, mult: 1.2 }, aura: { atk: 0.12, sec: 4 } } }, 'the imperial seal glows gold, a ring of light over the field'),
  e('diaochan', '폐월', { t: 10 }, 'smoke', 0.57, { smoke: { r: 1.1, sec: 0.8, vuln: 0.2, vsec: 3 } }, 'a veil of moonlit petals, the enemies inside stand still'),
  e('liubiao', '단기입형주', { t: 8 }, 'fx', 1.44, { fx: { line: { len: 4, w: 0.5, mult: 2.2 }, brk: { pct: 0.12, sec: 3 } } }, 'a lone rider charges, a pale blue streak'),
  e('huatuo', '마비산', { t: 9 }, 'cloud', 1.6, { cloud: { r: 1.3, sec: 4, dps: 0.35, slow: 0.3 } }, 'a herbal haze settles on the road, enemies inside slow and sway'),
  e('euljimundeok', '살수 수공', { t: 10 }, 'fx', 4.5, { fx: { area: { r: 1.6, mult: 1.4 }, slow: { pct: 0.4, sec: 2 } } }, 'a flood bursts over the road, a wide blue wave'),
  e('gangamchan', '귀주 협공', { t: 8 }, 'bolts', 1.24, { n: 3, fx: { line: { len: 3, w: 0.5, mult: 1.4 } } }, 'three cavalry strikes from both sides, crossing streaks'),
  e('xushu', '팔문금쇄 간파', { t: 9 }, 'fx', 3.06, { fx: { area: { r: 1.3, mult: 1 }, brk: { pct: 0.15, sec: 3, r: 1.3 } } }, 'the eight-gate formation breaks apart, a cracked ring'),
  e('wangping', '무당비군', { n: 5 }, 'fx', 1.24, { fx: { line: { len: 3, w: 0.5, mult: 1.2 }, slow: { pct: 0.2, sec: 1.5 } } }, 'a disciplined spear line pushes forward'),
  e('huangyueying', '연노', { n: 4 }, 'fx', 1.97, { fx: { multi: { hits: 3, mult: 0.4 } } }, 'a repeating crossbow clatters, three bolts in a row'),
  e('guanping', '부자 협공', { n: 4 }, 'fx', 1.82, { fx: { area: { r: 1, mult: 0.9 }, knock: { tiles: 0.4 } } }, 'a sweeping blade blow beside his father, a green arc'),
  e('chengpu', '철척사모', { n: 5 }, 'fx', 1.14, { fx: { line: { len: 3.5, w: 0.5, mult: 1.1 }, burn: { sec: 3, dps: 0.3 } } }, 'a snake spear thrust trailing fire'),
  e('gyebaek', '황산벌 결사', { n: 4 }, 'fx', 0.59, { fx: { multi: { hits: 2, mult: 0.6 }, brk: { pct: 0.12, sec: 3 } } }, 'two desperate sword blows, a red crack'),
  e('toshiie', '창의 마타자', { n: 4 }, 'fx', 1.08, { fx: { line: { len: 3.5, w: 0.5, mult: 1.1 }, area: { r: 0.9, mult: 0.6 } } }, 'a long spear thrust ending in a burst'),
  e('masamune', '기마 철포', { t: 7 }, 'volley', 1.96, { n: 4, fx: { line: { len: 5, w: 0.4, mult: 1.2 } } }, 'mounted gunners fire on the move, tracer lines'),
  e('musashi', '이천일류', { n: 3 }, 'fx', 0.55, { fx: { multi: { hits: 2, mult: 0.6 }, exec: { below: 0.08 } } }, 'two swords cross in one clean flash'),
  e('mitsuhide', '혼노지 화공', { t: 9 }, 'fx', 1.13, { fx: { area: { r: 1.3, mult: 1 }, burn: { sec: 4, dps: 0.35 } } }, 'a temple fire bursts, flames linger'),
];

export const KIT = new Map(KITS.map((k) => [k.id, k]));

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n2 = (v: number) => String(Math.round(v * 100) / 100);

/** What the effect pieces do, in words with the numbers (en / ko). */
function fxText(fx: Fx): { en: string; ko: string } {
  const en: string[] = [];
  const ko: string[] = [];
  const add = (a: string, b: string) => (en.push(a), ko.push(b));
  if (fx.area) add(`blast radius ${fx.area.r} x${n2(fx.area.mult)}`, KT`반경 ${fx.area.r}칸 ${n2(fx.area.mult)}배 범위 피해`);
  if (fx.line) add(`piercing line ${fx.line.len} tiles x${n2(fx.line.mult)}`, KT`일직선 ${fx.line.len}칸 관통 ${n2(fx.line.mult)}배 피해`);
  if (fx.chain) add(`chain ${fx.chain.n} jumps x${n2(fx.chain.mult)}`, KT`${fx.chain.n}번 튀는 연쇄 ${n2(fx.chain.mult)}배 피해`);
  if (fx.multi) add(`${fx.multi.hits} hit(s) x${n2(fx.multi.mult)}`, KT`${fx.multi.hits}번 ${n2(fx.multi.mult)}배 타격`);
  if (fx.burn) add(`burn ${fx.burn.sec}s`, KT`${fx.burn.sec}초 화상`);
  if (fx.exec) add(`execute below ${pct(fx.exec.below)} (not bosses)`, KT`체력 ${pct(fx.exec.below)} 이하 처치 (보스 제외)`);
  if (fx.slow) add(`slow ${pct(fx.slow.pct)} ${fx.slow.sec}s`, KT`${pct(fx.slow.pct)} 감속 ${fx.slow.sec}초`);
  if (fx.knock) add(`knockback ${fx.knock.tiles}`, KT`${fx.knock.tiles}칸 밀어냄`);
  if (fx.brk) add(`+${pct(fx.brk.pct)} damage taken ${fx.brk.sec}s`, KT`받는 피해 증가 +${pct(fx.brk.pct)} (${fx.brk.sec}초)`);
  if (fx.aura) add(`zone allies ${fx.aura.haste ? 'attack speed' : 'attack'} +${pct((fx.aura.haste ?? fx.aura.atk)!)} ${fx.aura.sec}s`, KT`같은 구역 아군 ${fx.aura.haste ? '공격 속도' : '공격력'} +${pct((fx.aura.haste ?? fx.aura.atk)!)} (${fx.aura.sec}초)`);
  return { en: en.join(', '), ko: ko.join(', ') };
}

/** The skill text of a kit (the doc's English line, the tooltip's Korean line). */
export function kitText(k: Kit): { en: string; ko: string } {
  const when = k.trig.t ? { en: `active ${k.trig.t}s`, ko: KT`${k.trig.t}초마다` } : { en: `proc: every ${k.trig.n} hits`, ko: KT`${k.trig.n}번째 공격마다` };
  const head = (en: string, ko: string) => ({ en: `${k.skill} (${when.en}): ${en}`, ko: `${k.skill} (${when.ko}): ${ko}` });
  const f = k.fx ? fxText(k.fx) : { en: '', ko: '' };
  switch (k.kind) {
    case 'fx':
      return head(`${f.en} on the densest group in range`, `${f.ko}`);
    case 'cloud': {
      const c = k.cloud!;
      return head(`a lingering cloud on the densest group (radius ${c.r}) for ${c.sec}s: ${pct(c.dps)} of his attack per second and slow ${pct(c.slow)}`, KT`적이 몰린 길에 독 안개가 ${c.sec}초 남음 (반경 ${c.r}칸): 초당 공격력의 ${pct(c.dps)} 피해 + ${pct(c.slow)} 감속`);
    }
    case 'rain': {
      const r = k.rain!;
      return head(`marks a circle (radius ${r.r}); ${r.warn}s later ${r.pulses} barrages of x${n2(r.mult)}`, KT`반경 ${r.r}칸을 표시하고 ${r.warn}초 뒤 ${r.pulses}연속 화살비 (매번 ${n2(r.mult)}배)`);
    }
    case 'mine': {
      const m = k.mine!;
      return head(`plants a mine ahead of the front enemy (up to ${m.max}); it goes off on contact or after ${m.fuse}s: radius ${m.r}, x${n2(m.mult)}`, KT`맨 앞 적 앞 길에 진천뢰를 묻음 (최대 ${m.max}개): 닿거나 ${m.fuse}초 뒤 폭발, 반경 ${m.r}칸 ${n2(m.mult)}배 피해`);
    }
    case 'volley':
      return head(`${k.n} strongest enemies in range each take: ${f.en}`, KT`사거리 안 가장 강한 적 ${k.n}명에게 각각: ${f.ko}`);
    case 'bolts':
      return head(`${k.n} strikes on the strongest enemies in range, each: ${f.en}`, KT`사거리 안 가장 강한 적 ${k.n}명에게 각각 낙뢰: ${f.ko}`);
    case 'smoke': {
      const s = k.smoke!;
      return head(`smoke bomb (radius ${s.r}): stun ${s.sec}s (bosses 30%), +${pct(s.vuln)} damage taken ${s.vsec}s`, KT`연막탄 (반경 ${s.r}칸): ${s.sec}초 기절 (보스는 30%) + 받는 피해 증가 +${pct(s.vuln)} (${s.vsec}초)`);
    }
    case 'decoy': {
      const d = k.decoy!;
      return head(`a decoy: enemies within ${d.r} stop for ${d.sec}s (bosses 30%) and take +${pct(d.vuln)} damage for ${d.vsec}s`, KT`미끼를 세움: 반경 ${d.r}칸 적이 ${d.sec}초 멈춤 (보스는 30%) + 받는 피해 증가 +${pct(d.vuln)} (${d.vsec}초)`);
    }
    case 'cycle': {
      const parts = (k.cycle ?? []).map((x) => fxText(x));
      const names = ['風', '林', '火', '山'];
      return head(`each cast the next of four: ${parts.map((p, i) => `${names[i]} ${p.en}`).join(' / ')}`, KT`쏠 때마다 네 가지가 차례로: ${parts.map((p, i) => `${names[i]} ${p.ko}`).join(' / ')}`);
    }
  }
}

// 무기 각성 (2026-10-30): every rare / legend / ancient general's exclusive weapon and awakened skill
// (docs/weapons.md, docs/awakening-skills.md). The sim reads AWAKEN (sim.ts awakenFire); the chances and the attack
// bonus are in BALANCE.awaken. scripts/awaken-dps.ts measured and tuned the numbers; scripts/awaken-docs.ts writes the docs.
//
// Skill effects (shared mechanics; X = his own normal hit, counters and the like as usual):
//   area  {r, mult}            every enemy within r tiles of the target takes mult x X
//   line  {len, w, mult}       pierce: every enemy within w of the line from him through the target, to len tiles past it
//   chain {n, jump, mult, decay} the target, then n more jumps to the nearest new enemy within jump (x decay each)
//   multi {hits, mult}         that many extra hits on the target, mult x X each
//   exec  {below}              enemies hit by the skill under below of their max HP fall at once (never bosses)
//   burn  {sec, dps}           enemies hit burn for sec s, dps x X per second
//   slow  {pct, sec, r?}       enemies hit (or within r of the target) move pct slower for sec s
//   knock {tiles}              enemies hit are pushed back along the road
//   brk   {pct, sec, r?}       armor break: enemies hit (or within r) take pct more damage from everyone
//   aura  {atk?|haste?, sec}   his allied generals on the same field part attack harder / faster for sec s
// Trigger: n = every n-th attack, t = every t seconds (on the densest group in his range).

export type Fx = {
  area?: { r: number; mult: number };
  line?: { len: number; w: number; mult: number };
  chain?: { n: number; jump: number; mult: number; decay: number };
  multi?: { hits: number; mult: number };
  exec?: { below: number };
  burn?: { sec: number; dps: number };
  slow?: { pct: number; sec: number; r?: number };
  knock?: { tiles: number };
  brk?: { pct: number; sec: number; r?: number };
  aura?: { atk?: number; haste?: number; sec: number };
};
export interface Awaken {
  id: string;
  weapon: string;
  hanja?: string;
  made?: boolean; // an invented name (no famous weapon)
  type: string;
  look: string;
  lookEn: string; // for the icon prompt
  skill: string;
  trig: { n?: number; t?: number };
  fx: Fx;
}

export const AWAKEN: Awaken[] = [
  // ---------------- 고대 (ancient)
  { id: 'caocao', weapon: '의천검', hanja: '倚天劍', type: '장검', look: '검푸른 곧은 칼날에 금빛 용 무늬, 붉은 술 달린 금장 손잡이', lookEn: 'straight jian sword, dark steel-blue blade with gold dragon inlay, gold hilt with a red tassel', skill: '패도 호령', trig: { t: 9 }, fx: { area: { r: 1.2, mult: 0.6 }, aura: { atk: 0.1, sec: 2.5 } } },
  { id: 'guanyu', weapon: '청룡언월도', hanja: '青龍偃月刀', type: '언월도', look: '초승달 모양 큰 칼날에 푸른 용 머리 장식, 녹색 술, 긴 붉은 자루', lookEn: 'guandao glaive, huge crescent blade with a blue-green dragon head at the base, green tassel, long red-lacquered shaft', skill: '청룡 언월참', trig: { n: 5 }, fx: { line: { len: 4, w: 0.6, mult: 1.4 }, knock: { tiles: 0.5 } } },
  { id: 'lubu', weapon: '방천화극', hanja: '方天畫戟', type: '화극', look: '창끝 양옆에 초승달 날 두 개, 붉은 술, 금장 자루', lookEn: 'fangtian halberd, spear tip flanked by two crescent blades, red tassel, gold-banded shaft', skill: '무쌍 난무', trig: { n: 6 }, fx: { multi: { hits: 4, mult: 0.95 }, brk: { pct: 0.15, sec: 3 } } },
  { id: 'xiangyu', weapon: '패왕극', hanja: '霸王戟', made: true, type: '극', look: '검붉은 넓은 창날과 갈고리 날, 검은 쇠 자루에 금띠', lookEn: 'massive ji halberd, broad dark-crimson blade with a hook blade, black iron shaft with gold bands', skill: '패왕 진각', trig: { t: 7 }, fx: { area: { r: 1.8, mult: 0.4 }, knock: { tiles: 0.4 } } },
  { id: 'zhouyu', weapon: '적염궁', hanja: '赤炎弓', made: true, type: '활', look: '붉게 옻칠한 활대에 불꽃 무늬 금장, 주황 시위', lookEn: 'recurve bow, red-lacquered limbs with gold flame engravings, orange string', skill: '적벽 화공', trig: { n: 4 }, fx: { area: { r: 1.3, mult: 0.4 }, burn: { sec: 4, dps: 0.1 } } },
  { id: 'zhugeliang', weapon: '우선', hanja: '羽扇', type: '깃털 부채', look: '긴 타원형으로 가지런히 모은 흰 학 깃털 부채, 대나무 손잡이에 팔괘 옥 장식', lookEn: 'oval fan of neatly layered white crane feathers, bamboo handle with a jade bagua charm', skill: '칠성 뇌전', trig: { t: 6 }, fx: { chain: { n: 5, jump: 1.8, mult: 0.5, decay: 0.85 } } },
  { id: 'yisunsin', weapon: '쌍룡검', hanja: '雙龍劍', type: '장검', look: '곧고 긴 칼날에 쌍룡 새김, 붉은 칼집에 은 장식', lookEn: 'long straight Korean sword with twin dragons engraved on the blade, red scabbard with silver fittings', skill: '필사즉생', trig: { n: 5 }, fx: { line: { len: 5, w: 0.5, mult: 2.9 }, slow: { pct: 0.25, sec: 1.5 } } },
  // ---------------- 전설 (legend)
  { id: 'liubei', weapon: '쌍고검', hanja: '雙股劍', type: '쌍검', look: '한 칼집에 드는 한 쌍의 곧은 검, 녹색 술과 금장 코등이', lookEn: 'pair of matching straight swords crossed, green tassels, gold crossguards', skill: '인덕의 쌍검', trig: { n: 6 }, fx: { multi: { hits: 2, mult: 0.25 }, aura: { atk: 0.1, sec: 2 } } },
  { id: 'zhangliao', weapon: '요래극', hanja: '遼來戟', made: true, type: '극', look: '은빛 극 날에 남색 술, 검은 자루', lookEn: 'silver ji halberd with a navy-blue tassel, black shaft', skill: '합비 돌격', trig: { n: 5 }, fx: { area: { r: 1, mult: 0.7 }, knock: { tiles: 0.5 } } },
  { id: 'zhangfei', weapon: '장팔사모', hanja: '丈八蛇矛', type: '사모', look: '뱀처럼 굽이치는 긴 창날, 검은 자루, 붉은 술', lookEn: 'serpent spear, long wavy snake-shaped blade, black shaft, red tassel', skill: '장판교 대갈', trig: { n: 6 }, fx: { area: { r: 1.6, mult: 0.8 }, slow: { pct: 0.3, sec: 2 } } },
  { id: 'sunce', weapon: '패왕궁', hanja: '霸王弓', made: true, type: '활', look: '붉고 금빛 도는 큰 활, 양 끝에 호랑이 머리 장식', lookEn: 'large red-and-gold war bow with tiger-head tips', skill: '소패왕 연사', trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.3 }, exec: { below: 0.1 } } },
  { id: 'zhaoyun', weapon: '애각창', hanja: '涯角槍', type: '창', look: '가늘고 긴 은빛 창날, 흰 술, 흰 자루에 은 고리', lookEn: 'slender spear, long silver blade, white tassel, white shaft with silver rings', skill: '칠진칠출', trig: { n: 5 }, fx: { chain: { n: 6, jump: 1.8, mult: 0.3, decay: 0.9 } } },
  { id: 'machao', weapon: '호두금창', hanja: '虎頭金槍', made: true, type: '창', look: '호랑이 머리 모양 금빛 창 받침, 은빛 창날, 흰 술', lookEn: 'spear with a golden tiger-head socket, silver blade, white tassel', skill: '서량 철기', trig: { n: 6 }, fx: { line: { len: 3.5, w: 0.5, mult: 0.4 }, brk: { pct: 0.15, sec: 3 } } },
  { id: 'simayi', weapon: '낭고선', hanja: '狼顧扇', made: true, type: '깃털 부채', look: '들쭉날쭉 삐죽한 검은 깃털 부채, 보랏빛 늑대 눈 보석', lookEn: 'fan of jagged, spiky black feathers with a glowing purple wolf-eye gem', skill: '낭고의 계략', trig: { t: 8 }, fx: { area: { r: 1.5, mult: 0.4 }, chain: { n: 3, jump: 1.6, mult: 0.3, decay: 0.85 } } },
  { id: 'luxun', weapon: '연화선', hanja: '燃火扇', made: true, type: '쇠부채', look: '반원으로 펼친 붉은 접이 쇠부채, 살 끝마다 불꽃 무늬', lookEn: 'red iron folding war fan opened into a half circle, each rib tipped with flame patterns', skill: '이릉 화련', trig: { n: 5 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.3, decay: 0.85 }, burn: { sec: 3, dps: 0.1 } } },
  { id: 'jiangwei', weapon: '담천창', hanja: '膽天槍', made: true, type: '창', look: '매화 무늬 창날, 청록 자루, 금 고리', lookEn: 'spear with a plum-blossom engraved blade, teal shaft, gold rings', skill: '담대한 일격', trig: { t: 7 }, fx: { line: { len: 4, w: 0.5, mult: 4.1 }, exec: { below: 0.12 } } },
  { id: 'sunquan', weapon: '자전검', hanja: '紫電劍', type: '검', look: '보랏빛 번개 무늬 칼날, 금장 손잡이, 붉은 술', lookEn: 'straight sword with a purple lightning-patterned blade, gold hilt, red tassel', skill: '강동 군령', trig: { t: 10 }, fx: { aura: { atk: 0.17, sec: 5 }, brk: { pct: 0.12, sec: 4, r: 1.5 } } },
  { id: 'jiaxu', weapon: '독룡비도', hanja: '毒龍飛刀', made: true, type: '비도', look: '녹색 독이 번진 짧은 쌍비도, 뱀 비늘 손잡이', lookEn: 'pair of short throwing knives dripping green poison, snake-scale grips', skill: '독룡 비도', trig: { n: 5 }, fx: { burn: { sec: 5, dps: 0.85 }, brk: { pct: 0.15, sec: 4, r: 1.2 } } },
  // ---------------- 영웅 (rare)
  { id: 'xiahoudun', weapon: '독안대도', hanja: '獨眼大刀', made: true, type: '대도', look: '넓은 외날 대도, 검은 칼등, 칼코에 외눈 문양', lookEn: 'broad single-edged dao, black spine, a one-eye emblem on the guard', skill: '발시담정', trig: { n: 5 }, fx: { area: { r: 1, mult: 0.5 }, exec: { below: 0.15 } } },
  { id: 'xuchu', weapon: '호치철퇴', hanja: '虎痴鐵槌', made: true, type: '철퇴', look: '쇠사슬 달린 둥근 가시 철퇴, 호랑이 줄무늬', lookEn: 'spiked iron mace ball on a chain, tiger-stripe painted', skill: '호치 강타', trig: { n: 4 }, fx: { multi: { hits: 2, mult: 0.45 }, knock: { tiles: 0.4 } } },
  { id: 'weiyan', weapon: '반골도', hanja: '反骨刀', made: true, type: '대도', look: '붉은 결 무늬 굽은 대도, 뼈 모양 손잡이', lookEn: 'curved heavy saber with red grain patterns, bone-shaped grip', skill: '반골 난도', trig: { t: 6 }, fx: { multi: { hits: 3, mult: 0.6 }, brk: { pct: 0.15, sec: 3 } } },
  { id: 'ganning', weapon: '금령쌍극', hanja: '金鈴雙戟', made: true, type: '쌍극', look: '짧은 쌍극에 금방울, 비단 띠', lookEn: 'pair of short ji halberds hung with small golden bells and silk ribbons', skill: '금령 습격', trig: { n: 5 }, fx: { chain: { n: 3, jump: 1.5, mult: 0.3, decay: 0.85 }, knock: { tiles: 0.3 } } },
  { id: 'dianwei', weapon: '쌍철극', hanja: '雙鐵戟', type: '쌍극', look: '무겁고 검은 쇠 쌍극, 굵은 손잡이', lookEn: 'pair of heavy black iron halberds with thick grips', skill: '악래 쌍격', trig: { n: 5 }, fx: { multi: { hits: 2, mult: 0.7 }, area: { r: 0.9, mult: 0.7 } } },
  { id: 'zhanghe', weapon: '교룡창', hanja: '蛟龍槍', made: true, type: '창', look: '물결 모양 날, 남색 자루, 비늘 무늬', lookEn: 'spear with a wave-shaped blade, navy shaft with scale pattern', skill: '교룡 관통', trig: { n: 4 }, fx: { line: { len: 3, w: 0.45, mult: 1.2 } } },
  { id: 'xuhuang', weapon: '개산대부', hanja: '開山大斧', made: true, type: '큰 도끼', look: '반달 모양 큰 도끼날, 쇠띠 두른 나무 자루', lookEn: 'great half-moon battle axe, wooden haft bound with iron bands', skill: '개산 일격', trig: { n: 4 }, fx: { area: { r: 1.2, mult: 0.5 }, brk: { pct: 0.15, sec: 3 } } },
  { id: 'xiahouyuan', weapon: '질풍궁', hanja: '疾風弓', made: true, type: '활', look: '날렵한 짧은 활, 하늘색 깃털 장식', lookEn: 'short sleek bow decorated with sky-blue feathers', skill: '질풍 삼연사', trig: { t: 4 }, fx: { multi: { hits: 3, mult: 0.7 } } },
  { id: 'huangzhong', weapon: '철태궁', hanja: '鐵胎弓', type: '활', look: '쇠심을 박은 두꺼운 활, 검은 활대에 금줄', lookEn: 'thick iron-cored bow, black limbs with gold string wraps', skill: '백보천양 관통', trig: { n: 5 }, fx: { line: { len: 5, w: 0.4, mult: 0.8 }, exec: { below: 0.1 } } },
  { id: 'taishici', weapon: '신사궁', hanja: '神射弓', made: true, type: '활', look: '긴 활대에 붉은 비단 감김, 신궁 문양', lookEn: 'long bow wrapped with red silk, divine-archer emblem', skill: '신사 연환', trig: { n: 4 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.7, decay: 0.85 }, slow: { pct: 0.2, sec: 1.5 } } },
  { id: 'yanliang', weapon: '하북참마도', hanja: '河北斬馬刀', made: true, type: '참마도', look: '긴 자루의 넓은 칼날, 황금 술', lookEn: 'zhanmadao, broad long blade on a long handle, golden tassel', skill: '하북 참수', trig: { t: 6 }, fx: { multi: { hits: 2, mult: 1.7 }, exec: { below: 0.15 } } },
  { id: 'gongsunzan', weapon: '쌍두철모', hanja: '雙頭鐵矛', type: '양날 창', look: '양 끝에 창날이 달린 쇠창, 흰 말갈기 술', lookEn: 'double-headed iron spear with blades at both ends, white horsehair tassels', skill: '백마 돌격', trig: { t: 7 }, fx: { line: { len: 4, w: 0.5, mult: 5.4 }, knock: { tiles: 0.4 } } },
  { id: 'sunjian', weapon: '고정도', hanja: '古錠刀', type: '도', look: '고풍스러운 곧은 도, 청동빛 칼날, 붉은 두건 매듭', lookEn: 'ancient straight dao with a bronze-toned blade, red headscarf knot on the hilt', skill: '강동 맹호', trig: { t: 8 }, fx: { area: { r: 1.5, mult: 0.7 }, burn: { sec: 3, dps: 0.2 } } },
  { id: 'lumeng', weapon: '괄목서검', hanja: '刮目書劍', made: true, type: '검', look: '책 문양 칼집의 곧은 검, 흰 술', lookEn: 'straight sword in a scabbard decorated like a book cover, white tassel', skill: '괄목상대', trig: { t: 7 }, fx: { area: { r: 1.6, mult: 0.3 }, line: { len: 4, w: 0.45, mult: 0.3 } } },
  { id: 'lusu', weapon: '합종선', hanja: '合縱扇', made: true, type: '비단 부채', look: '보름달처럼 완전히 둥근 흰 비단 부채, 강동 강줄기 그림', lookEn: 'perfectly round white silk moon fan painted with rivers, short straight handle', skill: '합종의 계', trig: { t: 8 }, fx: { brk: { pct: 0.12, sec: 5, r: 2.5 } } },
  { id: 'guojia', weapon: '귀책선', hanja: '鬼策扇', made: true, type: '깃털 부채', look: '버들잎처럼 길쭉한 푸르스름한 깃털 몇 장을 모은 부채, 해골 옥 장식', lookEn: 'fan of a few long leaf-shaped pale blue feathers, small jade skull charm', skill: '귀책', trig: { t: 6 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.2, decay: 0.85 }, slow: { pct: 0.1, sec: 1 } } },
  { id: 'pangde', weapon: '결사참도', hanja: '決死斬刀', made: true, type: '대도', look: '묵직한 대도, 관 문양 칼등, 검은 술', lookEn: 'heavy dao with a coffin emblem on the spine, black tassel', skill: '결사 난도', trig: { t: 6 }, fx: { multi: { hits: 3, mult: 1 }, knock: { tiles: 0.3 } } },
  { id: 'caoren', weapon: '팔문철창', hanja: '八門鐵槍', made: true, type: '창', look: '짧고 굵은 창, 팔각 쇠 방패 손잡이', lookEn: 'short thick spear with an octagonal iron shield guard', skill: '팔문 철벽', trig: { n: 4 }, fx: { area: { r: 1, mult: 0.7 }, knock: { tiles: 0.3 }, slow: { pct: 0.3, sec: 1.5 } } },
  { id: 'xunyu', weapon: '왕좌서권', hanja: '王佐書卷', made: true, type: '두루마리', look: '금 축의 두루마리, 붉은 끈', lookEn: 'scroll with golden rollers and a red cord', skill: '왕좌의 재', trig: { t: 10 }, fx: { aura: { haste: 0.14, sec: 5 } } },
  { id: 'pangtong', weapon: '연환쇄', hanja: '連環鎖', made: true, type: '쇠사슬', look: '고리가 이어진 쇠사슬, 끝에 갈고리', lookEn: 'linked iron chain ending in a hook', skill: '연환계', trig: { t: 7 }, fx: { chain: { n: 5, jump: 2, mult: 0.4, decay: 0.85 }, burn: { sec: 3, dps: 0.1 } } },
  { id: 'madai', weapon: '진창도', hanja: '陳倉刀', made: true, type: '도', look: '휘어진 서량 도, 녹색 술', lookEn: 'curved western-frontier saber, green tassel', skill: '진창 참격', trig: { n: 5 }, fx: { chain: { n: 3, jump: 1.5, mult: 0.3, decay: 0.85 }, exec: { below: 0.12 } } },
  { id: 'yanyan', weapon: '파군궁', hanja: '巴郡弓', made: true, type: '활', look: '오래 쓴 노장의 활, 흰 수염 같은 술', lookEn: 'old veteran longbow with a long white beard-like tassel', skill: '노익장 장궁', trig: { t: 6 }, fx: { line: { len: 6, w: 0.45, mult: 0.6 }, slow: { pct: 0.2, sec: 2 } } },
  { id: 'fazheng', weapon: '촉중묵필', hanja: '蜀中墨筆', made: true, type: '큰 붓', look: '먹 묻은 큰 붓, 옥 붓대', lookEn: 'large calligraphy brush dripping ink, jade handle', skill: '촉중 묵화', trig: { t: 8 }, fx: { area: { r: 1.8, mult: 0.7 }, slow: { pct: 0.15, sec: 1.5 } } },
  { id: 'zhoutai', weapon: '상흔도', hanja: '傷痕刀', made: true, type: '도', look: '이 빠진 투박한 도, 붉은 붕대 감은 손잡이', lookEn: 'chipped rugged dao, grip wrapped in red bandages', skill: '불굴의 상흔', trig: { n: 5 }, fx: { multi: { hits: 2, mult: 0.25 }, knock: { tiles: 0.5 }, brk: { pct: 0.15, sec: 3, r: 1 } } },
  { id: 'huanggai', weapon: '철편', hanja: '鐵鞭', type: '철편', look: '마디가 진 쇠막대 채찍, 끝이 불그스름하게 달아오름', lookEn: 'segmented iron rod whip, its tip glowing red-hot', skill: '고육 화편', trig: { n: 4 }, fx: { burn: { sec: 5, dps: 0.25 }, slow: { pct: 0.25, sec: 2 } } },
  { id: 'lingtong', weapon: '복수창', hanja: '復讐槍', made: true, type: '창', look: '검붉은 창날, 검은 상장 술', lookEn: 'spear with a dark-red blade and a black mourning tassel', skill: '복수의 창', trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.45 }, slow: { pct: 0.2, sec: 1 } } },
  { id: 'sunshangxiang', weapon: '비연궁', hanja: '飛燕弓', made: true, type: '활', look: '제비 날개 모양 붉은 활, 금방울', lookEn: 'red bow shaped like swallow wings, small golden bells', skill: '비연 연사', trig: { n: 5 }, fx: { chain: { n: 4, jump: 1.6, mult: 0.4, decay: 0.9 }, area: { r: 0.8, mult: 0.3 } } },
  { id: 'huaxiong', weapon: '사수관대도', hanja: '汜水關大刀', made: true, type: '대도', look: '거대한 넓은 칼날, 서량 문양, 검은 털 술', lookEn: 'giant broad dao with frontier engravings and a black fur tassel', skill: '사수관 대참', trig: { t: 6 }, fx: { area: { r: 1.2, mult: 0.7 }, exec: { below: 0.12 } } },
  { id: 'gaoshun', weapon: '함진장창', hanja: '陷陣長槍', made: true, type: '장창', look: '아주 긴 창, 검은 자루, 붉은 깃발', lookEn: 'very long pike, black shaft, small red banner', skill: '함진 돌파', trig: { n: 5 }, fx: { line: { len: 3, w: 0.45, mult: 1 }, area: { r: 0.9, mult: 0.7 } } },
  { id: 'zhangxiu', weapon: '북지철창', hanja: '北地鐵槍', made: true, type: '창', look: '서리 무늬 쇠 창날, 회색 털 술', lookEn: 'iron spear with frost patterns, grey fur tassel', skill: '완성 기습', trig: { n: 4 }, fx: { burn: { sec: 4, dps: 0.45 }, exec: { below: 0.15 } } },
  { id: 'wenchou', weapon: '하북철창', hanja: '河北鐵槍', made: true, type: '창', look: '굵은 쇠창, 금빛 띠', lookEn: 'thick iron spear with golden bands', skill: '하북 연격', trig: { t: 6 }, fx: { multi: { hits: 2, mult: 0.75 }, area: { r: 1, mult: 0.8 } } },
  { id: 'mateng', weapon: '서량철극', hanja: '西涼鐵戟', made: true, type: '극', look: '서량 문양 은빛 극', lookEn: 'silver ji halberd with western-frontier engravings', skill: '서량 연타', trig: { t: 5 }, fx: { multi: { hits: 3, mult: 1.25 }, slow: { pct: 0.25, sec: 1.5 } } },
  { id: 'zhangren', weapon: '낙봉궁', hanja: '落鳳弓', made: true, type: '활', look: '봉황 깃 무늬 검은 활', lookEn: 'black bow engraved with phoenix-feather patterns', skill: '낙봉파 저격', trig: { t: 7 }, fx: { line: { len: 5, w: 0.4, mult: 0.7 }, brk: { pct: 0.15, sec: 3 } } },
  { id: 'huangzu', weapon: '강하철노', hanja: '江夏鐵弩', made: true, type: '쇠뇌', look: '무거운 쇠뇌, 강물 무늬', lookEn: 'heavy iron crossbow with river-wave engravings', skill: '강하 화노', trig: { n: 4 }, fx: { multi: { hits: 2, mult: 0.3 }, burn: { sec: 3, dps: 0.1 } } },
  { id: 'chengong', weapon: '충간선', hanja: '忠諫扇', made: true, type: '파초선', look: '네모에 가까운 넓은 파초 잎 부채, 대나무 손잡이에 붉은 매듭', lookEn: 'square-ish broad palm-leaf fan, bamboo handle with a red knot', skill: '충간의 화계', trig: { t: 8 }, fx: { burn: { sec: 4, dps: 0.6 }, brk: { pct: 0.15, sec: 4, r: 1.5 } } },
  // ---------------- 2026-11-01: 조선 and 일본 (awakening chances in BALANCE.awaken.chance: a peer's of the same tier and category)
  { id: 'nobunaga', weapon: '다네가시마', hanja: '種子島', type: '화승총', look: '검은 총신에 금 상감, 붉은 끈 달린 긴 화승총', lookEn: 'long matchlock arquebus, black barrel with gold inlay, red cord', skill: '철포 일제', trig: { n: 5 }, fx: { line: { len: 6, w: 0.4, mult: 1 }, multi: { hits: 2, mult: 0.5 } } },
  { id: 'kenshin', weapon: '산초모', hanja: '山鳥毛', type: '태도', look: '가늘고 긴 곡도, 은빛 칼날에 비사문천 문양, 흰 손잡이 끈', lookEn: 'long curved tachi, silver blade with a Bishamon crest, white hilt wrap', skill: '비사문 강림', trig: { t: 7 }, fx: { chain: { n: 4, jump: 1.7, mult: 0.6, decay: 0.85 }, slow: { pct: 0.2, sec: 1.5 }, knock: { tiles: 0.3 } } },
  { id: 'yiseonggye', weapon: '대우전', hanja: '大羽箭', type: '활', look: '굵고 긴 화살을 메긴 큰 각궁, 흰 깃과 푸른 줄', lookEn: 'great composite bow with one thick long arrow, white fletching and blue string', skill: '백보 신궁', trig: { n: 5 }, fx: { line: { len: 6, w: 0.35, mult: 1.2 }, exec: { below: 0.1 }, brk: { pct: 0.12, sec: 3 } } },
  { id: 'gwonyul', weapon: '독전검', hanja: '督戰劍', made: true, type: '검', look: '붉은 술 달린 곧은 장검, 칼집에 북 문양', lookEn: 'straight long sword with a red tassel, a drum crest on the scabbard', skill: '행주 대첩', trig: { t: 8 }, fx: { area: { r: 1.4, mult: 0.7 }, knock: { tiles: 0.4 }, aura: { haste: 0.1, sec: 4 } } },
  { id: 'gwakjaeu', weapon: '천강홍의장군기', hanja: '天降紅衣將軍旗', type: '군기', look: '붉은 비단 깃발에 흰 글씨, 긴 대나무 깃대', lookEn: 'crimson silk war banner with white lettering on a long bamboo pole', skill: '홍의 둔갑', trig: { t: 9 }, fx: { brk: { pct: 0.15, sec: 4, r: 2 }, slow: { pct: 0.2, sec: 2, r: 2 } } },
  { id: 'shingen', weapon: '군배', hanja: '軍配', type: '군배부채', look: '검붉은 철제 군배 부채, 금빛 태양과 달 문양', lookEn: 'dark-red iron war fan, golden sun and moon emblem', skill: '풍림화산 극의', trig: { t: 7 }, fx: { area: { r: 1.4, mult: 0.5 }, aura: { atk: 0.12, sec: 5 }, burn: { sec: 3, dps: 0.2 } } },
  { id: 'tadakatsu', weapon: '톤보키리', hanja: '蜻蛉切', type: '창', look: '잠자리가 앉아도 갈라지는 가는 은빛 창날, 검은 자루', lookEn: 'slender silver spear blade, black shaft, a dragonfly motif', skill: '무상의 일섬', trig: { n: 5 }, fx: { line: { len: 4, w: 0.45, mult: 1.6 }, exec: { below: 0.12 }, knock: { tiles: 0.3 } } },
  { id: 'yukimura', weapon: '십문자창', hanja: '十文字槍', type: '창', look: '십자 모양 곁날이 달린 붉은 창, 육문전 문양', lookEn: 'red spear with cross-shaped side blades, six-coin crest', skill: '일본 제일의 병', trig: { t: 7 }, fx: { line: { len: 4.5, w: 0.5, mult: 2.5 }, area: { r: 1, mult: 0.4 }, multi: { hits: 2, mult: 0.4 } } },
  { id: 'motonari', weapon: '삼시', hanja: '三矢', made: true, type: '활', look: '화살 세 대를 묶은 활과 하나로 묶은 붉은 끈', lookEn: 'a bow tied with three arrows bundled by a red cord', skill: '삼시 결속', trig: { t: 8 }, fx: { multi: { hits: 3, mult: 0.7 }, brk: { pct: 0.12, sec: 4 }, burn: { sec: 3, dps: 0.12 } } },
  { id: 'ieyasu', weapon: '금선 마표', hanja: '金扇馬標', type: '부채', look: '금빛 접부채, 접힌 살마다 아오이 문양', lookEn: 'gold folding fan with hollyhock crests on every rib', skill: '참고 기다려', trig: { t: 10 }, fx: { aura: { atk: 0.15, sec: 5 }, brk: { pct: 0.12, sec: 5, r: 2 }, slow: { pct: 0.2, sec: 2, r: 2 } } },
  { id: 'gimsimin', weapon: '현자총통', hanja: '玄字銃筒', type: '총통', look: '굵은 청동 포신, 불씨 구멍과 현자 새김', lookEn: 'thick bronze cannon barrel, touch hole, engraved with the character 玄', skill: '진주 대첩', trig: { n: 5 }, fx: { area: { r: 1, mult: 0.8 }, line: { len: 4, w: 0.5, mult: 0.6 }, knock: { tiles: 0.3 } } },
  { id: 'yieokgi', weapon: '각궁', hanja: '角弓', type: '활', look: '소뿔과 힘줄로 만든 짧고 휜 합성궁, 붉은 칠', lookEn: 'short recurved composite horn bow, red lacquer', skill: '수군 일제사', trig: { t: 5 }, fx: { multi: { hits: 3, mult: 0.55 }, slow: { pct: 0.2, sec: 1.5 }, brk: { pct: 0.1, sec: 3 } } },
  { id: 'byeonijung', weapon: '화차', hanja: '火車', type: '화차', look: '바퀴 달린 수레에 화살구멍 마흔 개', lookEn: 'a wheeled cart with forty arrow holes', skill: '신기전 난사', trig: { t: 7 }, fx: { area: { r: 1.3, mult: 0.4 }, burn: { sec: 3, dps: 0.15 }, slow: { pct: 0.2, sec: 1.5 } } },
  { id: 'gimdeokryeong', weapon: '쌍철퇴', hanja: '雙鐵槌', made: true, type: '철퇴', look: '굵은 쇠사슬에 달린 가시 철퇴 두 개', lookEn: 'a pair of spiked iron maces on thick chains', skill: '비호 난타', trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.5 }, knock: { tiles: 0.3 }, slow: { pct: 0.2, sec: 1.5 } } },
  { id: 'jeongun', weapon: '정충검', hanja: '貞忠劍', made: true, type: '검', look: '곧고 두꺼운 칼날, 칼등에 충(忠) 새김', lookEn: 'straight thick blade engraved with the character 忠', skill: '부산포 돌격', trig: { t: 7 }, fx: { area: { r: 1.2, mult: 0.6 }, chain: { n: 3, jump: 1.5, mult: 0.3, decay: 0.85 }, brk: { pct: 0.12, sec: 3 } } },
  { id: 'samyeong', weapon: '선장', hanja: '禪杖', made: true, type: '선장', look: '끝에 고리가 달린 쇠 지팡이, 황동 고리', lookEn: 'iron monk staff with brass rings at the head', skill: '호법 일타', trig: { n: 5 }, fx: { area: { r: 1.1, mult: 0.6 }, slow: { pct: 0.3, sec: 1.5 }, burn: { sec: 3, dps: 0.12 } } },
  { id: 'jeonggiryong', weapon: '환도', hanja: '還刀', type: '도', look: '허리에 차는 외날 곡도, 검은 칼집', lookEn: 'single-edged slightly curved Joseon sword, black scabbard', skill: '상주 기습', trig: { t: 6 }, fx: { line: { len: 3.5, w: 0.45, mult: 1.8 }, exec: { below: 0.12 }, slow: { pct: 0.2, sec: 1.5 } } },
  { id: 'ryuseongnyong', weapon: '징비록', hanja: '懲毖錄', type: '두루마리', look: '실로 엮은 고서와 붓, 푸른 표지', lookEn: 'a thread-bound old book with a brush, blue cover', skill: '징비', trig: { t: 9 }, fx: { aura: { haste: 0.14, sec: 5 }, slow: { pct: 0.15, sec: 2, r: 2 } } },
  { id: 'ijangson', weapon: '비격진천뢰', hanja: '飛擊震天雷', type: '폭탄', look: '쇠로 만든 둥근 포탄, 심지와 쇠조각이 든 속', lookEn: 'round iron bomb with a fuse, packed with iron shards', skill: '진천뢰 연쇄', trig: { t: 7 }, fx: { area: { r: 1.6, mult: 0.9 }, burn: { sec: 3, dps: 0.12 }, knock: { tiles: 0.3 } } },
  { id: 'hanzo', weapon: '닌자도', hanja: '忍者刀', made: true, type: '도', look: '짧고 곧은 흑색 칼, 사슬이 달린 칼집', lookEn: 'short straight black blade, chain on the scabbard', skill: '이가 비술', trig: { n: 4 }, fx: { multi: { hits: 3, mult: 0.4 }, slow: { pct: 0.25, sec: 1.5 }, brk: { pct: 0.12, sec: 3 } } },
  { id: 'masakage', weapon: '적비창', hanja: '赤備槍', made: true, type: '창', look: '붉게 칠한 창과 붉은 술', lookEn: 'red-lacquered spear with a red tassel', skill: '적비 질주', trig: { t: 6 }, fx: { line: { len: 4, w: 0.5, mult: 1.6 }, knock: { tiles: 0.3 }, brk: { pct: 0.12, sec: 3 } } },
  { id: 'naomasa', weapon: '적귀창', hanja: '赤鬼槍', made: true, type: '창', look: '도깨비 얼굴이 새겨진 붉은 창날', lookEn: 'spear with a red demon face on the blade', skill: '적귀의 분노', trig: { n: 4 }, fx: { area: { r: 1, mult: 0.6 }, multi: { hits: 2, mult: 0.5 }, brk: { pct: 0.12, sec: 3 } } },
  { id: 'magoichi', weapon: '야타가라스 철포', hanja: '八咫烏鐵砲', made: true, type: '화승총', look: '검은 까마귀 문양을 새긴 긴 총', lookEn: 'long matchlock engraved with a black crow', skill: '철포대 난사', trig: { t: 5 }, fx: { multi: { hits: 3, mult: 0.6 }, exec: { below: 0.1 }, knock: { tiles: 0.2 } } },
  { id: 'katsuie', weapon: '병할창', hanja: '甁割槍', made: true, type: '창', look: '굵고 짧은 쇠창, 날 밑에 깨진 항아리 문양', lookEn: 'thick short iron spear with a broken jar crest', skill: '병할 일격', trig: { n: 4 }, fx: { area: { r: 1.2, mult: 0.7 }, knock: { tiles: 0.4 }, brk: { pct: 0.15, sec: 3, r: 1.2 } } },
  { id: 'kansuke', weapon: '딱따구리 병법서', hanja: '啄木鳥兵法', made: true, type: '두루마리', look: '구멍이 숭숭 뚫린 두루마리와 먹물 붓', lookEn: 'a scroll pecked full of holes, with an ink brush', skill: '키츠츠키', trig: { t: 8 }, fx: { chain: { n: 4, jump: 1.8, mult: 0.4, decay: 0.85 }, brk: { pct: 0.12, sec: 4 } } },
];

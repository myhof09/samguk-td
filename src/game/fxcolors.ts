// Effect colors (no Phaser: the fx recipe generator scripts/fx-recipes.ts reads them too): every general's own
// color, the soldiers' category colors and the element colors of the skills.

import type { Category } from '../../config/balance';
import { KIT } from '../../config/kits';

/** Every general's effect color (all different). */
export const FX_COLOR: Record<string, number> = {
  caocao: 0xffc83a,
  guanyu: 0x37e070,
  lubu: 0xff2e2e,
  xiangyu: 0xff6a3d, // crimson-gold
  zhouyu: 0xff7a1a,
  zhugeliang: 0x3cd2ff,
  yisunsin: 0xc8a070, // dirt / gunpowder
  yiseonggye: 0xf4f1e6,
  gwonyul: 0xd9503a,
  gwakjaeu: 0xe8352e,
  gimsimin: 0xb08a50,
  yieokgi: 0x4aa0d8,
  byeonijung: 0xff8a2a,
  gimdeokryeong: 0x9a9aa6,
  jeongun: 0xd04a4a,
  samyeong: 0xe0c060,
  jeonggiryong: 0xe0b070,
  ryuseongnyong: 0x6a8ed8,
  ijangson: 0xff6a20,
  nobunaga: 0xe8e8f0,
  kenshin: 0x9ad0ff,
  shingen: 0xe05a30,
  tadakatsu: 0xdfe6ee,
  yukimura: 0xd0352f,
  motonari: 0x8ad07a,
  ieyasu: 0xe8c040,
  hanzo: 0x7a6aa8,
  masakage: 0xc8302a,
  naomasa: 0xa82828,
  magoichi: 0x4a4a52,
  katsuie: 0xb87a40,
  kansuke: 0x7ad060,
  dengai: 0x9a8a5a,
  lukang: 0x5ab0c8,
  gwanggaeto: 0xe0a020,
  zhonghui: 0x8a90b8,
  caopi: 0x6a7ad8,
  yuejin: 0xc89a4a,
  dingfeng: 0xd8e8f0,
  xusheng: 0x7a9a6a,
  yuanshu: 0xf0d878,
  diaochan: 0xf08ab8,
  liubiao: 0x8ab0d0,
  huatuo: 0x9ad890,
  euljimundeok: 0x3a8ad8,
  gangamchan: 0xc0a0e0,
  xushu: 0xa0b8a0,
  wangping: 0x5a6a5a,
  huangyueying: 0xd8a060,
  guanping: 0x58c080,
  chengpu: 0xd87a3a,
  gyebaek: 0xb04a3a,
  toshiie: 0xe0c8a0,
  masamune: 0x3a3a6a,
  musashi: 0xc8c8b0,
  mitsuhide: 0x8a6ab0,
  liubei: 0xffa8cc,
  zhangliao: 0x3d7dff,
  zhangfei: 0x9a5cff,
  sunce: 0xffb02e,
  zhaoyun: 0xe8f4ff,
  machao: 0xffe36a,
  simayi: 0xc04dff,
  luxun: 0xff4a20,
  xiahoudun: 0xff2050,
  xuchu: 0xd98a3a,
  weiyan: 0xc01828,
  ganning: 0xffd84a,
  dianwei: 0xff8a1a,
  zhanghe: 0x40ff80,
  xuhuang: 0xdde6ff,
  xiahouyuan: 0x4aa8ff,
  huangzhong: 0xfff0a0,
  taishici: 0xc884ff,
  yanliang: 0xffa040,
  gongsunzan: 0xffffff,
  sunjian: 0xff8020,
  lumeng: 0xfff2b0,
  lusu: 0xffd040,
  guojia: 0x80ffb0,
  // 2026-10-27
  jiangwei: 0x5aa0ff,
  sunquan: 0xb070ff,
  jiaxu: 0x9adf3a,
  pangde: 0xf0f0e0,
  caoren: 0xa0a8b8,
  xunyu: 0xffe08a,
  pangtong: 0xc0b090,
  madai: 0xffb070,
  yanyan: 0x70c0ff,
  fazheng: 0xd070ff,
  zhoutai: 0xff6060,
  huanggai: 0xff8030,
  lingtong: 0x60e0a0,
  sunshangxiang: 0xff80c0,
  huaxiong: 0xe03030,
  gaoshun: 0x9090a0,
  zhangxiu: 0xd8e8ff,
  wenchou: 0xffc070,
  mateng: 0xe8d070,
  zhangren: 0x606890,
  huangzu: 0x8fb070,
  chengong: 0xa060e0,
};

/** Soldiers' basic attack colors: sword orange, spear green, cavalry red, bow blue, strategist purple. */
export const CAT_FX: Record<Category, number> = {
  sword: 0xff9a2e,
  spear: 0x4adf5a,
  cavalry: 0xff4040,
  bow: 0x4a90ff,
  strategist: 0xb060ff,
};

/** One color per element, the same everywhere (outline, glow, skill name): fire red-orange, lightning blue-white,
 *  poison green, ice cyan, ink (strategy) gold on black smoke. */
export const ELEMENT_COLOR = { fire: 0xff6a2a, lightning: 0xcfe8ff, poison: 0x5ad84a, ice: 0x6fe3ff, ink: 0xe0b84a } as const;
export type Element = keyof typeof ELEMENT_COLOR;
export const ELEMENT_OF: Record<string, Element> = {
  zhouyu: 'fire', luxun: 'fire', chengpu: 'fire', mitsuhide: 'fire', huanggai: 'fire', yisunsin: 'fire', byeonijung: 'fire', ijangson: 'fire', nobunaga: 'fire', shingen: 'fire',
  kenshin: 'lightning', xuhuang: 'lightning', jiangwei: 'lightning',
  kansuke: 'poison', jiaxu: 'poison', huatuo: 'poison',
  yanyan: 'ice', zhanghe: 'ice', euljimundeok: 'ice',
  zhugeliang: 'ink', simayi: 'ink', xushu: 'ink', fazheng: 'ink', pangtong: 'ink', guojia: 'ink', chengong: 'ink', sunquan: 'ink',
};
export const KIT_ELEMENT: Record<string, Element> = { cloud: 'poison', bolts: 'lightning', mine: 'fire', rain: 'fire' };
export const SKILL_SUFFIX = /_(charge|hit|boom|\d)$/;

/** The element color of a skill (by general id; else by the kit's kind; strategists are ink); undefined = no element. */
export function elementColor(id: string, cat?: Category): number | undefined {
  const base = id.replace(SKILL_SUFFIX, '');
  const el = ELEMENT_OF[base] ?? KIT_ELEMENT[KIT.get(base)?.kind ?? ''] ?? (cat === 'strategist' ? 'ink' : undefined);
  return el ? ELEMENT_COLOR[el] : undefined;
}

// 증강 개인: one icon per block, from art that already exists (the HUD kit's icons, the bow category glyph); no new art.
// config/augment.ts gives each block an `icon` id; blocks without their own art share the bow glyph, tinted by element /
// kind in CSS (src/style.css, the 증강 개인 block). Phase 2 may replace this map.
import { CATEGORY_ICON } from './unitcard';
import { AUG_BLOCK, type AugRarity } from '../../config/augment';

/** icon id -> HUD kit icon (src/assets/ui/gpt2/icon_<name>.webp, a CSS variable --kit-icon_<name>). */
const KIT: Record<string, string> = {
  atk: 'damage',
  critdmg: 'damage',
  crit: 'kill',
  boss: 'kill',
  last: 'kill',
  execute: 'kill',
  speed: 'wave',
  opener: 'wave',
  final: 'upgrade',
  elite: 'upgrade',
  arrows: 'draw',
  castle: 'castle',
  clean: 'castle',
  counter: 'castle',
  quest: 'merge',
  dice: 'coin',
  trap: 'barracks',
  curse: 'lock',
};
const ELEM: Record<string, string> = { fire: 'fire', frost: 'frost', poison: 'poison', bolt: 'bolt' };

/** The icon of an icon id (HTML, a square box). */
export function augIcon(icon: string): string {
  const kit = KIT[icon];
  if (kit) return `<i class="augi kit" data-k="${icon}" style="--ai:var(--kit-icon_${kit})"></i>`;
  return `<i class="augi bow${ELEM[icon] ? ` el-${ELEM[icon]}` : ''}" data-k="${icon}">${CATEGORY_ICON.bow}</i>`;
}

/** The icon of a block id. */
export const blockIcon = (id: string): string => augIcon(AUG_BLOCK[id]?.icon ?? 'atk');

export const RARITY_CLASS: Record<AugRarity, string> = { silver: 'r-silver', gold: 'r-gold', prism: 'r-prism' };

/**
 * The icon of a card's main block (the card panel, the HUD's picked list): the user's approved art,
 * art/ui/aug/icons/<blockId>_<256|128>.webp (white silhouettes), drawn as a CSS mask so the rarity colours it
 * (src/style.css: .augi.art). A block without art falls back to the icon id's kit / bow icon.
 */
const ART = import.meta.glob('../../art/ui/aug/icons/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export function cardIcon(blockId: string, size: 256 | 128 = 256): string {
  const url = ART[`../../art/ui/aug/icons/${blockId}_${size}.webp`];
  if (url) return `<i class="augi art" data-k="${blockId}" style="--ai:url('${url}')"></i>`;
  return blockIcon(blockId);
}

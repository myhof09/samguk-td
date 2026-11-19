// 신화 art (art/mythic: Codex, codex_batch.py sheet, from the current portraits and field sprites): the mythic
// portraits (src/assets/portraits/mythic/<id>.webp) and field sprites (art/sprites/mythic/<id>.png, the same canvas and
// feet line as the general's own sprite). Until a picture is there the general's own one stands in.
const PORTRAITS = import.meta.glob('../assets/portraits/mythic/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SPRITES = import.meta.glob('../../art/sprites/mythic/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const by = (m: Record<string, string>, ext: string) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.slice(k.lastIndexOf('/') + 1, -ext.length), v]));
export const MYTH_PORTRAIT: Record<string, string> = by(PORTRAITS, '.webp');
export const MYTH_SPRITE: Record<string, string> = by(SPRITES, '.png');

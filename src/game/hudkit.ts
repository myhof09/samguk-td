// The user's GPT HUD kit (art/ref/gpt-ui2/: panel_frame, btn_primary / btn_normal / btn_disabled, card_frame,
// portrait_frame, icon_*): every file that exists becomes a CSS variable `--kit-<name>` and a class `kit-<name>` on
// <html>; the HUD styles (src/style.css, "HUD kit") then use it (9-slice border-image for frames and buttons, the
// icons in front of the buttons). Missing files: the CSS imitation (dark lacquer, a thin gold border, gold corners).
// Light WebP copies (art/ui/build_gpt_ui.py -> src/assets/ui/gpt2/) are used when present, else the raw PNGs.
const WEBP = import.meta.glob('../assets/ui/gpt2/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const RAW = import.meta.glob('../../art/ref/gpt-ui2/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const kitUrl = (name: string) =>
  Object.entries(WEBP).find(([p]) => p.endsWith(`/${name}.webp`))?.[1] ?? Object.entries(RAW).find(([p]) => p.endsWith(`/${name}.png`))?.[1];

export const KIT_FILES = ['panel_frame', 'btn_primary', 'btn_normal', 'btn_disabled', 'card_frame', 'portrait_frame'];
export const KIT_ICONS = ['draw', 'merge', 'upgrade', 'lock', 'sell', 'barracks', 'coin', 'castle', 'kill', 'damage', 'wave', 'menu', 'fullscreen', 'exit'];

export function mountHudKit() {
  const root = document.documentElement;
  for (const name of [...KIT_FILES, ...KIT_ICONS.map((i) => `icon_${i}`)]) {
    const url = kitUrl(name);
    if (!url) continue;
    root.style.setProperty(`--kit-${name}`, `url("${url}")`);
    root.classList.add(`kit-${name}`);
  }
}

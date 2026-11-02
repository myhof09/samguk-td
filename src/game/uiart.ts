// The user's GPT title / menu art: the light WebP copies (src/assets/ui/gpt/, art/ui/build_gpt_ui.py) or, missing those,
// the raw PNGs in art/ref/gpt-ui/. undefined when neither exists (the caller draws its own).
import { GLOBAL } from '../edition';
import { lang } from '../i18n';

const WEBP = import.meta.glob('../assets/ui/gpt/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const RAW = import.meta.glob('../../art/ref/gpt-ui/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const find = (urls: Record<string, string>, file: string) => Object.entries(urls).find(([p]) => p.endsWith(`/${file}`))?.[1];

/** The title logo of this language: the global edition's English logo (logo_en: "THREE KINGDOMS / RANDOM DEFENSE") for
 *  every language but Korean, when the file exists. */
export const logoFile = (): string => (GLOBAL && lang !== 'ko' && uiArtUrl('logo_en.png') ? 'logo_en.png' : 'logo.png');

/** `file` = e.g. 'logo.png', 'icon_settings.png'. */
export function uiArtUrl(file: string): string | undefined {
  return find(WEBP, file.replace(/\.png$/, '.webp')) ?? find(RAW, file);
}

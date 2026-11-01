// The CJK fonts of the global edition: Noto Sans SC / JP (OFL), subset to the characters the translations use
// (art/fonts/subset_global.py). Loaded only for 简体中文 / 日本語 - 한국어 and English use the system fonts as before.
import zh from '../assets/fonts-global/zh.woff2?url';
import ja from '../assets/fonts-global/ja.woff2?url';

const FILES: Record<string, string> = { zh, ja };

export async function loadFonts(lang: string) {
  const url = FILES[lang];
  if (!url) return;
  const style = document.createElement('style');
  // the page's UI font stack gets it first (style.css 'global edition' block); Latin letters and digits come from it too
  style.textContent = `@font-face { font-family: 'SamgukCJK'; src: url('${url}') format('woff2'); font-weight: 100 900; font-display: swap; }
html[lang] body, html[lang] button, html[lang] input, html[lang] select, html[lang] textarea { font-family: 'SamgukCJK', 'Malgun Gothic', 'Apple SD Gothic Neo', system-ui, sans-serif; }
html[lang] { --font-ui: 'SamgukCJK', 'Malgun Gothic', 'Apple SD Gothic Neo', system-ui, sans-serif; --font-title: 'SamgukCJK', 'Malgun Gothic', system-ui, sans-serif; }`;
  document.head.append(style);
  try {
    await Promise.race([document.fonts.load("16px 'SamgukCJK'"), new Promise((r) => setTimeout(r, 4000))]); // (a slow font never blocks the game)
  } catch {
    /* the system CJK font is used */
  }
}

// i18n for the global edition only. Korean is the source: every user-facing string in the code is its own key
// (t('시작'), tt`${n}라운드`), and src/i18n/lang/<lang>.json maps those Korean keys to the translation ({0} {1} = the
// ${} values of a tt template, in order). web / onestore: GLOBAL is false, t() returns its argument and the language
// files are never imported (dead code in those bundles). The language is fixed for the page's life: choosing another
// saves it and reloads (module-level constants are built once), so every string is looked up in one catalog.
// the build constant (vite.config.ts define): the language files are dead code - and out of the bundle - unless it is true
declare const __GLOBAL__: boolean | undefined;
const GLOBAL = typeof __GLOBAL__ !== 'undefined' && __GLOBAL__;
import { RENDERED } from '../../config/k';
import { isHtml, mapHtml } from './segment';

export type Lang = 'en' | 'ko' | 'zh' | 'ja';
/** Each language in its own language (the menu). */
export const LANGS: { id: Lang; name: string; htmlLang: string }[] = [
  { id: 'en', name: 'English', htmlLang: 'en' },
  { id: 'ko', name: '한국어', htmlLang: 'ko' },
  { id: 'zh', name: '简体中文', htmlLang: 'zh-CN' },
  { id: 'ja', name: '日本語', htmlLang: 'ja' },
];
const KEY = 'samguk-lang';

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && LANGS.some((l) => l.id === saved)) return saved as Lang;
  } catch {
    /* storage blocked: browser language */
  }
  // the page's default language (the PLiCy loader opens ?lang=ja); a language chosen in 설정 wins above
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked && LANGS.some((l) => l.id === asked)) return asked as Lang;
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const p = (tag ?? '').toLowerCase();
    if (p.startsWith('ko')) return 'ko';
    if (p.startsWith('zh')) return 'zh';
    if (p.startsWith('ja')) return 'ja';
    if (p.startsWith('en')) return 'en';
  }
  return 'en';
}

export const lang: Lang = GLOBAL ? detect() : 'ko';
const cat = new Map<string, string>();
/** Patch notes in English (src/data/patchnotes.en.json: date -> the day's lines, in the order of patchnotes.json); the global edition shows them in every language but Korean. */
export let patchNotesEn: Record<string, string[]> | null = null;
if (GLOBAL) {
  document.documentElement.lang = LANGS.find((l) => l.id === lang)!.htmlLang;
  if (lang !== 'ko') {
    const files = import.meta.glob<Record<string, string>>('./lang/*.json', { import: 'default' });
    const load = files[`./lang/${lang}.json`];
    if (load) for (const [k, v] of Object.entries(await load())) cat.set(k, v);
    patchNotesEn = (await import('../data/patchnotes.en.json')).default as Record<string, string[]>;
    // the CJK fonts of that language (subsets, loaded on this language only)
    const { loadFonts } = await import('./fonts');
    await loadFonts(lang);
  }
}

/** Choose a language (the global edition's 설정): saved on this browser, the page reloads in it. */
export function setLang(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* storage blocked */
  }
  location.reload();
}

const fill = (s: string, v: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(v[Number(i)]));

// debugging: localStorage 'samguk-i18n-debug' = 1 collects the Korean texts that had no translation in window.__i18nMissed
const missed: Set<string> | null = GLOBAL && lang !== 'ko' && (() => { try { return localStorage.getItem('samguk-i18n-debug') === '1'; } catch { return false; } })() ? new Set() : null;
if (missed) (window as unknown as { __i18nMissed: Set<string> }).__i18nMissed = missed;
const miss = (s: string) => missed && /[가-힣]/.test(s) && missed.add(s);

const memo = new Map<string, string | undefined>();
/** The catalog entry of a key; an HTML template without its own entry is translated text node by text node. */
function lookup(key: string): string | undefined {
  const hit = cat.get(key);
  if (hit !== undefined || !isHtml(key)) return hit;
  if (!memo.has(key)) {
    let any = false;
    const out = mapHtml(key, (x) => {
      const r = cat.get(x);
      if (r !== undefined) any = true;
      return r;
    });
    memo.set(key, any ? out : undefined);
  }
  return memo.get(key);
}

/** A fixed Korean string. */
export function t(s: string): string {
  if (!GLOBAL) return s;
  const r = lookup(s);
  if (r === undefined) miss(s);
  return r ?? s;
}

/** A Korean template: tt`${n}라운드` (the key has {0} for each ${}). */
export function tt(strs: TemplateStringsArray, ...v: unknown[]): string {
  if (GLOBAL && lang !== 'ko') {
    let key = strs[0];
    for (let i = 1; i < strs.length; i++) key += `{${i - 1}}${strs[i]}`;
    const tr = lookup(key);
    if (tr !== undefined) return fill(tr, v);
    miss(key);
  }
  let o = strs[0];
  for (let i = 1; i < strs.length; i++) o += String(v[i - 1]) + strs[i];
  return o;
}

let patterns: [RegExp, string][] | null = null;
/** A Korean string made elsewhere (the simulation's refusals, the server's messages, data): the exact key, else a
 *  template key that matches it ('같은 등급 3명 필요' <- '같은 등급 {0}명 필요'). */
export function td(s: string): string {
  if (!GLOBAL || lang === 'ko') return s;
  const hit = lookup(s);
  if (hit !== undefined) return hit;
  const r = RENDERED.get(s); // text the config made from a template (config/k.ts)
  if (r) {
    const tr = lookup(r.key);
    if (tr !== undefined) return fill(tr, r.vals.map((x) => (typeof x === 'string' ? td(x) : x)));
  }
  patterns ??= [...cat.keys()]
    .filter((k) => /\{\d+\}/.test(k))
    .map((k) => [new RegExp('^' + k.split(/\{\d+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$'), k] as [RegExp, string]);
  for (const [re, k] of patterns) {
    const m = re.exec(s);
    if (m) return fill(cat.get(k)!, m.slice(1).map(td));
  }
  miss(s);
  return s;
}

/** The 설정 row of the global edition: a drop-down with each language in its own language; `before` may veto the
 *  switch (the in-game window asks first: reloading leaves the game). */
export function langSelect(before: () => Promise<boolean> | boolean = () => true): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.className = 'uisel';
  sel.setAttribute('aria-label', 'Language');
  for (const l of LANGS) sel.append(new Option(l.name, l.id, false, l.id === lang));
  sel.onchange = async () => {
    const next = sel.value as Lang;
    if (await before()) setLang(next);
    else sel.value = lang;
  };
  return sel;
}

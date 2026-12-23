// The editions from one codebase: web (samguk-td.pages.dev: 롤캐 login, the public room list, everything as before),
// onestore (the ONE store app: guest play with records per device, matchmaking instead of the room list, its own Pages
// project / room Worker / Durable Objects) and global (the web edition with the language menu: English, 한국어, 简体中文,
// 日本語; src/i18n). Set at build time: EDITION=onestore|global (scripts/deploy-all.mjs); local dev: `EDITION=global
// npm run dev`. web and onestore stay Korean-only: GLOBAL is a build constant, the language files are not in their bundles.
declare const __EDITION__: string | undefined;

export type Edition = 'web' | 'onestore' | 'global';
export const EDITION: Edition = typeof __EDITION__ !== 'undefined' && (__EDITION__ === 'onestore' || __EDITION__ === 'global') ? __EDITION__ : 'web';
export const ONESTORE = EDITION === 'onestore';
export const GLOBAL = EDITION === 'global';
/** 롤캐 계정 login (Firebase): the web edition only. Its modules are swapped for a stub in the onestore / global builds
 *  (vite.config.ts) and the screens' 롤캐 parts sit behind this constant (scripts/check-bundles.mjs checks the bundles). */
export const LOLCAST_LOGIN: boolean = (typeof __EDITION__ === 'undefined' || __EDITION__ === 'web') && !appPlay();

/** Inside the Google Play app (android/: a WebView on the live web site): its user agent says SamgukTD-Play, the first
 *  page has ?app=play, and the tab remembers it (a reload or an in-site link without the query). Client-only: no
 *  requests. The app hides the other stores, the browser's full-screen / home-screen hints and the 롤캐 popup login
 *  (a WebView cannot open it: the game's own accounts and guest play stay). */
function appPlay(): boolean {
  const g = globalThis as {
    location?: { search: string };
    navigator?: { userAgent: string };
    sessionStorage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  };
  if (!g.location || !g.navigator) return false;
  try {
    if (/SamgukTD-Play/.test(g.navigator.userAgent) || new URLSearchParams(g.location.search).get('app') === 'play') {
      g.sessionStorage?.setItem('samguk-app', 'play');
      return true;
    }
    return g.sessionStorage?.getItem('samguk-app') === 'play';
  } catch {
    return false;
  }
}
export const APP_PLAY = appPlay();

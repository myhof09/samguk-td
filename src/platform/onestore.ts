// The ONE store Web SDK (onestore edition only): a placeholder until the SDK guide arrives. Everything goes through
// here so the game never calls the SDK directly: init at start, the app lifecycle (pause / resume: music and the
// solo game), and optional hooks for in-app purchases and ads (none used yet). On the web edition every call is a
// no-op, so this module costs nothing there.

import { ONESTORE } from '../edition';

export interface StoreProduct {
  id: string;
  name: string;
  price: string;
}

export interface OnestoreSdk {
  ready: boolean;
  /** In-app purchase (not used yet): resolves true when bought. */
  purchase(productId: string): Promise<boolean>;
  products(): Promise<StoreProduct[]>;
  /** A rewarded / interstitial ad (not used yet): resolves true when shown to the end. */
  showAd(kind: 'rewarded' | 'interstitial'): Promise<boolean>;
}

type Lifecycle = 'pause' | 'resume';
const listeners: ((e: Lifecycle) => void)[] = [];

/** Lifecycle events (the app went to the background / came back). */
export const onLifecycle = (f: (e: Lifecycle) => void) => listeners.push(f);

export const sdk: OnestoreSdk = {
  ready: false,
  purchase: async () => false,
  products: async () => [],
  showAd: async () => false,
};

/** Called once at start (src/main.ts). TODO(ONE store SDK guide): load / init the SDK here and set sdk.ready. */
export function initOnestore() {
  if (!ONESTORE) return;
  document.documentElement.classList.add('onestore');
  // the game as a home-screen app (full screen, landscape; iOS opens it without browser bars): public-one/
  const head = (tag: string, attrs: Record<string, string>) => document.head.append(Object.assign(document.createElement(tag), attrs));
  head('link', { rel: 'manifest', href: 'manifest.webmanifest' });
  head('link', { rel: 'apple-touch-icon', href: 'icon-192.png' });
  head('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
  head('meta', { name: 'apple-mobile-web-app-title', content: '삼국지 TD' });
  iosTip();
  // until the SDK's own lifecycle callbacks are wired: the page's visibility (the WebView hides the page in the
  // background)
  // the first tap on a phone: the whole screen (no browser bars) and landscape where the browser allows it. Inside the
  // ONE store app the page already has the whole view: these just fail quietly (iOS Safari has no page fullscreen)
  const first = () => {
    document.removeEventListener('pointerdown', first, true);
    if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
    const lock = () => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {});
    void document.documentElement
      .requestFullscreen?.({ navigationUI: 'hide' })
      .then(lock)
      .catch(() => {});
  };
  document.addEventListener('pointerdown', first, true);
  document.addEventListener('visibilitychange', () => {
    const e: Lifecycle = document.hidden ? 'pause' : 'resume';
    for (const f of listeners) f(e);
  });
}

/** iOS Safari / Chrome cannot make a page full screen in a browser tab: once, a tip to add it to the home screen (it
 *  then opens full screen). Not in the home-screen app itself, not on Android or inside the ONE store app. */
function iosTip() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (!ios || standalone) return;
  try {
    if (localStorage.getItem('samguk-ios-tip')) return;
    localStorage.setItem('samguk-ios-tip', '1');
  } catch {
    return;
  }
  const tip = document.createElement('div');
  tip.className = 'iostip';
  tip.innerHTML = '<span>홈 화면에 추가하면 전체 화면으로 할 수 있어요<br><small>공유 버튼 → 홈 화면에 추가</small></span><button aria-label="닫기">✕</button>';
  const close = () => tip.remove();
  tip.querySelector('button')!.onclick = close;
  setTimeout(close, 12000);
  document.body.append(tip);
}

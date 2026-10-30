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

// The ONE store H5 Game SDK (onestore edition only; onestore-dev.gitbook.io/dev/tools/web-sdk). The SDK itself is
// loaded by index.html as a top-level module script before the game (vite.config.ts, onestore build only) and is
// window.ONEstoreH5; the game never calls it directly - everything goes through here:
//   boot      initializeAsync -> setLoadingProgress (the map assets, src/game/scene.ts) -> startGameAsync (the app then
//             removes its loading screen). info.err (a normal browser) or no SDK at all: a plain web page.
//   identity  info.playerId: the guest records' key (records survive a reinstall; src/game/records-ui.ts myUid)
//   screen    info.safeArea: the HUD's insets (src/game/stage.ts)
//   sound     info.ringerSilent / resume's ringerSilent: no BGM in silent mode; pause / resume: all sound off / on
//   game      pause / resume (src/main.ts): a solo game pauses; a room's game cannot (the others play on): it runs on
//             and catches up after the resume, like a short disconnect
//   exit      the savers run synchronously (the app closes the page within 0.5 s)
//   back key  onBackPressed: the newest open popup / menu / card closes (true); nothing open: false (the app asks)
// No in-app purchases or ads (none in this game yet). The web edition: every call here is a no-op.

import { ONESTORE } from '../edition';

type PauseReason = 'background' | 'ad' | 'payment';
interface InitInfo {
  playerId?: string;
  locale?: string;
  ringerSilent?: boolean;
  safeArea?: { top: number; bottom: number; left: number; right: number };
  err?: string;
}
/** The part of the SDK this game uses (sdk-context: public API v1.1.0). */
interface H5Sdk {
  initializeAsync(): Promise<InitInfo>;
  setLoadingProgress(percentage: number): void;
  startGameAsync(): Promise<InitInfo>;
  on(event: 'pause', fn: (e: { reason: PauseReason }) => void): void;
  on(event: 'resume', fn: (e?: { ringerSilent?: boolean }) => void): void;
  on(event: 'exit', fn: () => void): void;
  onBackPressed(handler: (() => boolean) | null): void;
}

type Lifecycle = 'pause' | 'resume';
const lifecycle: ((e: Lifecycle) => void)[] = [];
const ringer: ((silent: boolean) => void)[] = [];
const savers: (() => void)[] = [];
const backs: (() => boolean)[] = [];
let info: InitInfo | null = null; // set once the SDK is running inside the ONE store app
let sdk: H5Sdk | null = null;

/** The app went to the background / showed its own screen (pause), or came back (resume). Idempotent listeners. */
export const onLifecycle = (f: (e: Lifecycle) => void) => lifecycle.push(f);
/** The device's silent mode now and whenever it changes (only inside the ONE store app). */
export const onRinger = (f: (silent: boolean) => void) => {
  ringer.push(f);
  if (typeof info?.ringerSilent === 'boolean') f(info.ringerSilent);
};
/** Saving on exit: synchronous work only (localStorage), all done within 0.5 s. */
export const onExit = (f: () => void) => savers.push(f);
/** The back key: return true when something was closed. Synchronous (the app waits 200 ms). Newest first. */
export const onBack = (f: () => boolean) => backs.push(f);
/** Inside the ONE store app (the SDK initialized): its player id, safe area, ... */
export const sdkInfo = () => info;

const emit = (e: Lifecycle) => {
  for (const f of lifecycle) f(e);
};
const backPressed = (): boolean => {
  for (let i = backs.length - 1; i >= 0; i--) {
    try {
      if (backs[i]() === true) return true;
    } catch {
      /* a broken handler: not consumed */
    }
  }
  return false;
};
const saveAll = () => {
  for (const f of savers) {
    try {
      f();
    } catch {
      /* the next one still saves */
    }
  }
};

// ---- the loading screen: the map's assets (scene preload) -> setLoadingProgress; both init and assets done -> start
let progress = 0;
let assetsDone = false;
let started = false;
/** The game's assets: 0..1 while loading (src/game/scene.ts preload). */
export function loadingProgress(p: number) {
  progress = Math.max(progress, Math.min(1, p));
  if (info && !started) sdk!.setLoadingProgress(Math.round(progress * 100));
}
/** Every asset is loaded: start once the SDK is ready too. */
export function loadingDone() {
  assetsDone = true;
  loadingProgress(1);
  startWhenReady();
}
function startWhenReady() {
  if (!info || !assetsDone || started) return;
  started = true;
  sdk!.setLoadingProgress(100);
  sdk!.startGameAsync().catch((e: { reason?: string }) => {
    // (the app's loading screen may stay; the game itself runs on)
    console.warn('ONE store startGameAsync failed', e?.reason);
  });
}

/** Called once at start (src/main.ts), before the game is built. */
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
  const h5 = (window as unknown as { ONEstoreH5?: H5Sdk }).ONEstoreH5;
  if (!h5) return asWebPage(); // (the SDK could not be loaded)
  sdk = h5;
  // the listeners before initializeAsync (events can come right after it)
  h5.on('pause', () => emit('pause'));
  h5.on('resume', (e) => {
    if (typeof e?.ringerSilent === 'boolean') {
      if (info) info.ringerSilent = e.ringerSilent;
      for (const f of ringer) f(e.ringerSilent);
    }
    emit('resume');
  });
  h5.on('exit', saveAll); // (only save: the SDK and the app finish the exit)
  h5.onBackPressed(backPressed);
  h5.initializeAsync()
    .then((r) => {
      if (r.err) return asWebPage(); // not inside the ONE store app (a normal browser): a plain web page
      info = r;
      if (typeof r.ringerSilent === 'boolean') for (const f of ringer) f(r.ringerSilent);
      window.dispatchEvent(new Event('resize')); // (the stage takes the safe area)
      h5.setLoadingProgress(Math.round(progress * 100));
      startWhenReady();
    })
    .catch(() => asWebPage());
}

/** A normal browser (or no SDK): the page's own visibility for pause / resume; the first tap goes full screen. */
let web = false;
function asWebPage() {
  if (web) return;
  web = true;
  iosTip();
  // the first tap on a phone: the whole screen (no browser bars) and landscape where the browser allows it (iOS
  // Safari has no page fullscreen: the tip above)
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
  document.addEventListener('visibilitychange', () => emit(document.hidden ? 'pause' : 'resume'));
  window.addEventListener('pagehide', saveAll);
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
  tip.innerHTML = '<span>홈 화면에 추가하면 전체 화면으로 할 수 있어요<br><small>공유 버튼 → 홈 화면에 추가</small></span><button class="icon" aria-label="닫기">✕</button>';
  const close = () => tip.remove();
  tip.querySelector('button')!.onclick = close;
  setTimeout(close, 12000);
  document.body.append(tip);
}

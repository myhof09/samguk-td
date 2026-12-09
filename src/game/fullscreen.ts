// Full screen on phones (both editions and the ONE store web page):
//  - Android / Chrome: the Fullscreen API (the webkit-prefixed one as a fallback), called right inside the tap, then an
//    orientation lock (phones portrait, tablets landscape) where the browser allows it. A refusal or a missing API shows a short toast (never a silent no-op).
//  - iPhone Safari has no page full screen: the buttons hide, and once a hint says to add the game to the home screen
//    (the manifest and the apple-mobile-web-app tags below make that icon open without the browser bars).

import { APP_PLAY } from '../edition';
import { t } from '../i18n';

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

const doc = () => document as FsDoc;
const root = () => document.documentElement as FsEl;

/** The page is full screen now. */
export const isFullscreen = () => !!(document.fullscreenElement || doc().webkitFullscreenElement);

/** This browser can make the page full screen (iPhone Safari cannot). */
export const canFullscreen = () => !APP_PLAY && !!(root().requestFullscreen || root().webkitRequestFullscreen) && !isIOSPhone(); // (the Play app is full screen already)

/** An iPhone / iPod (an iPad has the API). */
export const isIOSPhone = () => /iPhone|iPod/.test(navigator.userAgent);
const isIOS = () => isIOSPhone() || /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Opened from the home-screen icon (no browser bars already). */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** A short message at the bottom of the screen (2.5 s). */
export function fsToast(text: string) {
  document.querySelector('.fstoast')?.remove();
  const el = document.createElement('div');
  el.className = 'fstoast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), 2500);
}

const lockLandscape = () => {
  // (phones are portrait only; tablets keep landscape)
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  const phone = Math.min(screen.width, screen.height) < 768;
  try {
    void o?.lock?.(phone ? 'portrait' : 'landscape').catch(() => {});
  } catch {
    /* not allowed here */
  }
};

/** Enter full screen (and lock landscape). Call it directly in a tap / click handler. `quiet`: no toast on failure. */
export function enterFullscreen(quiet = false) {
  const el = root();
  const fail = () => quiet || fsToast(t('전체 화면을 켤 수 없어요'));
  if (!canFullscreen()) return void (quiet || fsToast(isIOS() ? t('공유 → 홈 화면에 추가하면 주소창 없이 즐길 수 있어요') : t('이 브라우저는 전체 화면을 지원하지 않아요')));
  try {
    if (el.requestFullscreen) {
      void el
        .requestFullscreen({ navigationUI: 'hide' })
        .then(lockLandscape)
        .catch(fail);
    } else {
      el.webkitRequestFullscreen!();
      setTimeout(() => (isFullscreen() ? lockLandscape() : fail()), 400);
    }
  } catch {
    fail();
  }
}

export function exitFullscreen() {
  try {
    if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
    else doc().webkitExitFullscreen?.();
  } catch {
    /* already out */
  }
}

/** The menu's 전체 화면 / 전체 화면 끝내기. */
export function toggleFullscreen() {
  if (isFullscreen()) exitFullscreen();
  else enterFullscreen();
}

/** Calls `f` now and whenever the page enters / leaves full screen. */
export function onFullscreenChange(f: (on: boolean) => void) {
  const run = () => f(isFullscreen());
  document.addEventListener('fullscreenchange', run);
  document.addEventListener('webkitfullscreenchange', run);
  run();
}

/** iPhone / iPad Safari in a browser tab: once, a hint to add the game to the home screen (it then opens full screen). */
export function iosHomeHint() {
  if (APP_PLAY) return; // (the Play app: no browser hints)
  if (!isIOS() || isStandalone()) return;
  try {
    if (localStorage.getItem('samguk-ios-tip')) return;
    localStorage.setItem('samguk-ios-tip', '1');
  } catch {
    return;
  }
  const tip = document.createElement('div');
  tip.className = 'iostip';
  tip.innerHTML = `<span>${t('공유 → 홈 화면에 추가하면 주소창 없이 즐길 수 있어요')}</span><button class="icon" aria-label="${t('닫기')}">✕</button>`;
  const close = () => tip.remove();
  tip.querySelector('button')!.onclick = close;
  setTimeout(close, 12000);
  document.body.append(tip);
}

/** The game as a home-screen app on both platforms: the manifest (display fullscreen, landscape, icons, theme color;
 *  public-web / public-one / public-global) and the apple-mobile-web-app tags. Once, at start (src/main.ts). */
export function installHomeScreenTags(title: string) {
  const head = (tag: string, attrs: Record<string, string>) => document.head.append(Object.assign(document.createElement(tag), attrs));
  if (!document.querySelector('link[rel="manifest"]')) head('link', { rel: 'manifest', href: 'manifest.webmanifest' }); // (global: already in index.html)
  head('link', { rel: 'apple-touch-icon', href: 'icon-192.png' });
  head('meta', { name: 'theme-color', content: '#14100c' });
  head('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  head('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' });
  head('meta', { name: 'apple-mobile-web-app-title', content: title });
}

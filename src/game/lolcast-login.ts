// 롤캐 계정으로 시작 (the web edition only): the lolcast.kr chat's Firebase account. The onestore / global builds get
// src/game/login-off.ts in place of this module and of ./lolcast-fb (vite.config.ts), so none of it is in their bundles.

import { call, keep } from './auth';
import { t } from '../i18n';

// 롤캐 계정: the Firebase part is a lazy chunk, loaded on the title screen before the click (the popup must open
// from the click itself, so the module has to be there already)
type Fb = typeof import('./lolcast-fb');
let fb: Fb | null = null;
let fbLoad: Promise<Fb> | null = null;
export function preloadLolcast(): Promise<Fb> {
  fbLoad ??= import('./lolcast-fb').then(
    (m) => (fb = m),
    (e: unknown) => {
      fbLoad = null;
      throw e;
    },
  );
  return fbLoad;
}

const FB_ERRORS: Record<string, string> = {
  'auth/popup-blocked': t('팝업이 막혔어요. 팝업을 허용하고 다시 눌러 주세요'),
  'auth/unauthorized-domain': t('이 주소는 롤캐 로그인이 허용되지 않았어요'),
  'auth/network-request-failed': t('네트워크 오류예요. 다시 시도해 주세요'),
};

/**
 * 롤캐 계정으로 시작: the chat's Firebase ID token (popup, or none when already signed in there) goes to our server
 * once and comes back as our own session token. Returns an error message, '' when the player closed the popup, or null.
 */
export async function lolcastLogIn(server: string): Promise<string | null> {
  let token: string;
  try {
    // loaded: the popup opens in this click; not yet (slow network): load, then try (the browser may block it)
    token = await (fb ?? (await preloadLolcast())).idToken();
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
    return FB_ERRORS[code] ?? t('롤캐 로그인에 실패했어요');
  }
  return keep(await call(server, '/account/lolcast', { idToken: token }), true);
}

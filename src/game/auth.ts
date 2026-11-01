// Optional account on this browser (client side). Guests need nothing; signed-in players keep a session token from
// the room server in localStorage (blocked storage = signed out after a reload). The token is sent on connect; the
// password never stays anywhere on the client.

declare const __EDITION__: string;
import { myUid } from './records-ui';
import { t, td } from '../i18n';

export interface Acct {
  nick: string;
  token: string;
  pub: string; // profile id (read from the token's public part)
  lc?: true; // 롤캐 계정 (logging out also signs out of the chat's Firebase in this browser)
}

const KEY = 'samguk-acct';
const httpBase = (ws: string) => ws.replace(/^ws/, 'http');

export function account(): Acct | null {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Acct | null;
    return a?.token ? a : null;
  } catch {
    return null;
  }
}

function save(a: Acct | null) {
  try {
    if (a) localStorage.setItem(KEY, JSON.stringify(a));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}

/** The token's public part: {n: nick, p: profile id, e: expiry}. */
function tokenInfo(token: string): { n: string; p: string; e: number } | null {
  try {
    const b = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(b)))) as { n: string; p: string; e: number };
  } catch {
    return null;
  }
}

async function call(server: string, path: string, body: object): Promise<{ nick?: string; token?: string; error?: string }> {
  try {
    const r = await fetch(`${httpBase(server)}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await r.json()) as { nick?: string; token?: string; error?: string };
  } catch {
    return { error: t('서버에 연결하지 못했어요') };
  }
}

function keep(res: { nick?: string; token?: string; error?: string }, lc = false): string | null {
  if (!res.token || !res.nick) return res.error ? td(res.error) : t('실패했어요');
  const info = tokenInfo(res.token);
  if (!info) return t('실패했어요');
  save({ nick: res.nick, token: res.token, pub: info.p, ...(lc ? { lc: true as const } : {}) });
  return null;
}

/** Sign up with this browser's records (its secret id goes along once). Returns an error message or null. */
export async function signUp(server: string, nick: string, password: string): Promise<string | null> {
  return keep(await call(server, '/account/signup', { nick, password, uid: myUid() }));
}

export async function logIn(server: string, nick: string, password: string): Promise<string | null> {
  return keep(await call(server, '/account/login', { nick, password }));
}

// 롤캐 계정: the Firebase part is a lazy chunk, loaded on the title screen before the click (the popup must open
// from the click itself, so the module has to be there already)
type Fb = typeof import('./lolcast-fb');
let fb: Fb | null = null;
let fbLoad: Promise<Fb> | null = null;
export function preloadLolcast(): Promise<Fb> {
  // (the onestore and global editions have no 롤캐 login: Firebase is not even built into it - the build-time constant itself, so
  // the bundler drops the import)
  fbLoad ??= (typeof __EDITION__ !== 'undefined' && (__EDITION__ === 'onestore' || __EDITION__ === 'global') ? Promise.reject(new Error(t('no 롤캐 login in this edition'))) : import('./lolcast-fb')).then(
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

export function logOut() {
  if (account()?.lc) void preloadLolcast().then((m) => m.logOut()).catch(() => {});
  save(null);
}

/** A stored token past its expiry is dropped (the server would ignore it anyway). */
export function validAccount(): Acct | null {
  const a = account();
  const info = a && tokenInfo(a.token);
  if (!a || !info || info.e < Date.now()) {
    if (a) save(null);
    return null;
  }
  return a;
}

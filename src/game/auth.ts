// Optional account on this browser (client side). Guests need nothing; signed-in players keep a session token from
// the room server in localStorage (blocked storage = signed out after a reload). The token is sent on connect; the
// password never stays anywhere on the client.

import { myUid } from './records-ui';

export interface Acct {
  nick: string;
  token: string;
  pub: string; // profile id (read from the token's public part)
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
    return { error: '서버에 연결하지 못했어요' };
  }
}

function keep(res: { nick?: string; token?: string; error?: string }): string | null {
  if (!res.token || !res.nick) return res.error ?? '실패했어요';
  const info = tokenInfo(res.token);
  if (!info) return '실패했어요';
  save({ nick: res.nick, token: res.token, pub: info.p });
  return null;
}

/** Sign up with this browser's records (its secret id goes along once). Returns an error message or null. */
export async function signUp(server: string, nick: string, password: string): Promise<string | null> {
  return keep(await call(server, '/account/signup', { nick, password, uid: myUid() }));
}

export async function logIn(server: string, nick: string, password: string): Promise<string | null> {
  return keep(await call(server, '/account/login', { nick, password }));
}

export function logOut() {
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

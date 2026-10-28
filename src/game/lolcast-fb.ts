// The lolcast.kr chat's Firebase project in this browser (a lazy chunk: only the title screen loads it, for players
// who are not signed in). Google sign-in in a popup; Firebase keeps the session in this site's own storage, so the
// next time it is one click without a popup. We only read the ID token here: nothing is written to the chat.

import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, signInWithPopup, signOut } from 'firebase/auth';
import { LOLCAST } from '../net/lolcast';

const app = initializeApp(LOLCAST, 'lolcast');
const auth = initializeAuth(app, { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver });
export const ready = auth.authStateReady();

/**
 * The ID token: signed in already -> no popup; otherwise the Google popup. Call it straight from the click (the popup
 * needs the click's user gesture), so nothing may be awaited before signInWithPopup.
 */
export function idToken(): Promise<string> {
  const user = auth.currentUser;
  if (user) return user.getIdToken();
  return signInWithPopup(auth, new GoogleAuthProvider()).then((c) => c.user.getIdToken());
}

export function logOut(): Promise<void> {
  return signOut(auth);
}

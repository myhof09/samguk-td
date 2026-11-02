// The onestore / global builds: stands in for ./lolcast-login and ./lolcast-fb (vite.config.ts), so no 롤캐 / Firebase
// code is bundled there. Nothing calls these in those editions (every use is behind LOLCAST_LOGIN).

const off = () => Promise.reject(new Error('unavailable'));
export const preloadLolcast = off;
export const lolcastLogIn = async (): Promise<string | null> => 'unavailable';
export const idToken = off;
export const logOut = async () => {};
export const ready = Promise.resolve();

import { tt } from '../i18n';
import { GLOBAL } from '../edition';
// The current season number as the client last heard it (start-screen feed, rankings, a profile): labels only
// (랭킹, 기록, 결과 화면). DOM-free.
// Shown numbers start at 1 in every edition: the web server's first season was 1, the global server's is 0, so the
// global edition shows its server number + 1 (2026-12-10: "시즌 0" read as a bug).

let current = -1; // (-1: not known yet)

export const setSeason = (n: number) => {
  if (n >= 0) current = n;
};
/** A server season number as shown to players. */
export const seasonShown = (n: number) => Math.max(0, n) + (GLOBAL ? 1 : 0);
/** The current season as shown (0 = not known yet / before seasons). */
export const seasonNo = () => (current >= 0 ? seasonShown(current) : 0);
export const seasonLabel = (n?: number) => {
  const s = n === undefined ? seasonNo() : seasonShown(n);
  return s > 0 ? tt`시즌 ${s}` : '';
};

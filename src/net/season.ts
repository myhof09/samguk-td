import { tt } from '../i18n';
// The current season number as the client last heard it (start-screen feed, rankings, a profile): labels only
// (랭킹, 기록, 결과 화면). 0 = not known yet / before seasons. DOM-free.

let current = 0;

export const setSeason = (n: number) => {
  if (n > 0) current = n;
};
export const seasonNo = () => current;
export const seasonLabel = (n = current) => (n > 0 ? tt`시즌 ${n}` : '');

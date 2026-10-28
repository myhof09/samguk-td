// The big event cards (도원결의, 악래와 호치, 강동의 호랑이, 오호대장군) one at a time: two that switch on in the same tick
// (e.g. 도원결의 and 오호대장군 when 유비 joins the five) play one after the other instead of on top of each other.

let busyUntil = 0;

/** Run `show` now, or when the card before it is done; `ms` = how long this one stays. */
export function queueCard(ms: number, show: () => void) {
  const now = performance.now();
  const start = Math.max(now, busyUntil);
  busyUntil = start + ms;
  if (start <= now) show();
  else setTimeout(show, start - now);
}

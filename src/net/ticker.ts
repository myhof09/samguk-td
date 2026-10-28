// A steady callback, also in a background tab: browsers throttle page timers there (to once a second, after a while to
// once a minute), not a Web Worker's, so the beat comes from a tiny worker when there is one (Node scripts: a plain
// interval). Used for the room heartbeat and for running the sim (a hidden host must still report the game's end, and
// a late joiner's catch-up must go on while its tab is hidden).

export function ticker(ms: number, fn: () => void): { stop: () => void } {
  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    try {
      const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = fn;
      return { stop: () => (w.terminate(), URL.revokeObjectURL(url)) };
    } catch {
      /* no workers (CSP): fall through */
    }
  }
  const iv = setInterval(fn, ms);
  return { stop: () => clearInterval(iv) };
}

// The loading screen of index.html (#boot: 三國志 and a spinner) until the first screen is ready: the title takes it away
// once its art is in (at most a few seconds), any other first screen right away. The Play app keeps its own splash up
// until #boot is gone (android/.../MainActivity.java).

/** Fade the loading screen out after `ready` (and never later than `capMs`). */
export function bootOut(ready: Promise<unknown> = Promise.resolve(), capMs = 6000) {
  const boot = document.getElementById('boot');
  if (!boot || boot.dataset.out) return;
  boot.dataset.out = '1';
  void Promise.race([ready, new Promise((r) => setTimeout(r, capMs))]).then(() => {
    boot.classList.add('out');
    setTimeout(() => boot.remove(), 350);
  });
}

/** An image loaded (or failed): the browser's cache answers a URL the page already asked for. */
export function imageIn(src: string | null | undefined): Promise<void> {
  if (!src) return Promise.resolve();
  return new Promise((r) => {
    const i = new Image();
    i.onload = i.onerror = () => r();
    i.src = src;
  });
}

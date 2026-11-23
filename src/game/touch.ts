// Phones (both editions): the browser must not take a finger on the game for itself. CSS sets touch-action: none on
// the stage (style.css); this adds what CSS cannot: no default for touch moves on the game area (iOS Safari still
// scrolls / bounces without it), no long-press menu, no iOS pinch gestures, no double-tap zoom on the stage. Panels
// that scroll inside (info card text, windows) keep their own scrolling.

const SCROLLERS = '.cardtext, .winbody, .roomlist, .chatlog, .scroll, .codexlist, [data-scroll]';

export function mountTouchGuards() {
  const inGame = (t: EventTarget | null) => t instanceof Element && !!t.closest('#stage');
  const scrolls = (t: EventTarget | null) => t instanceof Element && !!t.closest(SCROLLERS);
  // a general being dragged (src/game/scene.ts sets body.unitdrag): every finger is the game's - nothing scrolls,
  // zooms, refreshes (pull to refresh) or navigates (edge swipe), wherever a second finger or a palm lands
  const dragging = () => document.body.classList.contains('unitdrag');
  document.addEventListener(
    'touchmove',
    (e) => {
      if (dragging()) return void (e.cancelable && e.preventDefault());
      // (range sliders and text fields keep their own finger handling)
      if (inGame(e.target) && !scrolls(e.target) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
    },
    { passive: false },
  );
  // iOS Safari: a touch that starts on the map itself (the game canvas) is the game's alone - no scroll / bounce
  // heuristics, no text magnifier or callout on a held finger, which could cancel a general's drag (touchcancel). The
  // game reads the touch through its own listeners; buttons over the map are not the canvas and keep their clicks.
  document.addEventListener(
    'touchstart',
    (e) => {
      if (((e.target instanceof HTMLCanvasElement && inGame(e.target)) || dragging()) && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener('contextmenu', (e) => {
    if (inGame(e.target)) e.preventDefault();
  });
  // iOS Safari pinch: gesture events (not standard; ignored elsewhere)
  // (iOS ignores user-scalable=no: the page never zooms on its own, anywhere)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend'] as const) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions);
  // double-tap zoom on the stage (where touch-action alone is not honoured)
  let last = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      if (!inGame(e.target) || scrolls(e.target)) return;
      const now = Date.now();
      if (now - last < 300 && e.cancelable && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) e.preventDefault();
      last = now;
    },
    { passive: false },
  );
  document.addEventListener('selectstart', (e) => {
    if (inGame(e.target) && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) e.preventDefault();
  });
}

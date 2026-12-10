// The phone's back key in the ONE store app (src/platform/onestore.ts onBack): what is open on top closes and the key is
// used (true); nothing open: false, and the app asks whether to leave the game. Synchronous (the app waits 200 ms).
// This part: the dialogs and windows over everything (the 확인 dialog, the title / 기록 / 도감 / 게임 방법 windows, the
// iOS tip, the matchmaking search / offer, the 친구와 하기 page); the in-game menu, settings, 합성 list and a
// general's card: src/game/ui.ts. Mounted after the in-game part, so it is asked first.

import { backPressed, onBack } from '../platform/onestore';

/** A window the back key / Esc / the back gesture may close: it has a ✕, it is not a result screen, or it is the
 *  finished game's result (back = its 홈 button; the 경쟁 mid-game choice has no such button and stays). */
const closable = (m: Element) => !!m.querySelector('.winhead .icon, [data-a="lobby"]') || !m.classList.contains('resultmodal');
const shown = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).display !== 'none';

export function mountBackKey() {
  onBack(() => {
    // the 확인 dialog (항복, 나가기, 판매 ...): 취소
    const ask = document.querySelector('.modal.askmodal');
    if (shown(ask)) {
      const no = ask.querySelector<HTMLButtonElement>('.askrow .wbtn:not(.primary)');
      if (no) return no.click(), true;
    }
    // the topmost window (the result screen closes only with its own buttons; a window with a ✕ - 게임 상세 too - with it)
    const wins = [...document.querySelectorAll('body > .modal')].filter(shown); // (every window over the page: also the avatar picker)
    const top = wins[wins.length - 1];
    if (top && closable(top)) {
      const x = top.querySelector<HTMLButtonElement>('.winhead .icon, [data-a="lobby"]');
      if (x) x.click();
      else top.remove();
      return true;
    }
    // the iOS tip, the offer (혼자 계속), the search (취소), the 친구와 하기 page (← 처음으로)
    for (const sel of ['.iostip button', '#ohno', '#ohcancel', '#ohback']) {
      const b = document.querySelector<HTMLButtonElement>(sel);
      if (shown(b)) return b.click(), true;
    }
    return false;
  });
}

// The browser's back gesture / button (2026-12-11; phones, PWA): while a window or dialog that the back key closes is
// open, one history entry of ours sits on top - going back pops it and closes the topmost thing (the same order as the
// app back key above); closed any other way (✕, the backdrop, Esc), the entry is taken back off. Body-level windows are
// seen by an observer; the in-game settings / help window and the 확인 dialog call sheetsChanged() (src/game/ui.ts).
const openNow = () =>
  [...document.querySelectorAll('body > .modal, .modal.askmodal, #hud > .modal:not(.resultmodal)')].some((m) => shown(m) && closable(m));
let held = false; // our entry is on top of the history
let skip = 0; // our own history.back() calls still to come back as popstate
export function sheetsChanged() {
  const open = openNow();
  if (open && !held) {
    history.pushState({ samgukSheet: 1 }, '');
    held = true;
  } else if (!open && held) {
    held = false;
    skip++;
    history.back();
  }
}
export function mountHistoryBack() {
  window.addEventListener('popstate', () => {
    if (skip) return void skip--;
    if (!held) return;
    held = false;
    backPressed();
    sheetsChanged(); // (something still open: the entry again)
  });
  new MutationObserver(() => queueMicrotask(sheetsChanged)).observe(document.body, { childList: true });
}

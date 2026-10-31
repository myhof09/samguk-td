// The phone's back key in the ONE store app (src/platform/onestore.ts onBack): what is open on top closes and the key is
// used (true); nothing open: false, and the app asks whether to leave the game. Synchronous (the app waits 200 ms).
// This part: the dialogs and windows over everything (the 확인 dialog, the title / 기록 / 도감 / 게임 방법 windows, the
// iOS tip, the matchmaking search / offer, the 친구와 하기 page); the in-game menu, settings, 합성 list and a
// general's card: src/game/ui.ts. Mounted after the in-game part, so it is asked first.

import { onBack } from '../platform/onestore';

const shown = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).display !== 'none';

export function mountBackKey() {
  onBack(() => {
    // the 확인 dialog (항복, 나가기, 판매 ...): 취소
    const ask = document.querySelector('.modal.askmodal');
    if (shown(ask)) {
      const no = ask.querySelector<HTMLButtonElement>('.askrow .wbtn:not(.primary)');
      if (no) return no.click(), true;
    }
    // the topmost window (the result screen closes only with its own buttons)
    const wins = [...document.querySelectorAll('.modal.creditsmodal')].filter(shown);
    const top = wins[wins.length - 1];
    if (top && !top.classList.contains('resultmodal')) {
      const x = top.querySelector<HTMLButtonElement>('.winhead .icon');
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

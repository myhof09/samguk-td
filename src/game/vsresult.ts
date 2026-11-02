import { t, tt } from '../i18n';
// 2인 경쟁: the moment the first castle falls - 승리! (계속하기: play on alone to round 80 / 나가기), 패배 (관전하기 /
// 나가기) or 무승부. The game itself may go on (the winner); its end shows the usual result screen.

export type VsOutcome = 'win' | 'lose' | 'draw';

let open: HTMLDivElement | null = null;

export function closeVsOutcome() {
  open?.remove();
  open = null;
}

export function showVsOutcome(o: VsOutcome, round: number, act: { stay: () => void; leave: () => void }) {
  closeVsOutcome();
  const m = document.createElement('div');
  m.className = `modal creditsmodal resultmodal vsmodal vs-${o}`;
  const title = o === 'win' ? t('승리!') : o === 'lose' ? t('패배') : t('무승부');
  const line =
    o === 'win'
      ? tt`상대의 성이 ${round}라운드에 무너졌습니다. 계속하면 혼자 80라운드까지 도전할 수 있어요 (나중에 성이 무너져도 승리는 그대로예요)`
      : o === 'lose'
        ? tt`${round}라운드에 성이 무너졌습니다. 상대의 남은 판을 관전하거나 나갈 수 있어요`
        : tt`두 성이 ${round}라운드에 동시에 무너졌습니다`;
  m.innerHTML = tt`<div class="win hanji"><div class="winhead wood"><b>${title}</b></div>
    <div class="winbody">
      <p class="rhead ${o === 'win' ? 'good' : o === 'lose' ? 'bad' : ''}">${line}</p>
      <div class="rbtns">
        <button class="hero lgo" data-a="stay">${o === 'win' ? t('계속하기') : t('관전하기')}</button>
        <button class="wbtn" data-a="leave">나가기</button>
      </div>
    </div></div>`;
  m.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
    b.onclick = () => {
      closeVsOutcome();
      (b.dataset.a === 'leave' ? act.leave : act.stay)();
    };
  });
  document.body.append(m);
  open = m;
}

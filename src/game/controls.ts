// Shared settings controls (the in-game 설정 window and the lobby's): the ornate on / off toggle (켜짐 / 꺼짐, the same
// kit button in both states: ON warmer and brighter with a soft gold glow) and the themed slider. Their look, with
// the dropdowns' and the action buttons', is the "shared controls" block in src/style.css.
import { t } from '../i18n';

/** An on / off toggle: `get` reads the state, `set` stores it (and applies it). */
export function toggleBtn(get: () => boolean, set: (on: boolean) => void, title = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'wbtn tgl';
  if (title) b.title = title;
  const sync = () => {
    const on = get();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? t('켜짐') : t('꺼짐');
  };
  b.onclick = () => {
    set(!get());
    sync();
  };
  sync();
  return b;
}

/** A 0-100 slider; its filled part follows the value (--fill, for the WebKit track). */
export function rangeInput(value: number, onInput: (v: number) => void): HTMLInputElement {
  const i = document.createElement('input');
  i.type = 'range';
  i.className = 'uirange';
  i.min = '0';
  i.max = '100';
  i.value = String(value);
  const fill = () => i.style.setProperty('--fill', `${i.value}%`);
  i.oninput = () => {
    fill();
    onInput(Number(i.value));
  };
  fill();
  return i;
}

// "크레딧" window (lobby and gear menu): filled from docs/credits.md at build time, so a CC-BY work added to the
// doc is credited in the game without another code change.

import creditsMd from '../../docs/credits.md?raw';
import { parseCredits, type Credit } from './creditsdata';
import { sdkInfo } from '../platform/onestore';
import { t, tt } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

function rows(list: Credit[]) {
  return list
    .map((c) => {
      // (inside the ONE store app no page opens beside the game: the source site as text)
      const site = esc(c.source.replace(/^https?:\/\//, ''));
      const src = !c.source ? '' : sdkInfo() ? site : `<a href="https://${site}" target="_blank" rel="noopener">${site}</a>`;
      return `<li><b>${esc(c.work)}</b> — ${esc(c.author)} · ${esc(c.license)}<br><span class="dim small">${src}</span></li>`;
    })
    .join('');
}

export function creditsHtml(): string {
  const { required, thanks } = parseCredits(creditsMd);
  return tt`
    <p>삼국지 랜덤 타워디펜스는 무료 비상업 웹 게임입니다. 그림은 직접 생성했고, 소리와 음악은 아래 작품을 사용합니다.</p>
    <h2>저작자 표시 (CC-BY)</h2>
    ${required.length ? `<ul class="credits">${rows(required)}</ul>` : t('<p class="dim">현재 CC-BY 작품은 사용하지 않습니다.</p>')}
    <h2>감사 (CC0 · 퍼블릭 도메인)</h2>
    <ul class="credits">${rows(thanks)}</ul>
    <p class="dim small">CC-BY: creativecommons.org/licenses/by · CC0: creativecommons.org/publicdomain/zero/1.0</p>`;
}

/** Standalone window over everything (lobby or game). */
export function showCredits() {
  const modal = document.createElement('div');
  modal.className = 'modal creditsmodal';
  modal.innerHTML = tt`<div class="win hanji"><div class="winhead wood"><b>크레딧</b><button class="icon">✕</button></div><div class="winbody">${creditsHtml()}</div></div>`;
  const close = () => modal.remove();
  modal.querySelector('button')!.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close(); // block body: returning false would cancel clicks inside the window
  };
  document.body.append(modal);
}

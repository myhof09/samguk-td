// 대문 (title screen): the first page before the lobby. Dark stone and mist, the gold brush title, and the
// buttons. Signed out: 롤캐 계정으로 시작 (main), 로그인 / 회원가입, 손님으로 출진. Signed in: 출진 (main), the account.
// Then 랭킹, 게임 방법, 설정, 크레딧, 패치 내역 and the 4-player map preview. The lobby sits under it (its music plays here
// too); 출진 just lifts the title away.

import { bootOut, imageIn } from './boot';
import { canFullscreen, enterFullscreen, onFullscreenChange } from './fullscreen';
import { hasNewNotes, showPatchNotes } from './patchnotes';
import { audio } from './audio';
import { account, logIn, logOut, signUp, validAccount } from './auth';
import { lolcastLogIn, preloadLolcast } from './lolcast-login';
import { showCredits } from './credits';
import { rangeInput, toggleBtn } from './controls';
import { showManual } from './manual';
import { prefs, savePrefs } from './prefs';
import { showRecordBook } from './records-ui';
import { showCodex } from './codex';
import { showAchievements } from './achieve-ui';
import { sdkInfo } from '../platform/onestore';
import { ACCOUNTS, NICK_RE } from '../net/accounts';
import { NICK_BLOCKED_MSG, nickBlocked } from '../net/nickfilter';
import { logoFile, uiArtUrl } from './uiart';
import { GLOBAL, LOLCAST_LOGIN, ONESTORE } from '../edition';
import { nameModeSelect } from './names';
import { lang, langSelect, t, tt } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

// The user's GPT title art (art/ref/gpt-ui/): title_bg.png, logo.png, icon_<ranking|codex|howto|settings|credits|patch>.png,
// each used as soon as the file exists; until then the stone background, the text logo and the drawn icons below.
const uiArt = uiArtUrl;
// simple gold line icons (24 x 24) for the bottom row
const SVG = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS: Record<string, string> = {
  ranking: SVG('<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8 21h8M9.5 17h5v4h-5z"/>'),
  codex: SVG('<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M18 19v2H6"/><path d="M9 8h6M9 11h4"/>'),
  howto: SVG('<path d="M6 3h9l3 3v15H6z"/><path d="M15 3v3h3"/><path d="M10 10a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6 1v.6M12 16.5v.1"/>'),
  settings: SVG('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  credits: SVG('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>'),
  patch: SVG('<path d="M7 3h10v18l-5-3-5 3z"/><path d="M10 8h4M10 11h4"/>'),
  ach: SVG('<circle cx="12" cy="9" r="6"/><path d="M12 6l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L9 8.3l2-.3z"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>'),
};
const iconHtml = (key: string) => {
  const url = uiArt(`icon_${key}.png`);
  return url ? `<img class="ticon" src="${url}" alt="">` : `<span class="ticon">${ICONS[key]}</span>`;
};

function win(title: string, body: string, cls = ''): HTMLDivElement {
  const m = document.createElement('div');
  m.className = `modal creditsmodal ${cls}`;
  m.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${title}</b><button class="icon">✕</button></div><div class="winbody">${body}</div></div>`;
  const close = () => m.remove();
  m.querySelector<HTMLButtonElement>('.icon')!.onclick = close;
  m.onclick = (e) => {
    if (e.target === m) close(); // block body: returning false would cancel clicks inside the window
  };
  document.body.append(m);
  return m;
}

// Esc closes the topmost dialog (title-screen windows, 기록지, 게임 방법, 크레딧, results), also from inside a field.
// Capture phase, so the in-game Esc (close settings / deselect) does not run as well.
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    const open = [...document.querySelectorAll<HTMLElement>('body > .modal')].filter((m) => m.getClientRects().length > 0); // (every window over the page: also the avatar picker)
    const top = open[open.length - 1];
    if (!top) return;
    e.stopPropagation();
    const x = top.querySelector<HTMLButtonElement>('.winhead .icon');
    if (x) x.click();
    else if (!top.classList.contains('resultmodal')) top.remove(); // the result screen closes with its buttons
  },
  { capture: true },
);

/** 롤캐 계정으로 시작 from a button: the popup (or one click when signed in there), then `done`; errors in `err`. */
function lolcastButton(server: string, btn: HTMLButtonElement, err: HTMLElement, done: () => void) {
  btn.onclick = async () => {
    btn.disabled = true;
    err.textContent = '';
    const e = await lolcastLogIn(server);
    btn.disabled = false;
    if (e !== null) err.textContent = e;
    else done();
  };
}

/** 롤캐 계정 (main), then 로그인 / 회원가입 with a nickname and password, then 손님 (or, signed in: who and 로그아웃). */
function showAccount(server: string, onChange: () => void, enter: () => void) {
  const a = validAccount();
  if (a) {
    const m = win(t('계정'), tt`<p><b>${esc(a.nick)}</b> 님으로 로그인되어 있습니다.</p><p class="dim small">기록과 로비 이름이 이 계정으로 연결됩니다.</p>
      <div class="acrow"><button id="aclogout" class="wbtn">로그아웃</button></div>`, 'acmodal');
    m.querySelector<HTMLButtonElement>('#aclogout')!.onclick = () => {
      logOut();
      m.remove();
      onChange();
    };
    return;
  }
  let mode: 'login' | 'signup' = 'login';
  const m = win(t('로그인'), '', 'acmodal');
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  const render = (err = '') => {
    body.innerHTML = tt`
      ${LOLCAST_LOGIN ? t('<button id="aclc" class="hero lgo lcgo">롤캐 계정으로 시작</button><div class="acor">또는 닉네임과 비밀번호로</div>') : ''}
      <div class="actabs"><button data-m="login" class="wbtn ${mode === 'login' ? 'on' : ''}">로그인</button><button data-m="signup" class="wbtn ${mode === 'signup' ? 'on' : ''}">회원가입</button></div>
      <label>닉네임 <input id="acnick" maxlength="12" autocomplete="username" placeholder="한글·영문·숫자 2~12자"></label>
      <label>비밀번호 <input id="acpw" type="password" maxlength="${ACCOUNTS.maxPassword}" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="${ACCOUNTS.minPassword}자 이상"></label>
      ${mode === 'signup' ? tt`<label>비밀번호 확인 <input id="acpw2" type="password" maxlength="${ACCOUNTS.maxPassword}" autocomplete="new-password"></label>
        <p class="acwarn">비밀번호를 잊으면 찾을 수 없습니다.</p>` : ''}
      <p class="bad" id="acerr" role="alert">${esc(err)}</p>
      <div class="acrow"><button id="acgo" class="wbtn">${mode === 'signup' ? t('회원가입') : t('로그인')}</button>
        <button id="acguest" class="linkbtn acguest">계정 없이 손님으로 시작</button></div>
      <p class="acnote">${mode === 'signup' ? t('회원가입하면 이 브라우저의 기록이 계정으로 옮겨집니다.') : t('손님 기록은 이 브라우저에 남습니다.')}</p>`;
    body.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => {
      b.onclick = () => {
        mode = b.dataset.m as typeof mode;
        render();
      };
    });
    if (LOLCAST_LOGIN)
      lolcastButton(server, body.querySelector<HTMLButtonElement>('#aclc')!, body.querySelector<HTMLParagraphElement>('#acerr')!, () => {
        m.remove();
        onChange();
        enter();
      });
    body.querySelector<HTMLButtonElement>('#acguest')!.onclick = () => {
      m.remove();
      enter();
    };
    const go = body.querySelector<HTMLButtonElement>('#acgo')!;
    const submit = async () => {
      const nick = body.querySelector<HTMLInputElement>('#acnick')!.value.trim();
      const pw = body.querySelector<HTMLInputElement>('#acpw')!.value;
      if (!NICK_RE.test(nick)) return render(t('닉네임은 한글·영문·숫자 2~12자입니다'));
      if (GLOBAL && nickBlocked(nick)) return render(t(NICK_BLOCKED_MSG));
      if (mode === 'signup') {
        if (pw.length < ACCOUNTS.minPassword) return render(tt`비밀번호는 ${ACCOUNTS.minPassword}자 이상입니다`);
        if (pw !== body.querySelector<HTMLInputElement>('#acpw2')!.value) return render(t('비밀번호 확인이 다릅니다'));
      }
      go.disabled = true;
      const e = mode === 'signup' ? await signUp(server, nick, pw) : await logIn(server, nick, pw);
      if (e) return render(e);
      m.remove();
      onChange();
    };
    go.onclick = () => void submit();
    // (a block body: an on* handler returning false would cancel every other key, so typing would not work)
    body.querySelectorAll('input').forEach((i) => (i.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) void submit();
    }));
    body.querySelector<HTMLInputElement>('#acnick')!.focus();
  };
  render();
}

/** 설정 (same preferences as the in-game window: names, effects, volumes). */
export function showSettings() {
  const m = win(t('설정'), '', 'setmodal');
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  const row = (label: string, ...ctl: HTMLElement[]) => {
    const r = document.createElement('div');
    r.className = 'setrow';
    const s = document.createElement('span');
    s.textContent = label;
    r.append(s, ...ctl);
    body.append(r);
  };
  // the shared controls (src/game/controls.ts), as in the in-game window; 효과음 / 배경음: 켜짐 = sound on
  const toggle = (key: 'reduceFx' | 'lowSpec' | 'reduceFlash') => toggleBtn(() => prefs[key], (on) => ((prefs[key] = on), savePrefs()));
  const sound = (key: 'sfxMute' | 'musicMute') => toggleBtn(() => !prefs[key], (on) => ((prefs[key] = !on), savePrefs(), audio.applyVolumes()));
  const slider = (key: 'sfx' | 'music') =>
    rangeInput(prefs[key], (v) => {
      prefs[key] = v;
      savePrefs();
      audio.applyVolumes();
    });
  if (GLOBAL) row(t('언어'), langSelect());
  row(t('이름 표시'), nameModeSelect());
  row(t('효과 줄이기'), toggle('reduceFx'));
  row(t('저사양 모드'), toggle('lowSpec')); // (aug-quality.ts: the lowest drawing step all the time)
  row(t('화면 번쩍임 줄이기'), toggle('reduceFlash'));
  row(t('효과음'), slider('sfx'), sound('sfxMute'));
  row(t('배경음'), slider('music'), sound('musicMute'));
}

/** Shows the title over the lobby; 출진 removes it. */
export function mountTitle(server: string, onEnter: () => void) {
  const root = document.createElement('div');
  root.id = 'title';
  const bg = uiArt('title_bg.png');
  if (bg) {
    root.classList.add('hasbg');
    root.style.setProperty('--tbg', `url("${bg}")`);
  }
  document.body.append(root);
  document.body.classList.add('on-title');
  const render = () => {
    const a = account();
    const dock = (id: string, key: string, label: string, extra = '') => `<button class="tile tdockbtn" id="${id}" aria-label="${label}" title="${label}">${iconHtml(key)}<span>${label}</span>${extra}</button>`;
    root.innerHTML = `
      ${bg ? '' : '<div class="tmist"></div><div class="tmist b"></div>'}<div class="tvig"></div>
      <div class="tbox">
        ${
          uiArt(logoFile())
            ? tt`<h1 class="tlogo"><img src="${uiArt(logoFile())}" alt="삼국지(三國志) 랜덤타워디펜스"></h1>`
            : t(`<h1 class="ttitle"><span class="tk">삼국지(</span><span class="th">三國志</span><span class="tk">)</span><br><span class="tsub">랜덤타워디펜스</span></h1>`)
        }
        <div class="tbtns">
          ${
            ONESTORE
              ? t(`<button class="hero tgo" id="tgo"><span>시작하기</span></button><p class="dim small tguest">기록은 이 기기에 남아요 · <a href="privacy.html" target="_blank" rel="noopener" id="tprivacy">개인정보 처리방침</a></p>`)
              : !LOLCAST_LOGIN && !a
              ? t(`<button class="hero tgo" id="tgo"><span>손님으로 출진</span></button>
                 <div class="tsubrow"><button class="wbtn tacctline" id="tacct">로그인 / 회원가입</button></div>
                 <p class="dim small tguest">기록은 계정이나 이 기기에 남아요 · <a href="privacy.html" target="_blank" rel="noopener" id="tprivacy">개인정보 처리방침</a></p>`)
              : a
              ? tt`<button class="hero tgo" id="tgo"><span>출진</span></button>
                 <button class="wbtn tacctline" id="tacct" title="계정 (로그아웃)"><span class="tnick">${esc(a.nick)}</span><small>계정</small></button>${GLOBAL ? t('<p class="dim small tguest"><a href="privacy.html" target="_blank" rel="noopener" id="tprivacy">개인정보 처리방침</a></p>') : ''}`
              : !LOLCAST_LOGIN
              ? ''
              : t(`<button class="hero tgo" id="tlc"><span>롤캐 계정으로 시작</span></button>
                 <p class="lcerr" id="tlcerr" role="status"></p>
                 <div class="tsubrow"><button class="wbtn tacctline" id="tacct">로그인 / 회원가입</button><button class="wbtn tacctline" id="tgo">손님으로 출진</button></div>`)
          }
        </div>
      </div>
      <div class="tdock">
        <div class="tdockrow">
          ${dock('trec', 'ranking', t('랭킹'))}${dock('tcodex', 'codex', t('장수 도감'))}${dock('tach', 'ach', t('업적'))}${dock('thelp', 'howto', t('게임 방법'))}${dock('tset', 'settings', t('설정'))}${dock('tcred', 'credits', t('크레딧'))}${dock('tpatch', 'patch', t('패치 내역'), hasNewNotes() ? '<i class="tnew">NEW</i>' : '')}
        </div>
        ${ONESTORE ? '' : t('<button class="linkbtn tlink" id="tmap4">4인 협동 맵 미리보기</button>')}
      </div>`;
    // phones: a small 전체 화면 (the first tap is the best moment; hidden once full screen, in the ONE store app and
    // where the page cannot go full screen - iPhone Safari gets the home-screen hint, src/game/fullscreen.ts)
    if (matchMedia('(pointer: coarse)').matches && canFullscreen() && !sdkInfo()) {
      const fs = document.createElement('button');
      fs.className = 'wbtn sm tfull';
      fs.id = 'tfull';
      fs.textContent = t('전체 화면');
      fs.onclick = () => enterFullscreen();
      root.append(fs);
      onFullscreenChange((on) => (fs.hidden = on));
    }
    const enter = () => {
      root.remove();
      document.body.classList.remove('on-title');
      onEnter();
    };
    root.querySelector<HTMLButtonElement>('#tgo')!.onclick = enter;
    const acct = root.querySelector<HTMLButtonElement>('#tacct');
    if (acct) acct.onclick = () => showAccount(server, render, enter); // (onestore: guest only, no login)
    // 롤캐 계정으로 시작: the lolcast.kr chat's account, then straight into the lobby
    const lc = LOLCAST_LOGIN ? root.querySelector<HTMLButtonElement>('#tlc') : null;
    if (lc) {
      void preloadLolcast().catch(() => {}); // ready before the click (the popup needs the click itself)
      lolcastButton(server, lc, root.querySelector<HTMLParagraphElement>('#tlcerr')!, enter);
    }
    root.querySelector<HTMLButtonElement>('#trec')!.onclick = () => showRecordBook(server);
    root.querySelector<HTMLButtonElement>('#tcodex')!.onclick = () => showCodex();
    root.querySelector<HTMLButtonElement>('#tach')!.onclick = () => void showAchievements(server);
    root.querySelector<HTMLButtonElement>('#thelp')!.onclick = showManual;
    root.querySelector<HTMLButtonElement>('#tcred')!.onclick = showCredits;
    // 개인정보 처리방침: a new tab in a browser; inside the ONE store app (no page beside the game) a window over it
    const privacy = root.querySelector<HTMLAnchorElement>('#tprivacy');
    if (privacy && import.meta.env.VITE_PRIVACY_URL) privacy.href = import.meta.env.VITE_PRIVACY_URL as string; // (the itch.io package: the live site's page)
    else if (privacy && GLOBAL && lang === 'ko') privacy.href = 'privacy-ko.html'; // (global in Korean: the Korean page, public-global/privacy-ko.html)
    if (privacy)
      privacy.onclick = (e) => {
        if (!sdkInfo()) return;
        e.preventDefault();
        const m = document.createElement('div');
        m.className = 'modal creditsmodal recmodal';
        m.innerHTML = t(`<div class="win hanji"><div class="winhead wood"><b>개인정보 처리방침</b><button class="icon">✕</button></div><div class="winbody"><iframe src="privacy.html" title="개인정보 처리방침" style="width:100%;height:60vh;border:0;background:#faf6ee"></iframe></div></div>`);
        m.querySelector<HTMLButtonElement>('.icon')!.onclick = () => m.remove();
        m.onclick = (ev) => ev.target === m && m.remove();
        document.body.append(m);
      };
    root.querySelector<HTMLButtonElement>('#tpatch')!.onclick = () => showPatchNotes(() => root.querySelector('#tpatch .tnew')?.remove());
    root.querySelector<HTMLButtonElement>('#tset')!.onclick = showSettings;
    // the 4-player co-op map: a preview page (map only, no game yet)
    const map4 = root.querySelector<HTMLButtonElement>('#tmap4');
    if (map4) map4.onclick = () => (location.href = `${location.pathname}?map4`);
  };
  render();
  // the loading screen goes once the background and the logo are in
  bootOut(Promise.all([imageIn(bg), imageIn(root.querySelector<HTMLImageElement>('.tlogo img')?.src)]));
  // the lobby's Hangul (style.css SamgukSans): fetched while the title shows, so the lobby opens in its own font
  if (document.documentElement.lang === 'ko') void document.fonts?.load("700 16px 'SamgukSans'", '대기실').catch(() => {});
}

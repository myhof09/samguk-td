// 대문 (title screen): the first page before the lobby. Dark stone and mist, the gold brush title, and the
// buttons. Signed out: 롤캐 계정으로 시작 (main), 로그인 / 회원가입, 손님으로 출진. Signed in: 출진 (main), the account.
// Then 랭킹, 게임 방법, 설정, 크레딧, 패치 내역 and the 4-player map preview. The lobby sits under it (its music plays here
// too); 출진 just lifts the title away.

import { hasNewNotes, showPatchNotes } from './patchnotes';
import { audio } from './audio';
import { account, logIn, lolcastLogIn, logOut, preloadLolcast, signUp, validAccount } from './auth';
import { showCredits } from './credits';
import { showManual } from './manual';
import { prefs, savePrefs } from './prefs';
import { showRecordBook } from './records-ui';
import { showCodex } from './codex';
import { ACCOUNTS, NICK_RE } from '../net/accounts';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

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
    const open = [...document.querySelectorAll<HTMLElement>('.modal.creditsmodal')].filter((m) => m.getClientRects().length > 0);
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
    const m = win('계정', `<p><b>${esc(a.nick)}</b> 님으로 로그인되어 있습니다.</p><p class="dim small">기록과 로비 이름이 이 계정으로 연결됩니다.</p>
      <div class="acrow"><button id="aclogout" class="wbtn">로그아웃</button></div>`, 'acmodal');
    m.querySelector<HTMLButtonElement>('#aclogout')!.onclick = () => {
      logOut();
      m.remove();
      onChange();
    };
    return;
  }
  let mode: 'login' | 'signup' = 'login';
  const m = win('로그인', '', 'acmodal');
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  const render = (err = '') => {
    body.innerHTML = `
      <button id="aclc" class="lgo lcgo">롤캐 계정으로 시작</button>
      <div class="acor">또는 닉네임과 비밀번호로</div>
      <div class="actabs"><button data-m="login" class="wbtn ${mode === 'login' ? 'on' : ''}">로그인</button><button data-m="signup" class="wbtn ${mode === 'signup' ? 'on' : ''}">회원가입</button></div>
      <label>닉네임 <input id="acnick" maxlength="12" autocomplete="username" placeholder="한글·영문·숫자 2~12자"></label>
      <label>비밀번호 <input id="acpw" type="password" maxlength="${ACCOUNTS.maxPassword}" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="${ACCOUNTS.minPassword}자 이상"></label>
      ${mode === 'signup' ? `<label>비밀번호 확인 <input id="acpw2" type="password" maxlength="${ACCOUNTS.maxPassword}" autocomplete="new-password"></label>
        <p class="acwarn">비밀번호를 잊으면 찾을 수 없습니다.</p>` : ''}
      <p class="bad" id="acerr" role="alert">${esc(err)}</p>
      <div class="acrow"><button id="acgo" class="wbtn">${mode === 'signup' ? '회원가입' : '로그인'}</button>
        <button id="acguest" class="linkbtn acguest">계정 없이 손님으로 시작</button></div>
      <p class="acnote">${mode === 'signup' ? '회원가입하면 이 브라우저의 기록이 계정으로 옮겨집니다.' : '손님 기록은 이 브라우저에 남습니다.'}</p>`;
    body.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => {
      b.onclick = () => {
        mode = b.dataset.m as typeof mode;
        render();
      };
    });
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
      if (!NICK_RE.test(nick)) return render('닉네임은 한글·영문·숫자 2~12자입니다');
      if (mode === 'signup') {
        if (pw.length < ACCOUNTS.minPassword) return render(`비밀번호는 ${ACCOUNTS.minPassword}자 이상입니다`);
        if (pw !== body.querySelector<HTMLInputElement>('#acpw2')!.value) return render('비밀번호 확인이 다릅니다');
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
function showSettings() {
  const m = win('설정', '', 'setmodal');
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  const row = (label: string, ...ctl: HTMLElement[]) => {
    const r = document.createElement('div');
    r.className = 'setrow';
    const s = document.createElement('span');
    s.textContent = label;
    r.append(s, ...ctl);
    body.append(r);
  };
  const toggle = (key: 'generalNames' | 'reduceFx' | 'reduceFlash' | 'sfxMute' | 'musicMute', on: string, off: string) => {
    const b = document.createElement('button');
    b.className = 'wbtn toggle';
    const sync = () => {
      b.classList.toggle('on', prefs[key]);
      b.textContent = prefs[key] ? on : off;
    };
    b.onclick = () => {
      prefs[key] = !prefs[key];
      savePrefs();
      audio.applyVolumes();
      sync();
    };
    sync();
    return b;
  };
  const slider = (key: 'sfx' | 'music') => {
    const i = document.createElement('input');
    i.type = 'range';
    i.min = '0';
    i.max = '100';
    i.value = String(prefs[key]);
    i.oninput = () => {
      prefs[key] = Number(i.value);
      savePrefs();
      audio.applyVolumes();
    };
    return i;
  };
  row('장수 이름 표시', toggle('generalNames', '켜짐', '꺼짐'));
  row('효과 줄이기', toggle('reduceFx', '켜짐', '꺼짐'));
  row('화면 번쩍임 줄이기', toggle('reduceFlash', '켜짐', '꺼짐'));
  row('효과음', slider('sfx'), toggle('sfxMute', '음소거', '소리 켬'));
  row('배경음', slider('music'), toggle('musicMute', '음소거', '소리 켬'));
}

/** Shows the title over the lobby; 출진 removes it. */
export function mountTitle(server: string, onEnter: () => void) {
  const root = document.createElement('div');
  root.id = 'title';
  document.body.append(root);
  document.body.classList.add('on-title');
  const render = () => {
    const a = account();
    root.innerHTML = `
      <div class="tmist"></div><div class="tmist b"></div>
      <div class="tbox">
        <h1 class="ttitle"><span class="tk">삼국지(</span><span class="th">三國志</span><span class="tk">)</span><br><span class="tsub">랜덤타워디펜스</span></h1>
        <div class="tbtns">
          ${
            a
              ? `<button class="tbtn main" id="tgo">출진</button>
                 <button class="tbtn acct" id="tacct" title="계정 (로그아웃)"><span class="tnick">${esc(a.nick)}</span><small>계정</small></button>`
              : `<button class="tbtn main" id="tlc">롤캐 계정으로 시작</button>
                 <p class="lcerr" id="tlcerr" role="status"></p>
                 <button class="tbtn" id="tacct">로그인 / 회원가입</button>
                 <button class="tbtn" id="tgo">손님으로 출진</button>`
          }
          <div class="tsmall">
            <button class="tbtn" id="trec">랭킹</button>
            <button class="tbtn" id="tcodex">장수 도감</button>
            <button class="tbtn" id="thelp">게임 방법</button>
            <button class="tbtn" id="tset">설정</button>
            <button class="tbtn" id="tcred">크레딧</button>
            <button class="tbtn" id="tpatch">패치 내역${hasNewNotes() ? '<i class="tnew">NEW</i>' : ''}</button>
          </div>
          <button class="tlink" id="tmap4">4인 협동 맵 미리보기</button>
        </div>
      </div>`;
    const enter = () => {
      root.remove();
      document.body.classList.remove('on-title');
      onEnter();
    };
    root.querySelector<HTMLButtonElement>('#tgo')!.onclick = enter;
    root.querySelector<HTMLButtonElement>('#tacct')!.onclick = () => showAccount(server, render, enter);
    // 롤캐 계정으로 시작: the lolcast.kr chat's account, then straight into the lobby
    const lc = root.querySelector<HTMLButtonElement>('#tlc');
    if (lc) {
      void preloadLolcast().catch(() => {}); // ready before the click (the popup needs the click itself)
      lolcastButton(server, lc, root.querySelector<HTMLParagraphElement>('#tlcerr')!, enter);
    }
    root.querySelector<HTMLButtonElement>('#trec')!.onclick = () => showRecordBook(server);
    root.querySelector<HTMLButtonElement>('#tcodex')!.onclick = () => showCodex();
    root.querySelector<HTMLButtonElement>('#thelp')!.onclick = showManual;
    root.querySelector<HTMLButtonElement>('#tcred')!.onclick = showCredits;
    root.querySelector<HTMLButtonElement>('#tpatch')!.onclick = () => showPatchNotes(() => root.querySelector('#tpatch .tnew')?.remove());
    root.querySelector<HTMLButtonElement>('#tset')!.onclick = showSettings;
    // the 4-player co-op map: a preview page (map only, no game yet)
    root.querySelector<HTMLButtonElement>('#tmap4')!.onclick = () => (location.href = `${location.pathname}?map4`);
  };
  render();
}

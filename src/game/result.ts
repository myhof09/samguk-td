// End-of-game screen (wood / hanji), shown right after a game ends (clear, defeat, surrender, quit): the summary of
// src/game/summary.ts - header, MVP, damage ranking, damage-per-second graph, highlights - and two ways on: 다시하기, 홈.
// Built from this device's state and its per-round stats (no request).

import { TEAM_NAME } from './teams';
import { getDef, isClear, type SimState } from '../sim';
import { drawPortrait } from './unitcard';
import { buildSummary, clearedLoss, summaryHtml } from './summary';
import type { GameStats } from './gamestats';
import { t, tt } from '../i18n';

export interface ResultInfo {
  won: boolean; // CLEAR (round 60 survived); 완전 정복 = the sim ended 'won' (round 100)
  round: number;
  reason?: string; // abandoned / surrender / timeout / stuck / quit ('' = played out)
  names?: string[]; // player names by team (room games)
  notRecorded?: boolean; // I joined mid-game: this game is not recorded for me
  me?: number; // my team (2인 경쟁: 승리 / 패배 is mine; -1 or absent = spectating)
  modeName?: string; // the mode as the header names it (default: from the sim's mode)
}

export interface ResultActions {
  again: () => void; // 다시하기
  lobby: () => void; // 홈
  title?: () => void; // (kept for the callers: the screen has just the two buttons)
  records?: () => void;
}

const WHY: Record<string, string> = {
  abandoned: t('플레이어가 모두 나가 게임이 끝났습니다'),
  surrender: t('항복했습니다'),
  timeout: t('게임 시간이 80분을 넘어 끝났습니다'),
  stuck: t('서버 진행이 멈춰 게임을 끝냈습니다'),
  restart: t('서버가 다시 시작되어 게임이 끝났습니다 (기록되지 않습니다)'),
  quit: t('게임을 그만두었습니다 (도달한 라운드까지 기록돼요)'),
};

let open: HTMLDivElement | null = null;

export function closeResult() {
  open?.remove();
  open = null;
}

export function showResult(s: SimState, info: ResultInfo, act: ResultActions, stats: GameStats) {
  closeResult();
  const conquered = s.phase === 'won' || s.conq !== undefined; // 완전 정복: 염라대왕 (110) beaten (무한도전: the game went on)
  const cleared = info.won || conquered || isClear(s); // CLEAR: round 90 survived
  // 2인 경쟁: who won (decided when the first castle fell; the winner may have played on)
  const vs = s.mode === 'vs' && s.vsWinner !== undefined;
  const vsMine = vs && info.me !== undefined && info.me >= 0;
  const aborted = info.reason === 'abandoned' || info.reason === 'stuck' || info.reason === 'restart' || info.reason === 'timeout';
  const result =
    info.reason === 'quit'
      ? { text: t('포기'), good: false }
      : aborted
        ? { text: t('게임 중단'), good: false }
        : vs
        ? s.vsWinner === -1
          ? { text: t('무승부'), good: true }
          : vsMine
            ? { text: s.vsWinner === info.me ? t('승리') : t('패배'), good: s.vsWinner === info.me }
            : { text: tt`${TEAM_NAME[s.vsWinner!]} 승리`, good: true }
        : conquered
          ? { text: t('완전 정복'), good: true }
          : cleared
            ? { text: clearedLoss(), good: false } // (past round 90, then it ended without the conquest: a defeat, the clear noted)
            : { text: t('패배'), good: false };
  const mode = (info.modeName ?? (s.mode === 4 ? t('4인 협동') : s.mode === 'vs' ? t('2인 경쟁') : s.mode === 'solo' ? t('개인 플레이') : s.mode === 'hex' ? t('축성') : t('2인 협동'))) + (s.easy ? t(' · 쉬움') : '');
  const model = buildSummary(s, stats, { mode, me: info.me ?? 0, round: info.round, result, names: info.names });
  const m = document.createElement('div');
  m.className = 'modal creditsmodal resultmodal sumry';
  m.innerHTML = tt`<div class="win hanji"><div class="winhead wood"><b>${vs ? t('대결 결과') : t('게임 결과')}</b></div>
    <div class="winbody">
      ${info.reason && WHY[info.reason] ? `<p class="dim small swhy">${WHY[info.reason]}</p>` : ''}
      ${info.notRecorded ? t('<p class="warn small">중간 참여한 판은 기록되지 않습니다</p>') : ''}
      ${summaryHtml(model, info.names)}
    </div>
    <div class="rbtns">
      <button class="hero lgo" data-a="again">다시하기</button>
      <button class="wbtn" data-a="lobby">홈</button>
    </div></div>`;
  const canvas = m.querySelector<HTMLCanvasElement>('#smvp');
  if (canvas && model.mvp) drawPortrait(canvas, getDef(model.mvp.key));
  const run: Record<string, (() => void) | undefined> = { again: act.again, lobby: act.lobby };
  m.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
    b.onclick = () => {
      closeResult();
      run[b.dataset.a!]?.();
    };
  });
  document.body.append(m);
  open = m;
}

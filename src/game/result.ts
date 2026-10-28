// End-of-game screen (wood / hanji): clear or defeat, the round reached, each team's damage and top general, and
// the ways out: 한 판 더, 로비로, 대문으로, 내 기록. Built from the local (deterministic) state, the same on
// every client.

import { TEAM_NAME, teamCls } from './teams';
import { BALANCE } from '../../config/balance';
import { seasonLabel } from '../net/season';
import { getDef, type SimState } from '../sim';
import { topGenerals } from '../net/records';
import { fmtDmg } from './fmt';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export interface ResultInfo {
  won: boolean; // CLEAR (round 60 survived); 완전 정복 = the sim ended 'won' (round 70)
  round: number;
  reason?: string; // abandoned / surrender / timeout / stuck ('' = played out)
  names?: string[]; // player names by team (room games)
  notRecorded?: boolean; // I joined mid-game: this game is not recorded for me
}

export interface ResultActions {
  again: () => void; // 한 판 더
  lobby: () => void; // 로비로
  title: () => void; // 대문으로
  records?: () => void; // 내 기록 (room games: the updated profile)
}

const WHY: Record<string, string> = {
  abandoned: '플레이어가 모두 나가 게임이 끝났습니다',
  surrender: '항복했습니다',
  timeout: '게임 시간이 80분을 넘어 끝났습니다',
  stuck: '서버 진행이 멈춰 게임을 끝냈습니다',
  restart: '서버가 다시 시작되어 게임이 끝났습니다 (기록되지 않습니다)',
};

let open: HTMLDivElement | null = null;

export function closeResult() {
  open?.remove();
  open = null;
}

export function showResult(s: SimState, info: ResultInfo, act: ResultActions) {
  closeResult();
  const team = (t: number) => {
    const top = topGenerals(s.dmg.byDef[t], 1)[0];
    const name = info.names?.[t];
    return `<div class="rteam ${teamCls(t)}">
      <b>${TEAM_NAME[t]}</b>${name ? ` <span class="rname">${esc(name)}</span>` : ''}
      <div>팀 피해량 <b class="rdmg">${fmtDmg(s.dmg.total[t])}</b></div>
      <div>최고 장수 <b>${top ? esc(getDef(top)?.name ?? '-') : '-'}</b>${top ? ` <small>(${fmtDmg(s.dmg.byDef[t][top] ?? 0)})</small>` : ''}</div>
      ${s.storage ? `<div>공동 창고 넣음 <b>${s.storage.put[t]}</b> · 가져감 <b>${s.storage.took[t]}</b></div>` : ''}
    </div>`;
  };
  const m = document.createElement('div');
  m.className = 'modal creditsmodal resultmodal';
  const conquered = s.phase === 'won';
  const cleared = info.won || conquered || !!s.cleared;
  const head = conquered
    ? '진시황까지 물리쳤습니다! 완전 정복!'
    : cleared
      ? `60라운드를 지켜냈습니다! (클리어)${s.mongolBeaten ? ` · 몽고 격퇴, 병마용과 싸워 ${info.round}라운드까지` : info.round > BALANCE.rounds.clearRound ? ` · 몽고군과 싸워 ${info.round}라운드까지` : ''}`
      : `${info.round}라운드에서 성이 무너졌습니다`;
  m.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${conquered ? '완전 정복' : cleared ? '클리어' : '패배'}</b></div>
    <div class="winbody">
      <p class="rhead ${cleared ? 'good' : 'bad'}">${head}</p>
      ${info.reason && WHY[info.reason] ? `<p class="dim">${WHY[info.reason]}</p>` : ''}
      ${info.notRecorded ? '<p class="warn">중간 참여한 판은 기록되지 않습니다</p>' : ''}
      <p>도달 라운드 <b>${info.round}</b>${info.names && seasonLabel() ? ` · <span class="seasonchip">${seasonLabel()}</span>` : ''}</p>
      <div class="rteams">${s.teams.map((_, t) => team(t)).join('')}</div>
      <div class="rbtns">
        <button class="lgo" data-a="again">한 판 더</button>
        <button class="wbtn" data-a="lobby">로비로</button>
        <button class="wbtn" data-a="title">대문으로</button>
        ${act.records ? '<button class="wbtn" data-a="records">내 기록</button>' : ''}
      </div>
    </div></div>`;
  const run: Record<string, (() => void) | undefined> = { again: act.again, lobby: act.lobby, title: act.title, records: act.records };
  m.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.a!;
      if (a !== 'records') closeResult();
      run[a]?.();
    };
  });
  document.body.append(m);
  open = m;
}

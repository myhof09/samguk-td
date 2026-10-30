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
  me?: number; // my team (2인 경쟁: 승리 / 패배 is mine; -1 or absent = spectating)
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
  const conquered = s.phase === 'won'; // 완전 정복: 손오공 (90) beaten, the end
  const cleared = info.won || conquered || !!s.cleared;
  // 2인 경쟁: who won (decided when the first castle fell; the winner may have played on)
  const vs = s.mode === 'vs' && s.vsWinner !== undefined;
  const vsMine = vs && info.me !== undefined && info.me >= 0;
  const vsTitle = !vs ? '' : s.vsWinner === -1 ? '무승부' : vsMine ? (s.vsWinner === info.me ? '승리' : '패배') : `${TEAM_NAME[s.vsWinner!]} 승리`;
  const vsHead = !vs
    ? ''
    : s.vsWinner === -1
      ? '두 성이 동시에 무너졌습니다'
      : `${TEAM_NAME[s.vsWinner!]}${info.names?.[s.vsWinner!] ? ` ${esc(info.names[s.vsWinner!])}` : ''} 승리 · 상대의 성이 ${(s.fellAt ?? []).filter((t) => t >= 0).length ? '먼저' : ''} 무너졌습니다${conquered ? ' · 손오공까지 물리쳤습니다!' : ''}`;
  const head = conquered
    ? '손오공까지 물리쳤습니다! 완전 정복!'
    : cleared
      ? `60라운드를 지켜냈습니다! (클리어)${s.qinBeaten ? ` · 진시황 격파, 제천대성의 요괴들과 싸워 ${info.round}라운드까지` : s.mongolBeaten ? ` · 몽고 격퇴, 병마용과 싸워 ${info.round}라운드까지` : info.round > BALANCE.rounds.clearRound ? ` · 몽고군과 싸워 ${info.round}라운드까지` : ''}`
      : `${info.round}라운드에서 성이 무너졌습니다`;
  m.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${vs ? vsTitle : conquered ? '완전 정복' : cleared ? '클리어' : '패배'}</b></div>
    <div class="winbody">
      <p class="rhead ${vs ? (vsTitle === '패배' ? 'bad' : 'good') : cleared ? 'good' : 'bad'}">${vs ? vsHead : head}</p>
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

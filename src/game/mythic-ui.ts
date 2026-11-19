// 신화 (config/mythic.ts; 4 copies of one ancient merge by themselves): 제갈량's pick-1-of-3 draw, 항우's 파부침주 button, the
// 신화 강림 band and this device's 신화 도감. One DOM layer, redrawn only on a change.
import type { Client } from './client';
import { BALANCE } from '../../config/balance';
import { MYTH, MYTH_SKILL } from '../../config/mythic';
import { getDef, mythOf } from '../sim';
import { portraitUrl } from './unitcard';
import { t, td, tt } from '../i18n';

const TPS = BALANCE.ticksPerSecond;
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// 신화 도감 on this device: the mythics made (from the achievements' state and this device's games)
const SEEN_KEY = 'samguk.myth';
export function mythMade(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
export function noteMyths(ids: readonly string[] | undefined) {
  if (!ids?.length) return;
  const m = mythMade();
  const n = m.size;
  for (const id of ids) if (MYTH_SKILL[id]) m.add(id);
  if (m.size !== n) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...m]));
    } catch {
      /* (private mode) */
    }
  }
}

/** 신화 강림: the rainbow band for a moment over the map (神話降臨, the general and its mythic skill). */
export function mythBanner(name: string, skill: string) {
  document.querySelector('.myth-band')?.remove();
  const b = document.createElement('div');
  b.className = 'myth-band';
  b.innerHTML = `<div class="dh">神話降臨</div><div class="dk tier-6">${esc(tt`신화 ${name}`)}</div>${skill ? `<div class="dm">${esc(skill)}</div>` : ''}`;
  document.body.append(b);
  setTimeout(() => b.remove(), 2800);
}

/** 무한도전: round 110 cleared, the game goes on. */
export function conquerBanner() {
  document.querySelector('.myth-band')?.remove();
  const b = document.createElement('div');
  b.className = 'myth-band';
  b.innerHTML = `<div class="dh">完全征服</div><div class="dk tier-6">${esc(t('완전 정복! 무한도전 시작'))}</div><div class="dm">${esc(t('이제 1~110라운드가 무작위로 나오고, 적 체력이 라운드마다 1.1배씩 늘어나요'))}</div>`;
  document.body.append(b);
  setTimeout(() => b.remove(), 4200);
}

export class MythUi {
  private draft = document.createElement('div');
  private bers: HTMLButtonElement;
  private shownDraft = '';

  constructor(private client: Client) {
    this.draft.className = 'myth-panel myth-draft';
    this.draft.hidden = true;
    this.bers = document.createElement('button');
    this.bers.className = 'wbtn primary myth-bers';
    this.bers.hidden = true;
    this.bers.onclick = () => this.client.send({ t: 'mythBerserk', seat: this.client.seat });
    document.body.append(this.draft, this.bers);
    this.draft.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (el) this.client.send({ t: 'mythPick', seat: this.client.seat, i: Number(el.dataset.i) });
    });
  }

  update() {
    this.updateDraft();
    this.updateBerserk();
  }

  private updateDraft() {
    const s = this.client.sim;
    const dr = s.my?.draft[this.client.team];
    if (!dr || this.client.spectating) {
      if (!this.draft.hidden) ((this.draft.hidden = true), (this.shownDraft = ''));
      return;
    }
    const left = Math.max(0, Math.ceil((dr.until - s.tick) / TPS));
    const key = `${dr.opts.join(',')}|${left}`;
    if (key === this.shownDraft) return;
    this.shownDraft = key;
    this.draft.hidden = false;
    const tier = ['일반', '숙련', '정예', '희귀', '전설', '고대'];
    this.draft.innerHTML =
      `<div class="myth-head"><b class="tier-6">${t('천기누설')}</b><span>${t('하나를 고르세요')}</span><i>${tt`${left}초 뒤 첫 번째`}</i></div>` +
      `<div class="myth-tiles">${dr.opts
        .map((k: string, i: number) => {
          const d = getDef(k);
          const url = d.skill ? portraitUrl(d) : '';
          return `<button class="tile" data-i="${i}">${url ? `<img src="${url}" alt="">` : ''}<b class="tier-${d.tier}">${esc(td(d.name))}</b><small>${t(tier[d.tier])}</small></button>`;
        })
        .join('')}</div>`;
  }

  private updateBerserk() {
    const s = this.client.sim;
    const team = this.client.team;
    const on = !!s.mr && s.phase === 'running' && !s.duel && !this.client.spectating && s.roundTick < MYTH.xiangyu.window * TPS && s.my?.bers[team] !== s.round && !!mythOf(s, team, 'xiangyu');
    if (this.bers.hidden === !on) return;
    this.bers.hidden = !on;
    if (on) this.bers.innerHTML = `<b>${t('파부침주')}</b><small>${t('이번 라운드 금을 포기하고 항우 폭주')}</small>`;
  }
}

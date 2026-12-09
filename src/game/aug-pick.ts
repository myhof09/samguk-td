// 증강 개인: the general pick screen (before round 1). The archer generals as tiles under region tabs (중국 / 해동 / 일본 /
// 서양: AUG_REGIONS); the trait under the selected one;
// all use 황충's attack stats. Offline the game waits in prep while it is open (client.holdUntil); in a room the
// room's start decides (the engine takes 황충 at round 1 when nobody picked).
import { AUG, AUG_GENERALS, AUG_REGIONS, type AugRegion } from '../../config/augment';
import { getDef } from '../sim';
import { t, td, tt } from '../i18n';
import type { Client } from './client';
import { blockText } from './aug-text';
import { portraitUrl } from './unitcard';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export class AugPick {
  el = document.createElement('div');
  private picked = '황충';
  private shown = false;
  private info = document.createElement('div');
  private tiles = new Map<string, HTMLButtonElement>();
  private region: AugRegion = '중국';
  private tabs = new Map<AugRegion, HTMLButtonElement>();

  constructor(private client: Client) {
    this.el.className = 'augpick';
    this.el.style.display = 'none';
    const head = document.createElement('h2');
    head.textContent = t('궁수 장수를 고르세요');
    const note = document.createElement('p');
    note.className = 'augnote';
    note.textContent = t('모든 장수는 황충의 공격 수치를 씁니다. 장수마다 작은 특성만 다릅니다.');
    const tabRow = document.createElement('div');
    tabRow.className = 'augregions';
    for (const r of AUG_REGIONS) {
      const b = document.createElement('button');
      b.className = 'wbtn sm';
      b.textContent = t(r);
      b.onclick = () => ((this.region = r), this.sync());
      this.tabs.set(r, b);
      tabRow.append(b);
    }
    const grid = document.createElement('div');
    grid.className = 'auggrid';
    for (const g of AUG_GENERALS) {
      const b = document.createElement('button');
      b.className = 'tile augtile';
      const url = portraitUrl(getDef(`g:${g.name}`));
      b.innerHTML = `${url ? `<img src="${url}" alt="" draggable="false">` : '<i class="augnoimg"></i>'}<b>${esc(td(g.name))}</b>`;
      b.onclick = () => ((this.picked = g.name), this.sync());
      this.tiles.set(g.name, b);
      grid.append(b);
    }
    this.info.className = 'auginfo';
    // the start: this general, or 랜덤으로 시작 (the sim draws any general and gives AUG.randomGold; the same size)
    const start = (rand: boolean) => {
      this.client.send({ t: 'augGen', seat: this.client.seat, gen: this.picked, ...(rand ? { rand: true } : {}) });
      this.client.holdUntil = 0;
      this.hide();
    };
    const row = document.createElement('div');
    row.className = 'augstarts';
    const go = document.createElement('button');
    go.className = 'wbtn primary hero';
    go.textContent = t('이 장수로 시작');
    go.onclick = () => start(false);
    const rnd = document.createElement('button');
    rnd.className = 'wbtn primary hero';
    rnd.innerHTML = `${esc(t('랜덤으로 시작'))}<small>${esc(`+${tt`${AUG.randomGold}원`}`)}</small>`;
    rnd.onclick = () => start(true);
    row.append(go, rnd);
    this.el.append(head, note, tabRow, grid, this.info, row);
    this.sync();
  }

  private sync() {
    for (const [r, b] of this.tabs) b.classList.toggle('on', r === this.region);
    for (const g of AUG_GENERALS) {
      const b = this.tiles.get(g.name)!;
      b.classList.toggle('on', g.name === this.picked);
      b.hidden = g.region !== this.region; // (.augtile is display: flex !important: [hidden] has its own rule)
    }
    const g = AUG_GENERALS.find((x) => x.name === this.picked)!;
    this.info.innerHTML = `<b>${esc(td(g.name))}</b> · ${g.trait.map((b) => esc(blockText(b))).join(', ')}`;
  }

  private hide() {
    this.shown = false;
    this.el.style.display = 'none';
  }

  /** Every refresh: open while the general is not picked (and I am a player). */
  update(want: boolean) {
    if (want && !this.shown) {
      this.shown = true;
      this.el.style.display = '';
    } else if (!want && this.shown) this.hide();
    if (this.shown && !this.client.net) this.client.holdUntil = performance.now() + 5000;
  }
}

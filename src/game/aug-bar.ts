// 증강 개인: the gold bar (the 개인 mode's look: the coin and the gold, then two buttons) and its two panels.
//   장수 강화: the general's four tracks (attack, attack speed, crit chance, crit damage): level, effect, next cost.
//   증강 구매: an offer of a chosen rarity for gold (silver / gold / prism, each price rising with each purchase of it).
// Gold comes from kills (src/sim/aug.ts); the commands are augUp { k } and augBuy { r }. Panels open over the map (PC: above the
// bar; phone: a bottom sheet above it) and close on a tap outside.
import { AUG } from '../../config/augment';
import { augBuyCost, augUpCost } from '../sim/aug';
import { t, tt } from '../i18n';
import type { Client } from './client';

export const TRACKS = [
  { k: 0, name: '공격력 강화' },
  { k: 1, name: '공격 속도 강화' },
  { k: 2, name: '치명타 확률 강화' },
  { k: 3, name: '치명타 피해 강화' },
] as const;
const RARITIES = [
  { r: 'silver', name: '실버' },
  { r: 'gold', name: '골드' },
  { r: 'prism', name: '프리즘' },
] as const;
export const pct = (v: number) => `${+(v * 100).toFixed(1)}%`;

export function mountAugBar(client: Client, hud: HTMLElement, stage: HTMLElement) {
  const bar = document.createElement('div');
  bar.className = 'agold';
  const gold = document.createElement('div');
  gold.className = 'goldchip';
  gold.dataset.kit = 'coin';
  const upBtn = document.createElement('button');
  upBtn.className = 'wbtn';
  upBtn.dataset.kit = 'upgrade';
  upBtn.textContent = t('장수 강화');
  const buyBtn = document.createElement('button');
  buyBtn.className = 'wbtn';
  buyBtn.dataset.kit = 'draw';
  buyBtn.textContent = t('증강 구매');
  bar.append(gold, upBtn, buyBtn);
  hud.append(bar);
  const pop = document.createElement('div');
  pop.className = 'augpop';
  pop.style.display = 'none';
  stage.append(pop);
  let open: 'up' | 'buy' | '' = '';
  let key = '';

  const show = (w: 'up' | 'buy' | '') => {
    open = w;
    pop.style.display = w ? '' : 'none';
    upBtn.classList.toggle('on', w === 'up');
    buyBtn.classList.toggle('on', w === 'buy');
    key = '';
  };
  upBtn.onclick = () => show(open === 'up' ? '' : 'up');
  buyBtn.onclick = () => show(open === 'buy' ? '' : 'buy');
  document.addEventListener('pointerdown', (e) => {
    const el = e.target as HTMLElement;
    if (open && !pop.contains(el) && !bar.contains(el)) show('');
  });
  pop.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-up],button[data-buy]');
    if (!b || b.disabled) return;
    if (b.dataset.up !== undefined) client.send({ t: 'augUp', seat: client.seat, k: Number(b.dataset.up) as 0 | 1 | 2 | 3 });
    else client.send({ t: 'augBuy', seat: client.seat, r: b.dataset.buy as 'silver' | 'gold' | 'prism' });
    if (b.dataset.buy !== undefined) show(''); // (the offer opens: the panel steps aside)
  };

  /** Every refresh: the gold, and the open panel's rows. The rows (and their buttons) are rebuilt only when a level /
   *  purchase changes, never on a gold change (a kill): a button replaced under a finger loses the tap on iOS. The gold
   *  only switches the buttons' disabled state in place. */
  return (on: boolean) => {
    const ag = client.sim.ag;
    bar.style.display = on && ag?.gen ? '' : 'none';
    if (!on || !ag) return show('');
    const g = ag.gold ?? 0;
    if (gold.dataset.v !== String(g)) {
      gold.dataset.v = String(g);
      gold.innerHTML = tt`<b class="coin">${g}</b><i>원</i>`;
    }
    if (!open) return;
    const up = ag.up ?? [0, 0, 0, 0];
    const bn = ag.buyC ?? [0, 0, 0];
    const k = `${open}|${up.join(',')}|${bn.join(',')}|${ag.off ? 1 : 0}`;
    if (k !== key) {
      key = k;
      build(up, bn);
    }
    pop.querySelectorAll<HTMLButtonElement>('button[data-cost]').forEach((b) => {
      const off = b.dataset.cost === '' || g < Number(b.dataset.cost);
      if (b.disabled !== off) b.disabled = off;
    });
  };

  function build(up: number[], bn: number[]) {
    if (open === 'up') {
      pop.innerHTML =
        `<h3>${t('장수 강화')}</h3>` +
        TRACKS.map(({ k: i, name }) => {
          const lv = up[i] ?? 0;
          const u = AUG.up[i];
          const cost = augUpCost(lv, i);
          const eff = `+${pct(lv * u.v)}`;
          const label = cost === null ? t('최대') : tt`${cost}원`;
          return `<div class="augprow"><b>${t(name)}</b><span class="lv">${tt`Lv ${lv}`}</span><em>${eff}</em><button class="wbtn sm" data-up="${i}" data-cost="${cost ?? ''}">${label}</button></div>`;
        }).join('');
    } else {
      pop.innerHTML =
        `<h3>${t('증강 구매')}</h3>` +
        RARITIES.map(({ r, name }, i) => {
          const cost = augBuyCost(bn[i] ?? 0, r);
          return `<div class="augprow r-${r}"><b>${t(name)}</b><span class="lv">${tt`${bn[i] ?? 0}번 구매`}</span><button class="wbtn sm" data-buy="${r}" data-cost="${cost}">${tt`${cost}원`}</button></div>`;
        }).join('');
    }
  }
}

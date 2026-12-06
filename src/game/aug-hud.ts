// 증강 개인: the mode's HUD (everything else is hidden: body.augmode) and the mount of the pick screen and card panel.
// Round + enemies, castle HP, the general with its trait, the target toggle, rerolls, and a collapsible list of the
// picked augments with quest progress bars and the element set progress.
import { AUG, AUG_BLOCK, AUG_GENERALS, type AugElem } from '../../config/augment';
import { BALANCE } from '../../config/balance';
import { AUG_CARD } from '../sim/aug';
import { castleHpOf, getDef } from '../sim';
import { t, td, tt } from '../i18n';
import type { Client } from './client';
import { AugCards, ELEM_NAME } from './aug-cards';
import { AugPick } from './aug-pick';
import { augIcon, RARITY_CLASS } from './augicons';
import { blockText, cardText, loadAugText, questOf } from './aug-text';
import { portraitUrl } from './unitcard';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const ELEMS: AugElem[] = ['fire', 'frost', 'poison', 'bolt'];

/** A quest card's progress [now, goal] (goal 0: no bar). */
function progress(id: string, n: number | undefined, q: Record<string, number>, sn: Record<string, number>): [number, number] | null {
  switch (id) {
    case 'hundred': return [q.hits ?? 0, sn.hundred ?? n ?? 600];
    case 'seven': return [q.bossKills ?? 0, 7];
    case 'samgo': return [q.skips ?? 0, 3];
    case 'critquest': return [q.crits ?? 0, sn.critquest ?? n ?? 300];
    case 'roundquest': return [q.cleanRounds ?? 0, sn.roundquest ?? n ?? 5];
    default: return null; // 만인적: no bar
  }
}

export function mountAugUi(client: Client) {
  const stage = document.getElementById('stage')!;
  const root = document.createElement('div');
  root.id = 'augui';
  const pick = new AugPick(client);
  const cards = new AugCards(client);
  const hud = document.createElement('div');
  hud.className = 'aughud';
  const stats = document.createElement('div');
  stats.className = 'augstats';
  const gen = document.createElement('div');
  gen.className = 'auggen';
  const seg = document.createElement('div');
  seg.className = 'augseg';
  const segBtns = [t('맨 앞'), t('체력 높은 적'), t('보스')].map((label, i) => {
    const b = document.createElement('button');
    b.className = 'wbtn sm';
    b.textContent = label;
    b.onclick = () => client.send({ t: 'augTarget', seat: client.seat, mode: i as 0 | 1 | 2 });
    return b;
  });
  seg.append(...segBtns);
  seg.title = t('공격 대상');
  const rr = document.createElement('span');
  rr.className = 'augrr';
  const listBtn = document.createElement('button');
  listBtn.className = 'wbtn sm';
  const list = document.createElement('div');
  list.className = 'auglist';
  let open = false;
  listBtn.onclick = () => ((open = !open), (lastList = ''));
  hud.append(stats, gen, seg, rr, listBtn, list);
  root.append(hud, pick.el, cards.el);
  stage.append(root);
  void loadAugText().then(() => (lastList = ''));

  let lastGen = '';
  let lastList = '';
  function refresh() {
    const s = client.sim;
    const ag = s.ag;
    document.body.classList.toggle('augmode', !!ag);
    root.style.display = ag ? '' : 'none';
    if (!ag) return;
    const player = !client.spectating;
    pick.update(player && !ag.gen);
    root.classList.toggle('picking', player && !ag.gen);
    cards.update(player);
    // round, enemies, castle
    const hp = Math.max(0, castleHpOf(s, 0));
    const left = s.enemies.reduce((n, e) => n + (e.hp > 0 ? 1 : 0), 0);
    stats.innerHTML = `<b>${esc(tt`${s.round}라운드`)}</b><span>${esc(tt`적 ${left}`)}</span><span class="augcastle" title="${esc(t('성 체력'))}"><i style="width:${Math.min(100, (hp / BALANCE.castle.hp) * 100).toFixed(1)}%"></i><em>${Math.ceil(hp)}</em></span>`;
    // the general
    if (ag.gen !== lastGen) {
      lastGen = ag.gen;
      const g = AUG_GENERALS.find((x) => x.name === ag.gen);
      const url = ag.gen ? portraitUrl(getDef(`g:${ag.gen}`)) : '';
      gen.title = g ? `${td(g.name)}: ${g.trait.map(blockText).join(', ')}` : '';
      gen.innerHTML = g ? `${url ? `<img src="${url}" alt="" draggable="false">` : ''}<span><b>${esc(td(g.name))}</b><small>${esc(g.trait.map(blockText).join(', '))}</small></span>` : '';
    }
    segBtns.forEach((b, i) => b.classList.toggle('on', ag.tgt === i));
    rr.textContent = tt`리롤 ${ag.rr}`;
    // the picked list
    listBtn.textContent = `${tt`증강 ${ag.cards.length}`} ${open ? '▾' : '▴'}`;
    list.style.display = open ? '' : 'none';
    if (!open) return;
    const key = `${ag.cards.join(',')}|${JSON.stringify(ag.q)}|${JSON.stringify(ag.sn)}`;
    if (key === lastList) return;
    lastList = key;
    const sets = new Map<AugElem, number>();
    const rows = ag.cards.map((id) => {
      const c = AUG_CARD[id];
      for (const e of c.tags ?? []) sets.set(e, (sets.get(e) ?? 0) + 1);
      const tx = cardText(c);
      const qb = questOf(c);
      const pg = qb ? progress(qb.id, qb.n, ag.q, ag.sn) : null;
      const bar = pg ? `<span class="augbar"><i style="width:${Math.min(100, (pg[0] / pg[1]) * 100).toFixed(0)}%"></i><em>${Math.min(pg[0], pg[1])}/${pg[1]}</em></span>` : qb ? `<span class="augbar none"><em>${Math.floor(ag.q.kills ?? 0)}</em></span>` : '';
      return `<div class="augrowi ${RARITY_CLASS[c.r]}" title="${esc(tx.name + ' · ' + tx.reward.replace(/\n/g, ', '))}">${augIcon(AUG_BLOCK[(qb ?? c.b[0]).id].icon)}<span><b>${esc(tx.name)}</b>${bar}</span></div>`;
    });
    const setsHtml = ELEMS.map((e) => `<span class="augchip el-${e}${(sets.get(e) ?? 0) >= AUG.setNeed ? ' done' : ''}">${esc(t(ELEM_NAME[e]))} ${Math.min(sets.get(e) ?? 0, AUG.setNeed)}/${AUG.setNeed}</span>`).join('');
    list.innerHTML = `<div class="augsets">${setsHtml}</div>${rows.join('') || `<p class="augnone">${esc(t('아직 고른 증강이 없습니다'))}</p>`}`;
  }
  setInterval(refresh, 100);
  refresh();
}

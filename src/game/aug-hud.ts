// 증강 개인: the mode's HUD (everything else is hidden: body.augmode) and the mount of the pick screen and card panel.
// Round + enemies, castle HP, the general with its trait, the target toggle, rerolls, and a collapsible list of the
// picked augments with quest progress bars, the synergy tags' progress (tap a row: its tiers) and the combo 도감;
// the "조합 발견!" banner (aug-dex.ts).
import { AUG_COMBOS, AUG_GENERALS } from '../../config/augment';
import { BALANCE } from '../../config/balance';
import { AUG_CARD } from '../sim/aug';
import { castleHpOf, getDef } from '../sim';
import { t, td, tt } from '../i18n';
import type { Client } from './client';
import { AugCards, questProgress } from './aug-cards';
import { ComboBanner, ComboDex, synRowsHtml } from './aug-dex';
import { tagCounts } from '../sim/aug/synergy';
import { fetchAugCombos } from './achieve-ui';
import { ROOM_SERVER } from './lobby';
import { AugPick } from './aug-pick';
import { cardIcon, RARITY_CLASS } from './augicons';
import { blockText, cardText, loadAugText, questOf } from './aug-text';
import { portraitUrl } from './unitcard';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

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
  // synergy rows (tap: the tier texts), the combo 도감, the "조합 발견!" banner
  let openTag = '';
  const banner = new ComboBanner();
  const dex = new ComboDex();
  let ever: string[] = [];
  list.onclick = (e) => {
    const el = e.target as HTMLElement;
    const row = el.closest<HTMLElement>('[data-tag]');
    if (row) ((openTag = openTag === row.dataset.tag ? '' : row.dataset.tag!), (lastList = ''));
    if (el.closest('.augdexbtn')) {
      dex.open();
      void fetchAugCombos(ROOM_SERVER).then((k) => (ever = k));
    }
  };
  client.onEvents((ev) => {
    if (client.spectating) return;
    for (const x of ev) if (x.e === 'augCombo') banner.show(x.id);
  });
  if (import.meta.env.DEV) Object.assign(window, { __augCombo: (id: string) => banner.show(id), __augList: (tag = '', dexOpen = false) => ((open = true), (openTag = tag), (lastList = ''), dexOpen && dex.open()) });
  // the top row (round / enemies / castle, the general) and the rest (target, rerolls, augment list); a phone / narrow
  // screen shows the row as a slim bar and the rest as a dropdown opened by the portrait, a wide one shows all of it
  // in the side margin (style.css .aughud)
  const top = document.createElement('div');
  top.className = 'augtop';
  top.append(stats, gen);
  const more = document.createElement('div');
  more.className = 'augmore';
  more.append(seg, rr, listBtn, list);
  top.onclick = () => hud.classList.toggle('xopen'); // (the status bar itself: the portrait is only shown on a wide screen)
  document.addEventListener('pointerdown', (e) => {
    if (hud.classList.contains('xopen') && !hud.contains(e.target as Node) && !(e.target as HTMLElement).closest('.topbar .chips')) hud.classList.remove('xopen');
  });
  hud.append(top, more);
  root.append(hud, pick.el, cards.el, dex.el, banner.el);
  stage.append(root);
  void loadAugText().then(() => (lastList = ''));

  let chipsBound = false;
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
    // the top row's 2배속 / 다음 웨이브 / 메뉴 are the game's own controls (ui.ts: same behaviour); on a phone 다음 웨이브 lives in
    // the menu, here it is lifted next to 메뉴 (the phone layout puts it back when it re-lays out; this puts it up again)
    if (!chipsBound) {
      // the game's own top bar: tapping its chips (round / castle / enemies) opens the dropdown
      const chips = document.querySelector('.topbar .chips');
      if (chips) (chips.addEventListener('click', () => hud.classList.toggle('xopen')), (chipsBound = true));
    }
    const menuBtn = document.querySelector('.topbar .icons .menubtn');
    const next = document.querySelector<HTMLElement>('.nextbtn');
    if (menuBtn && next && next.parentElement !== menuBtn.parentElement) menuBtn.parentElement!.insertBefore(next, menuBtn);
    cards.update(player);
    // round, enemies, castle
    const hp = Math.max(0, castleHpOf(s, 0));
    const left = s.enemies.reduce((n, e) => n + (e.hp > 0 ? 1 : 0), 0);
    stats.innerHTML = `<b>${esc(tt`${s.round}라운드`)}</b><span>${esc(tt`적 ${left}`)}</span><span class="augcastle" title="${esc(t('성 체력'))}"><i style="width:${Math.min(100, (hp / BALANCE.castle.hp) * 100).toFixed(1)}%"></i><em>${Math.ceil(hp)}</em></span><i class="augcaret" aria-hidden="true">▾</i>`;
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
    dex.update(new Set([...(ag.combos ?? []), ...ever]));
    // the picked list
    listBtn.textContent = `${tt`증강 ${ag.cards.length}`} ${open ? '▾' : '▴'}`;
    list.style.display = open ? '' : 'none';
    if (!open) return;
    const key = `${ag.cards.join(',')}|${JSON.stringify(ag.q)}|${JSON.stringify(ag.sn)}|${openTag}|${(ag.combos ?? []).length}`;
    if (key === lastList) return;
    lastList = key;
    const rows = ag.cards.map((id) => {
      const c = AUG_CARD[id];
      const tx = cardText(c);
      const qb = questOf(c);
      const pg = qb ? questProgress(qb.id, qb.n, ag.q, ag.sn) : null;
      const bar = pg ? `<span class="augbar"><i style="width:${Math.min(100, (pg[0] / pg[1]) * 100).toFixed(0)}%"></i><em>${Math.min(pg[0], pg[1])}/${pg[1]}</em></span>` : qb ? `<span class="augbar none"><em>${Math.floor(ag.q.kills ?? 0)}</em></span>` : '';
      return `<div class="augrowi ${RARITY_CLASS[c.r]}" title="${esc(tx.name + ' · ' + tx.reward.replace(/\n/g, ', '))}">${cardIcon((qb ?? c.b[0]).id, 128)}<span><b>${esc(tx.name)}</b>${bar}</span></div>`;
    });
    const counts = (ag.synN ?? tagCounts(ag.cards)) as Record<string, number>;
    const found = (ag.combos ?? []).length;
    const dexBtn = `<button class="wbtn sm augdexbtn">${esc(t('조합 도감'))} ${found}/${AUG_COMBOS.length}</button>`;
    list.innerHTML = `<div class="augsyns">${synRowsHtml(counts, ag.syn ?? {}, openTag)}</div>${dexBtn}${rows.join('') || `<p class="augnone">${esc(t('아직 고른 증강이 없습니다'))}</p>`}`;
  }
  setInterval(refresh, 100);
  refresh();
}

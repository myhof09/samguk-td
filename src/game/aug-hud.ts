// 증강 개인: the mode's HUD (everything else is hidden: body.augmode) and the mount of the pick screen and card panel.
// Round + enemies, castle HP, the general with its trait, the target toggle, rerolls, and a collapsible list of the
// picked augments with quest progress bars, the synergy tags' progress (tap a row: its tiers) and the combo 도감;
// the "조합 발견!" banner (aug-dex.ts).
import { AUG_GENERALS } from '../../config/augment';
import { BALANCE } from '../../config/balance';
import { AUG_CARD } from '../sim/aug';
import { castleHpOf, getDef } from '../sim';
import { t, td, tt } from '../i18n';
import type { Client } from './client';
import { AugCards, cardFaceEl, questProgress } from './aug-cards';
import { ComboBanner } from './aug-dex';
import type { AugTag } from '../../config/augment';
import { AugPick } from './aug-pick';
import { mountAugBar } from './aug-bar';
import { cardIcon, RARITY_CLASS } from './augicons';
import { chg } from './aug-nums';
import { blockText, cardText, loadAugText, questOf } from './aug-text';
import { portraitUrl } from './unitcard';
import { AUG_SYNERGY } from '../../config/augment';
import { nextNeed, tagCounts, tierOf } from '../sim/aug/synergy';
import { TAG_ICON, tagName } from './aug-syn';

/** The synergy progress over the picked list (2026-12-11): a chip per tag held - its icon, cards / the next tier's need
 *  (the count alone at the top tier) and a pip per tier (lit = reached). The highest tiers first. */
function synRow(cards: string[]): string {
  const n = tagCounts(cards);
  const tags = (Object.keys(n) as AugTag[]).sort((a, b) => tierOf(b, n[b]!) - tierOf(a, n[a]!) || n[b]! - n[a]!);
  if (!tags.length) return '';
  const chip = (tag: AugTag) => {
    const k = n[tag]!;
    const tier = tierOf(tag, k);
    const need = nextNeed(tag, k);
    const pips = AUG_SYNERGY[tag].tiers.map((_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('');
    return `<span class="augchip tg tg-${tag}${tier ? ' lit' : ''}" title="${esc(tagName(tag))}">${cardIcon(TAG_ICON[tag], 128)}<span>${esc(tagName(tag))} <b>${need ? `${k}/${need}` : k}</b></span><em class="augpips">${pips}</em></span>`;
  };
  return `<div class="augsyn">${tags.map(chip).join('')}</div>`;
}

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
  // the top bar's 증강 button (2026-12-09, the user: right of the enemies chip): opens the picked list (the dropdown with it)
  const topBtn = document.createElement('button');
  topBtn.className = 'wbtn sm augtopbtn';
  topBtn.onclick = (e) => {
    e.stopPropagation();
    const shown = open && hud.classList.contains('xopen');
    open = !shown;
    hud.classList.toggle('xopen', !shown);
    lastList = '';
  };
  // the "조합 발견!" banner (the combos found are still recorded in the game: ag.combos, the titles; only the in-game collection view is gone)
  const banner = new ComboBanner();
  // a picked augment's full card: PC hover (beside the panel, never over it), phone tap (tap elsewhere closes)
  let tip: HTMLElement | null = null;
  let tipId = '';
  const hideTip = () => (tip?.remove(), (tip = null), (tipId = ''));
  const showTip = (row: HTMLElement) => {
    const id = row.dataset.aug!;
    const ag = client.sim.ag;
    if (!ag || !AUG_CARD[id]) return;
    if (tipId === id && tip) return;
    hideTip();
    const phone = document.documentElement.classList.contains('phonecam');
    const cw = phone ? Math.min(190, Math.round(window.innerWidth * 0.52)) : 230;
    tip = document.createElement('div');
    tip.className = 'augtip';
    tip.append(cardFaceEl(AUG_CARD[id], ag.q, ag.sn, ag.cards, cw));
    document.body.append(tip);
    tipId = id;
    const r = tip.getBoundingClientRect();
    const pr = list.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    let x: number;
    if (phone) x = Math.round((window.innerWidth - r.width) / 2);
    else x = pr.right + 10 + r.width <= window.innerWidth - 6 ? pr.right + 10 : Math.max(6, pr.left - 10 - r.width);
    const y = Math.max(8, Math.min(window.innerHeight - r.height - 8, phone ? rr.bottom + 8 : rr.top - r.height / 2));
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  list.addEventListener('pointerover', (e) => {
    if ((e as PointerEvent).pointerType === 'touch') return;
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-aug]');
    if (row) showTip(row);
    else hideTip();
  });
  list.addEventListener('pointerleave', (e) => (e as PointerEvent).pointerType !== 'touch' && hideTip());
  list.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-aug]');
    if (row && document.documentElement.classList.contains('phonecam')) (e.stopPropagation(), tipId === row.dataset.aug ? hideTip() : showTip(row));
  });
  document.addEventListener('pointerdown', (e) => {
    if (tip && !tip.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[data-aug]')) hideTip();
  });
  client.onEvents((ev) => {
    if (client.spectating) return;
    for (const x of ev) if (x.e === 'augCombo') banner.show(x.id);
    else if (x.e === 'augSyn') banner.show({ tag: x.tag as AugTag, tier: x.tier });
  });
  if (import.meta.env.DEV) Object.assign(window, { __augCombo: (id: string) => banner.show(id), __augList: () => ((open = true), (lastList = '')) });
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
    if (hud.classList.contains('xopen') && !hud.contains(e.target as Node) && !(e.target as HTMLElement).closest('.topbar .chips, .augtopbtn')) hud.classList.remove('xopen');
  });
  hud.append(top, more);
  root.append(hud, pick.el, cards.el, banner.el);
  stage.append(root);
  const barUpdate = mountAugBar(client, document.getElementById('hud') ?? stage, root);
  void loadAugText().then(() => (lastList = ''));

  let chipsBound = false;
  let lastGen = '';
  let lastList = '';
  function refresh() {
    const s = client.sim;
    const ag = s.ag;
    document.body.classList.toggle('augmode', !!ag);
    root.style.display = ag ? '' : 'none';
    if (!ag) return ((topBtn.style.display = 'none'), barUpdate(false)); // (the gold bar / 증강 button sit in the game's own bars: hidden outside 증강 개인)
    const player = !client.spectating;
    pick.update(player && !ag.gen);
    root.classList.toggle('picking', player && !ag.gen);
    // the top row's 2배속 / 다음 웨이브 / 메뉴 are the game's own controls (ui.ts: same behaviour); on a phone 다음 웨이브 lives in
    // the menu, here it is lifted next to 메뉴 (the phone layout puts it back when it re-lays out; this puts it up again)
    if (!chipsBound) {
      // the game's own top bar: tapping its chips (round / castle / enemies) opens the dropdown
      const chips = document.querySelector('.topbar .chips');
      if (chips) (chips.addEventListener('click', () => (hud.classList.toggle('xopen') && ((open = true), (lastList = '')))), chips.after(topBtn), (chipsBound = true)); // (opening shows the picked list too)
    }
    const menuBtn = document.querySelector('.topbar .icons .menubtn');
    const next = document.querySelector<HTMLElement>('.nextbtn');
    if (menuBtn && next && next.parentElement !== menuBtn.parentElement) menuBtn.parentElement!.insertBefore(next, menuBtn);
    cards.update(player);
    barUpdate(player && !!ag.gen);
    // round, enemies, castle
    const hp = Math.max(0, castleHpOf(s, 0));
    const left = s.enemies.reduce((n, e) => n + (e.hp > 0 ? 1 : 0), 0);
    // (in place: the bar is tapped to open the dropdown; elements replaced under a finger lose the tap on iOS)
    if (!stats.firstChild) stats.innerHTML = `<b></b><span></span><span class="augdice" title="${esc(t('주사위'))}"></span><span class="augcastle" title="${esc(t('성 체력'))}"><i></i><em></em></span><i class="augcaret" aria-hidden="true">▾</i>`;
    const [rd, en, dice, castle] = stats.children as unknown as HTMLElement[];
    const put = (e: Element, v: string) => e.textContent !== v && (e.textContent = v);
    put(rd, tt`${s.round}라운드`);
    put(en, tt`적 ${left}`);
    // 주사위: this round's roll, as a change from normal (🎲 +40%)
    const rolled = (ag.st.dice ?? 0) > 0 && ag.rd.dice > 0;
    dice.style.display = rolled ? '' : 'none';
    if (rolled) put(dice, `🎲 ${chg(ag.rd.dice)}`);
    (castle.firstElementChild as HTMLElement).style.width = `${Math.min(100, (hp / BALANCE.castle.hp) * 100).toFixed(1)}%`;
    put(castle.lastElementChild!, String(Math.ceil(hp)));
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
    const tb = tt`증강 ${ag.cards.length}`;
    if (topBtn.textContent !== tb) topBtn.textContent = tb;
    topBtn.classList.toggle('on', open && hud.classList.contains('xopen'));
    topBtn.style.display = player ? '' : 'none';
    list.style.display = open ? '' : 'none';
    if (!open) return;
    // the rows are rebuilt only when the cards change (a row replaced under a finger loses the tap on iOS); the quest bars
    // move in place
    const key = ag.cards.join(',');
    if (key !== lastList) {
      lastList = key;
      const rows = ag.cards.map((id) => {
        const c = AUG_CARD[id];
        const qb = questOf(c);
        return `<div class="augrowi ${RARITY_CLASS[c.r]}" data-aug="${esc(id)}">${cardIcon((qb ?? c.b[0]).id, 128)}<span><b>${esc(cardText(c).name)}</b>${qb ? '<span class="augbar"><i></i><em></em></span>' : ''}</span></div>`;
      });
      list.innerHTML = synRow(ag.cards) + (rows.join('') || `<p class="augnone">${esc(t('아직 고른 증강이 없습니다'))}</p>`);
    }
    for (const row of list.querySelectorAll<HTMLElement>('[data-aug]')) {
      const bar = row.querySelector<HTMLElement>('.augbar');
      const qb = bar && questOf(AUG_CARD[row.dataset.aug!]);
      if (!bar || !qb) continue;
      const pg = questProgress(qb.id, qb.n, ag.q, ag.sn);
      bar.classList.toggle('none', !pg);
      const w = pg ? `${Math.min(100, (pg[0] / pg[1]) * 100).toFixed(0)}%` : '0%';
      const txt = pg ? `${Math.min(pg[0], pg[1])}/${pg[1]}` : `${Math.floor(ag.q.kills ?? 0)}`;
      const i = bar.firstElementChild as HTMLElement;
      const em = bar.lastElementChild as HTMLElement;
      if (i.style.width !== w) i.style.width = w;
      if (em.textContent !== txt) em.textContent = txt;
    }
  }
  setInterval(refresh, 100);
  refresh();
}

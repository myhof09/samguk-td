// Local skill sandbox (?sandbox=1, offline, not linked from the menu): place any general or soldier,
// spawn enemies or a boss into loop A and watch the skills. Natural waves are off, the castle never falls.

import { BALANCE, CATEGORIES, type EnemyTier } from '../../config/balance';
import { allDefs, botGame, enemyMaxHp, GEO, isValidCell, pointAt, unitAtCell, type Enemy } from '../sim';
import type { Client } from './client';

export function mountSandbox(client: Client) {
  const box = document.createElement('div');
  box.id = 'sandbox';
  box.innerHTML = `
    <b>스킬 샌드박스</b>
    <select id="sbdef"></select>
    <label>칸 <input id="sbcell" type="number" min="0" max="${GEO.cellCount - 1}" value="0" style="width:3.5em"></label>
    <button id="sbput">A팀에 배치</button>
    <button id="sbclear">유닛 모두 제거</button>
    <span class="sep"></span>
    <button data-spawn="normal:10">적 10</button>
    <button data-spawn="elite:4">정예 4</button>
    <button data-spawn="legend:2">전설 2</button>
    <button data-spawn="boss:1">보스</button>
    <button id="sbkill">적 제거</button>
    <span class="sep"></span>
    <button id="sbhash">결정성 검사</button>
    <span id="sbout" class="dim"></span>`;
  document.body.prepend(box);
  const sel = box.querySelector<HTMLSelectElement>('#sbdef')!;
  for (const d of allDefs().sort((a, b) => b.tier - a.tier || a.category.localeCompare(b.category))) {
    const o = document.createElement('option');
    o.value = d.key;
    o.textContent = `${d.name} (${['일반', '숙련', '정예', '희귀', '전설', '고대'][d.tier]})`;
    sel.append(o);
  }
  const cellIn = box.querySelector<HTMLInputElement>('#sbcell')!;
  const out = box.querySelector<HTMLSpanElement>('#sbout')!;

  box.querySelector<HTMLButtonElement>('#sbput')!.onclick = () => {
    const s = client.sim;
    const cell = Number(cellIn.value);
    if (!isValidCell(GEO, cell)) return;
    s.units = s.units.filter((u) => u !== unitAtCell(s, 0, cell));
    s.units.push({ id: s.nextId++, team: 0, def: sel.value, cell, slot: -1, cooldown: 0, born: s.round });
    cellIn.value = String((cell + 1) % GEO.cellCount);
  };
  box.querySelector<HTMLButtonElement>('#sbclear')!.onclick = () => (client.sim.units = []);
  box.querySelector<HTMLButtonElement>('#sbkill')!.onclick = () => (client.sim.enemies = []);
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-spawn]')) {
    b.onclick = () => {
      const [tier, n] = b.dataset.spawn!.split(':') as [EnemyTier, string];
      const s = client.sim;
      for (let i = 0; i < Number(n); i++) {
        const dist = i * 0.8;
        const p = pointAt(GEO.paths[0], dist);
        const hp = enemyMaxHp(Math.max(1, s.round), tier);
        const e: Enemy = {
          id: s.nextId++,
          side: 0,
          tier,
          category: CATEGORIES[i % CATEGORIES.length],
          faction: 0,
          hp,
          maxHp: hp,
          dist,
          x: p.x,
          y: p.y,
          area: p.area,
          slowTicks: 0,
          slow: 0,
        };
        s.enemies.push(e);
      }
    };
  }
  box.querySelector<HTMLButtonElement>('#sbhash')!.onclick = () => {
    out.textContent = '계산 중…';
    setTimeout(() => {
      const t0 = performance.now();
      const r = botGame(12345);
      out.textContent = `seed 12345 · ${r.round}라운드 · hash ${r.hash} · ${Math.round(performance.now() - t0)} ms`;
    }, 30);
  };

  // no natural waves, the castle never falls, plenty of coins
  setInterval(() => {
    const s = client.sim;
    s.wave = [];
    s.castleHp = BALANCE.castle.hp;
    if (s.phase === 'lost') s.phase = 'running';
    for (const T of s.teams) T.coins = Math.max(T.coins, 999);
  }, 200);
}

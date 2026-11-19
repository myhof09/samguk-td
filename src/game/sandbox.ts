// Local skill sandbox (?sandbox=1, offline, not linked from the menu): place any general or soldier,
// spawn enemies or a boss into loop A and watch the skills. Natural waves are off, the castle never falls.

import { BALANCE, CATEGORIES, type EnemyTier } from '../../config/balance';
import { allDefs, botGame, duelGame, mythGame, createSim, enemyMaxHp, GEO, getDef, hashState, isValidCell, pointAt, step, unitAtCell, type Enemy } from '../sim';
import type Phaser from 'phaser';
import type { Client } from './client';
import { audio } from './audio';
import { t, td, tt } from '../i18n';

interface CapOpts {
  cells?: number[];
  allies?: [string, number][];
  roundTick?: number;
  tier?: EnemyTier;
  n?: number;
  d0?: number;
  gap?: number;
  hpMul?: number;
  ticksPerFrame?: number;
  crop?: [number, number, number, number];
  scale?: number;
  awaken?: boolean; // the general's weapon awakened (its awakened skill goes off)
}

export function mountSandbox(client: Client) {
  const box = document.createElement('div');
  box.id = 'sandbox';
  box.innerHTML = tt`
    <b>스킬 샌드박스</b>
    <select id="sbdef" class="uisel"></select>
    <label>칸 <input id="sbcell" type="number" min="0" max="${GEO.cellCount - 1}" value="0" style="width:3.5em"></label>
    <button class="wbtn sm" id="sbput">A팀에 배치</button>
    <button class="wbtn sm" id="sbclear">유닛 모두 제거</button>
    <span class="sep"></span>
    <button class="wbtn sm" data-spawn="normal:10">적 10</button>
    <button class="wbtn sm" data-spawn="elite:4">정예 4</button>
    <button class="wbtn sm" data-spawn="legend:2">전설 2</button>
    <button class="wbtn sm" data-spawn="boss:1">보스</button>
    <button class="wbtn sm" id="sbkill">적 제거</button>
    <span class="sep"></span>
    <button class="wbtn sm" id="sbhash">결정성 검사</button>
    <span id="sbout" class="dim"></span>`;
  document.body.prepend(box);
  const sel = box.querySelector<HTMLSelectElement>('#sbdef')!;
  for (const d of allDefs().sort((a, b) => b.tier - a.tier || a.category.localeCompare(b.category))) {
    const o = document.createElement('option');
    o.value = d.key;
    o.textContent = `${td(d.name)} (${[t('일반'), t('숙련'), t('정예'), t('희귀'), t('전설'), t('고대')][d.tier]})`;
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
    out.textContent = t('계산 중…');
    setTimeout(() => {
      const t0 = performance.now();
      const r = botGame(12345);
      const dg = duelGame(12345); // 1인 + 일기토
      const mg = mythGame(12345); // 1인 + 신화
      out.textContent = tt`seed 12345 · ${r.round}라운드 · hash ${r.hash} · 일기토 ${dg.hash} · 신화 ${mg.hash} · ${Math.round(performance.now() - t0)} ms`;
    }, 30);
  };

  // capture helper for docs (GIFs / clips): pauses the clock, places `def`, spawns enemies, then steps the sim
  // and the renderer by hand and returns cropped frames as data URLs (window.__cap in the console)
  (window as unknown as { __cap: unknown }).__cap = async (def: string, frames = 16, o: CapOpts = {}) => {
    const g = (window as unknown as { __game: Phaser.Game }).__game;
    const sc = g.scene.getScene('game');
    const s = client.sim;
    client.stop();
    s.units = [];
    s.enemies = [];
    s.fires = [];
    if (o.roundTick !== undefined) s.roundTick = o.roundTick;
    const T0 = s.teams[0];
    if (o.awaken) T0.awakened = [...(T0.awakened ?? []), getDef(def).name];
    else T0.awakened = [];
    for (const cell of o.cells ?? [14]) s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: s.round });
    for (const [d, cell] of o.allies ?? []) s.units.push({ id: s.nextId++, team: 0, def: d, cell, slot: -1, cooldown: 0, born: s.round });
    const tier = o.tier ?? 'normal';
    for (let i = 0; i < (o.n ?? 8); i++) {
      const dist = (o.d0 ?? 0) + i * (o.gap ?? 0.7);
      const p = pointAt(GEO.paths[0], dist);
      const hp = enemyMaxHp(Math.max(1, s.round), tier) * (o.hpMul ?? 30);
      s.enemies.push({ id: s.nextId++, side: 0, tier, category: CATEGORIES[i % 5], faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 });
    }
    const out: string[] = [];
    let t = Math.max(g.loop.now, sc.time.now) + 50;
    const crop = o.crop ?? [80, 80, 470, 370];
    for (let f = 0; f < frames; f++) {
      for (let k = 0; k < (o.ticksPerFrame ?? 1); k++) client.update(50);
      t += 50;
      const img = await new Promise<HTMLImageElement>((res) => {
        g.renderer.snapshotArea(crop[0], crop[1], crop[2], crop[3], (im) => res(im as HTMLImageElement));
        g.step(t, 50);
      });
      const cv = document.createElement('canvas');
      const k2 = o.scale ?? 0.6;
      cv.width = Math.round(crop[2] * k2);
      cv.height = Math.round(crop[3] * k2);
      const cx = cv.getContext('2d')!;
      cx.imageSmoothingEnabled = false;
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      out.push(cv.toDataURL('image/webp', 0.85));
    }
    return out;
  };

  // clips with sound (audio.monitor) and custom spawns from the console
  Object.assign(window, { __audio: audio, __geo: GEO, __pointAt: pointAt, __sim: { createSim, step, hashState, pointAt, GEO } });

  // no natural waves, the castle never falls, plenty of coins
  setInterval(() => {
    const s = client.sim;
    s.wave = [];
    s.castleHp = BALANCE.castle.hp;
    if (s.phase === 'lost') s.phase = 'running';
    for (const T of s.teams) T.coins = Math.max(T.coins, 999);
  }, 200);
}

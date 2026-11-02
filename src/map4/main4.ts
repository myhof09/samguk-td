// ?map4: the 4-player co-op map prototype (map only, no gameplay). Not reachable from the normal game.
// Camera: my zone big, or 전체 보기; a marker per zone walks its route at a normal enemy's speed (2 tiles/s) to show the
// 1.5 laps and the shared road.

import Phaser from 'phaser';
import { BALANCE } from '../../config/balance';
import { drawMap4, layout4, preloadArt4, TEAM4 } from './art4';
import { MAP4, type P } from './geo4';

const T = 48; // tile px
const M = 1; // margin tiles
const SPEED = BALANCE.enemies.speed.normal; // tiles/s

function at(path: P[], d: number): P {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const L = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (d <= L) return { x: a.x + ((b.x - a.x) * d) / L, y: a.y + ((b.y - a.y) * d) / L };
    d -= L;
  }
  return path[path.length - 1];
}

class Map4Scene extends Phaser.Scene {
  private view: 0 | 1 | 2 | 3 | 4 = 0; // 0 = 전체 보기
  private world = { W: 0, H: 0 };
  private px!: (x: number) => number;
  private py!: (y: number) => number;
  private markers: { dot: Phaser.GameObjects.Arc; path: P[]; len: number }[] = [];
  private speedK = 1;

  constructor() {
    super('map4');
  }

  preload() {
    preloadArt4(this);
  }

  create() {
    const r = drawMap4(this, MAP4, layout4(MAP4, T, M));
    this.world = { W: r.W, H: r.H };
    this.px = r.px;
    this.py = r.py;
    // labels: zone numbers over the boards, entrance / exit marks, the shared road, the castle
    MAP4.zones.forEach((z, i) => {
      const t = TEAM4[i];
      const cx = r.px(z.ox + MAP4.ringW / 2);
      this.add
        .text(cx, r.py(z.oy + MAP4.ringH / 2), `${z.id}\n${t.name}`, { fontSize: '30px', fontStyle: 'bold', color: '#ffffff', align: 'center', stroke: '#000', strokeThickness: 5 })
        .setOrigin(0.5)
        .setAlpha(0.55)
        .setDepth(5);
      const ent = z.path[1];
      const ex = z.path[z.exitIdx];
      this.add.text(r.px(ent.x), r.py(ent.y) - 4, '입구', { fontSize: '11px', fontStyle: 'bold', color: '#ffd54f', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(6);
      this.add.text(r.px(ex.x), r.py(ex.y) - 4, '출구', { fontSize: '11px', fontStyle: 'bold', color: '#ff8a80', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(6);
      const dot = this.add.circle(0, 0, 7, t.hex).setStrokeStyle(2, 0xffffff).setDepth(7);
      this.markers.push({ dot, path: z.path, len: z.total });
    });
    this.add
      .text(r.px(MAP4.roadX), r.py((MAP4.loop.y0 + MAP4.loop.y1 + 1) / 2), '중앙\n순환로', { fontSize: '12px', fontStyle: 'bold', color: '#e9dcb8', stroke: '#000', strokeThickness: 3, align: 'center' })
      .setOrigin(0.5, 0.5)
      .setDepth(6);
    this.add
      .text(r.px(MAP4.castle.x), r.py(MAP4.castle.y + 1.7), '주성', { fontSize: '14px', fontStyle: 'bold', color: '#fff3c4', stroke: '#000', strokeThickness: 4 })
      .setOrigin(0.5, 0)
      .setDepth(6);
    this.cameras.main.setBackgroundColor('#0d1418');
    this.scale.on('resize', () => this.frame());
    this.frame();
    (window as unknown as { map4: Map4Scene }).map4 = this;
  }

  update(time: number) {
    for (const m of this.markers) {
      const d = ((time / 1000) * SPEED * this.speedK) % (m.len + 3);
      const p = at(m.path, Math.min(d, m.len));
      m.dot.setPosition(this.px(p.x), this.py(p.y));
    }
  }

  setView(v: 0 | 1 | 2 | 3 | 4) {
    this.view = v;
    this.frame();
  }

  setSpeed(k: number) {
    this.speedK = k;
  }

  /** Fit the camera: the whole map, or my zone with its exit road and a tile around it. */
  frame() {
    const cam = this.cameras.main;
    const top = document.querySelector<HTMLElement>('.m4bar')?.offsetHeight ?? 56; // the control bar (wraps on phones)
    const vw = this.scale.width;
    const vh = this.scale.height - top;
    cam.setViewport(0, top, vw, vh);
    let box: { x: number; y: number; w: number; h: number };
    if (!this.view) box = { x: 0, y: 0, w: this.world.W, h: this.world.H };
    else {
      const z = MAP4.zones[this.view - 1];
      const x0 = z.outerLeft ? z.ox - 1 : Math.floor(MAP4.roadX) - 1;
      const x1 = z.outerLeft ? Math.floor(MAP4.roadX) + 2 : z.ox + MAP4.ringW + 1;
      box = { x: this.px(x0), y: this.py(z.oy - 1), w: (x1 - x0) * T, h: (MAP4.ringH + 2) * T };
    }
    const zoom = Math.min(vw / box.w, vh / box.h);
    cam.setZoom(zoom);
    // a zone view stays inside the map (a tall phone screen shows the map below the zone, not empty water above it)
    if (this.view) cam.setBounds(0, 0, this.world.W, this.world.H);
    else cam.removeBounds();
    cam.centerOn(box.x + box.w / 2, box.y + box.h / 2);
  }
}

export function startMap4() {
  document.getElementById('lobby')?.remove();
  document.body.style.margin = '0';
  document.body.style.background = '#0d1418';
  const host = document.getElementById('game') ?? document.body.appendChild(document.createElement('div'));
  host.removeAttribute('style');
  Object.assign(host.style, { position: 'fixed', inset: '0', transform: 'none' });
  // controls: my zone, 전체 보기, the numbers
  const bar = document.createElement('div');
  bar.className = 'm4bar';
  bar.innerHTML = `<b>4인 협동 맵 (미리보기 · 아직 플레이 불가)</b>
    <span class="m4zones">${TEAM4.map((t, i) => `<button class="wbtn sm" data-z="${i + 1}" style="--c:${t.css}">${i + 1} ${t.name}</button>`).join('')}</span>
    <button data-z="0" class="wbtn m4all">전체 보기</button>
    <button data-s="1" class="wbtn m4speed">x1</button><button data-s="4" class="wbtn m4speed">x4</button>
    <button class="wbtn m4info">수치</button>
    <button class="wbtn m4play">연습해 보기</button>
    <button class="wbtn m4back">돌아가기</button>`;
  document.body.append(bar);
  const info = document.createElement('div');
  info.className = 'm4panel';
  const z = MAP4.zones;
  info.innerHTML = `<table><tr><th>구역</th><th>입구까지</th><th>구역 안 (1.5바퀴)</th><th>중앙까지</th><th>중앙 순환로</th><th>주성까지</th><th>전체</th><th>걷는 시간 (2칸/초)</th></tr>${z
    .map(
      (q, i) =>
        `<tr><td style="color:${TEAM4[i].css}">${q.id} ${TEAM4[i].name}</td><td>${q.approach}칸</td><td>${q.inZone}칸</td><td>${q.toCenter}칸</td><td>${q.center}칸</td><td>${q.toCastle}칸</td><td>${q.total}칸</td><td>${(q.total / SPEED).toFixed(1)}초</td></tr>`,
    )
    .join('')}</table><p>공용 칸 ${MAP4.sharedCells.length}개 · 맵 ${MAP4.width} x ${MAP4.height}칸 · 구역마다 7 x 5 = 35칸 · 중앙 순환로 1바퀴 ${MAP4.loop.lap}칸</p>`;
  info.hidden = true;
  document.body.append(info);
  const css = document.createElement('style');
  css.textContent = `
    .m4bar { position: fixed; left: 0; right: 0; top: 0; height: 56px; z-index: 10; display: flex; gap: 6px; align-items: center; flex-wrap: wrap;
      padding: 6px 10px; box-sizing: border-box; background: #2a1d12; border-bottom: 2px solid #8a5a2b; color: #f4e6c4; font: 13px sans-serif; overflow-x: auto; }
    .m4bar b { margin-right: 6px; white-space: nowrap; }
    .m4bar button { background: #4a3220; color: #f4e6c4; border: 1px solid #8a5a2b; border-radius: 6px; padding: 5px 9px; font-size: 13px; cursor: pointer; white-space: nowrap; }
    .m4bar .m4zones button { border-left: 4px solid var(--c); }
    .m4bar button.on { background: #8a5a2b; color: #fff; }
    .m4panel { position: fixed; left: 8px; right: 8px; top: 96px; z-index: 10; background: rgba(28,18,10,0.95); color: #f4e6c4; border: 1px solid #8a5a2b;
      border-radius: 8px; padding: 8px; font: 12px sans-serif; overflow-x: auto; }
    .m4panel table { border-collapse: collapse; width: 100%; }
    .m4panel th, .m4panel td { border-bottom: 1px solid #5a3c22; padding: 3px 6px; text-align: left; white-space: nowrap; }
    @media (max-width: 600px) { .m4bar { height: auto; min-height: 56px; } .m4bar b { display: none; } .m4bar button { padding: 6px 8px; } }`;
  document.head.append(css);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    backgroundColor: '#0d1418',
    scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
    roundPixels: true,
    audio: { noAudio: true },
    scene: new Map4Scene(),
  });
  const scene = () => game.scene.getScene('map4') as Map4Scene;
  const mark = () => {
    bar.querySelectorAll<HTMLButtonElement>('[data-z]').forEach((b) => b.classList.toggle('on', Number(b.dataset.z) === current));
  };
  let current = 1;
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.z !== undefined) {
      current = Number(b.dataset.z);
      scene()?.setView(current as 0 | 1 | 2 | 3 | 4);
      mark();
    } else if (b.dataset.s) {
      scene()?.setSpeed(Number(b.dataset.s));
      bar.querySelectorAll('.m4speed').forEach((x) => x.classList.toggle('on', x === b));
    } else if (b.classList.contains('m4info')) info.hidden = !info.hidden;
    else if (b.classList.contains('m4back')) location.href = location.pathname; // back to the game's title
    else if (b.classList.contains('m4play')) location.href = `${location.pathname}?coop4`; // play it: zone 1, bots in 2-4
  });
  const params = new URLSearchParams(location.search);
  const startZone = Number(params.get('zone') ?? 1);
  game.events.once('ready', () => {
    setTimeout(() => {
      current = startZone >= 0 && startZone <= 4 ? startZone : 1;
      scene()?.setView(current as 0 | 1 | 2 | 3 | 4);
      mark();
    }, 50);
  });
  (window as unknown as { __game4: Phaser.Game }).__game4 = game;
}

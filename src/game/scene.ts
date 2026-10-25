// Phaser renderer + map input. Reads sim state, sends commands; never mutates the sim.

import Phaser from 'phaser';
import { BALANCE, LOOK, type Category } from '../../config/balance';
import {
  barracksOf,
  canStandOn,
  cellAt,
  cellNextToRoad,
  cellPos,
  enemyPos,
  GEO,
  getDef,
  pointAt,
  unitAtCell,
  unitRange,
  type SimEvent,
  type Unit,
} from '../sim';
import type { Client } from './client';

export const CATEGORY_KO: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기병', bow: '궁', strategist: '책략' };
const ENEMY_LETTER: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기', bow: '궁', strategist: '책' };

const T = LOOK.tilePx;
const MX = 16;
const MY = 16;
const BAR_Y = MY + GEO.height * T + 14; // barracks row top
export const CANVAS_W = MX * 2 + GEO.width * T;
export const CANVAS_H = BAR_Y + T + 26;

const px = (tx: number) => MX + tx * T;
const py = (ty: number) => MY + ty * T;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: number;
  until: number;
}

export class GameScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private unitText = new Map<number, Phaser.GameObjects.Text>();
  private enemyText = new Map<number, Phaser.GameObjects.Text>();
  private shots: Shot[] = [];
  private castleText!: Phaser.GameObjects.Text;
  private alpha = 0;

  constructor(private client: Client) {
    super('game');
  }

  create() {
    this.drawStatic();
    this.g = this.add.graphics();
    this.castleText = this.add
      .text(px(GEO.castle.x), py(GEO.castle.y) + 2, '', { fontSize: '13px', color: '#fff', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setDepth(5);
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(p));
    this.client.onEvents((ev) => this.onSimEvents(ev));
  }

  private drawStatic() {
    const s = this.add.graphics();
    // zone backgrounds, cells
    for (const zone of [0, 1]) {
      const ox = GEO.zoneOffsetX[zone];
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        const road = cellNextToRoad(GEO, c);
        s.fillStyle(road ? 0x35553a : 0x2b4430, 1);
        s.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
      // road ring
      s.fillStyle(0x7a6146, 1);
      for (let x = 0; x < GEO.gridW + 2; x++) {
        for (const y of [0, GEO.gridH + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
      for (let y = 1; y <= GEO.gridH; y++) {
        for (const x of [0, GEO.gridW + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
      this.add
        .text(px(ox) + 4, BAR_Y + T + 4, zone === 0 ? 'A팀 병영 (좌석 1·2)' : 'B팀 병영 (좌석 3·4)', {
          fontSize: '13px',
          color: '#cfd8dc',
        });
    }
    // connector + castle
    s.fillStyle(0x7a6146, 1);
    const gapX = GEO.castle.x - 0.5;
    s.fillRect(px(gapX), py(GEO.connectorY - 0.5), T, T);
    s.fillRect(px(gapX), py(GEO.connectorY + 0.5), T, py(GEO.castle.y - 0.5) - py(GEO.connectorY + 0.5));
    s.fillStyle(0x8d6e63, 1);
    s.fillRect(px(gapX) + 4, py(GEO.castle.y - 0.5) + 4, T - 8, T * 1.5 - 8);
    s.lineStyle(2, 0xffe082, 1);
    s.strokeRect(px(gapX) + 4, py(GEO.castle.y - 0.5) + 4, T - 8, T * 1.5 - 8);
    // spawn markers
    for (const side of [0, 1] as const) {
      const p0 = GEO.paths[side].points[0];
      s.fillStyle(0xb71c1c, 1);
      s.fillTriangle(px(p0.x) - 10, py(p0.y) - 12, px(p0.x) - 10, py(p0.y) + 12, px(p0.x) + 12, py(p0.y));
    }
    // barracks slots
    for (const zone of [0, 1]) {
      for (let i = 0; i < BALANCE.team.barracksSlots; i++) {
        s.lineStyle(1, 0x607d8b, 1);
        s.fillStyle(0x1c262b, 1);
        s.fillRect(px(GEO.zoneOffsetX[zone] + i) + 2, BAR_Y + 2, T - 4, T - 4);
        s.strokeRect(px(GEO.zoneOffsetX[zone] + i) + 2, BAR_Y + 2, T - 4, T - 4);
      }
    }
  }

  private slotPos(zone: number, slot: number) {
    return { x: px(GEO.zoneOffsetX[zone] + slot + 0.5), y: BAR_Y + T / 2 };
  }

  private unitScreenPos(u: Unit) {
    if (u.cell >= 0) {
      const p = cellPos(GEO, u.team, u.cell);
      return { x: px(p.x), y: py(p.y) };
    }
    return this.slotPos(u.team, u.slot);
  }

  // ------------------------------------------------------------ input

  private onClick(p: Phaser.Input.Pointer) {
    const c = this.client;
    const s = c.sim;
    if (p.rightButtonDown()) {
      c.selected = null;
      return;
    }
    const tx = (p.x - MX) / T;
    const ty = (p.y - MY) / T;
    let zone = -1;
    let cell = -1;
    let slot = -1;
    for (const z of [0, 1]) {
      const cc = cellAt(GEO, z, tx, ty);
      if (cc >= 0) {
        zone = z;
        cell = cc;
      }
      const sx = Math.floor(tx) - GEO.zoneOffsetX[z];
      if (p.y >= BAR_Y && p.y < BAR_Y + T && sx >= 0 && sx < BALANCE.team.barracksSlots) {
        zone = z;
        slot = sx;
      }
    }
    if (zone < 0) {
      c.selected = null;
      return;
    }
    if (zone !== c.team) {
      c.addLog(`좌석 ${c.seat}은(는) ${zone === 0 ? 'A' : 'B'}구역을 조작할 수 없습니다`, 'warn');
      return;
    }
    const there = cell >= 0 ? unitAtCell(s, zone, cell) : barracksOf(s, zone)[slot];
    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected && u.team === c.team) : undefined;

    if (sel && cell >= 0) {
      if (there === sel) c.selected = null;
      else if (there && sel.cell >= 0 && !p.event.shiftKey) c.selected = there.id; // field -> field click: reselect
      else {
        c.send({ t: 'place', seat: c.seat, unit: sel.id, cell });
        c.selected = null;
      }
      return;
    }
    if (sel && slot >= 0 && !there && sel.cell >= 0) {
      c.send({ t: 'store', seat: c.seat, unit: sel.id });
      c.selected = null;
      return;
    }
    c.selected = there ? (there.id === c.selected ? null : there.id) : null;
  }

  // ------------------------------------------------------------ events

  private onSimEvents(ev: SimEvent[]) {
    const now = this.time.now;
    for (const e of ev) {
      if (e.e === 'shot') {
        this.shots.push({ x0: px(e.x0), y0: py(e.y0), x1: px(e.x1), y1: py(e.y1), color: LOOK.categoryColor[e.category], until: now + 90 });
      } else if (e.e === 'dmg') {
        this.floatText(px(e.x) + (Math.random() - 0.5) * 16, py(e.y) - 14, e.crit ? `${e.amount}!` : `${e.amount}`, LOOK.damageColor[e.counter], e.crit ? 16 : 12);
      } else if (e.e === 'kill') {
        this.floatText(px(e.x), py(e.y) + 4, `+${e.coins}`, '#ffd54f', 11);
      }
    }
    if (this.shots.length > 300) this.shots.splice(0, this.shots.length - 300);
  }

  private floatText(x: number, y: number, text: string, color: string, size: number) {
    if (this.children.length > 900) return;
    const t = this.add
      .text(x, y, text, { fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(20);
    this.tweens.add({ targets: t, y: y - 26, alpha: 0, duration: 650, onComplete: () => t.destroy() });
  }

  // ------------------------------------------------------------ frame

  update() {
    this.alpha = this.client.alpha();
    this.render();
  }

  private render() {
    const c = this.client;
    const s = c.sim;
    const g = this.g;
    const now = this.time.now;
    g.clear();

    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected) : undefined;
    if (c.selected !== null && !sel) c.selected = null;

    // valid cells for the selected unit
    if (sel && sel.team === c.team) {
      const def = getDef(sel.def);
      for (let cell = 0; cell < GEO.cellCount; cell++) {
        const p = cellPos(GEO, sel.team, cell);
        g.fillStyle(canStandOn(def, cell) ? 0x81c784 : 0xe57373, 0.14);
        g.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
    }
    // active team zone outline
    const ox = GEO.zoneOffsetX[c.team];
    g.lineStyle(3, 0xffeb3b, 0.6);
    g.strokeRect(px(ox), py(0), (GEO.gridW + 2) * T, GEO.height * T);

    // castle
    const hpFrac = s.castleHp / BALANCE.castle.hp;
    const cx = px(GEO.castle.x);
    const cy = py(GEO.castle.y);
    g.fillStyle(0x000000, 0.6);
    g.fillRect(cx - 24, cy + 30, 48, 6);
    g.fillStyle(hpFrac > 0.5 ? 0x66bb6a : hpFrac > 0.25 ? 0xffca28 : 0xef5350, 1);
    g.fillRect(cx - 24, cy + 30, 48 * hpFrac, 6);
    this.castleText.setText(`성\n${s.castleHp}`);

    // units
    const seenU = new Set<number>();
    for (const u of s.units) {
      const def = getDef(u.def);
      const { x, y } = this.unitScreenPos(u);
      const r = T * (def.tier >= 3 ? 0.38 : 0.33);
      if (u === sel && u.cell >= 0) {
        g.lineStyle(1, 0xffffff, 0.5);
        g.fillStyle(0xffffff, 0.06);
        g.fillCircle(x, y, unitRange(def) * T);
        g.strokeCircle(x, y, unitRange(def) * T);
      }
      g.fillStyle(LOOK.categoryColor[def.category], 1);
      g.fillCircle(x, y, r);
      g.lineStyle(def.tier >= 3 ? 4 : 3, LOOK.tierRingColor[def.tier], 1);
      g.strokeCircle(x, y, r);
      if (u === sel) {
        g.lineStyle(2, 0xffffff, 1);
        g.strokeCircle(x, y, r + 5);
      }
      seenU.add(u.id);
      let t = this.unitText.get(u.id);
      if (!t) {
        t = this.add.text(0, 0, '', { fontSize: '14px', color: '#fff', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(10);
        this.unitText.set(u.id, t);
      }
      t.setText(def.short).setPosition(x, y).setFontSize(def.short.length > 1 ? 12 : 15);
    }
    for (const [id, t] of this.unitText) if (!seenU.has(id)) (t.destroy(), this.unitText.delete(id));

    // shots
    this.shots = this.shots.filter((sh) => sh.until > now);
    for (const sh of this.shots) {
      g.lineStyle(2, sh.color, 0.8);
      g.lineBetween(sh.x0, sh.y0, sh.x1, sh.y1);
    }

    // enemies (interpolated along the path)
    const seenE = new Set<number>();
    for (const e of s.enemies) {
      let spd = BALANCE.enemies.speed[e.tier] / BALANCE.ticksPerSecond;
      if (e.slowTicks > 0) spd *= 1 - e.slow;
      const p = c.paused ? enemyPos(e) : pointAt(GEO.paths[e.side], e.dist + spd * this.alpha);
      const x = px(p.x);
      const y = py(p.y);
      const half = e.tier === 'boss' ? T * 0.42 : e.tier === 'normal' ? T * 0.22 : T * 0.28;
      g.fillStyle(LOOK.factionColor[e.faction % LOOK.factionColor.length], 1);
      g.fillRect(x - half, y - half, half * 2, half * 2);
      g.lineStyle(e.tier === 'normal' ? 2 : 3, e.tier === 'normal' ? LOOK.categoryColor[e.category] : 0xffffff, 1);
      g.strokeRect(x - half, y - half, half * 2, half * 2);
      if (e.slowTicks > 0) {
        g.lineStyle(2, 0x80deea, 1);
        g.strokeRect(x - half - 3, y - half - 3, half * 2 + 6, half * 2 + 6);
      }
      g.fillStyle(0x000000, 0.7);
      g.fillRect(x - half, y - half - 6, half * 2, 4);
      g.fillStyle(0xef5350, 1);
      g.fillRect(x - half, y - half - 6, half * 2 * Math.max(0, e.hp / e.maxHp), 4);
      seenE.add(e.id);
      let t = this.enemyText.get(e.id);
      if (!t) {
        t = this.add
          .text(0, 0, ENEMY_LETTER[e.category], { fontSize: e.tier === 'boss' ? '18px' : '11px', color: hex(LOOK.categoryColor[e.category]), fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
          .setOrigin(0.5)
          .setDepth(9);
        this.enemyText.set(e.id, t);
      }
      t.setPosition(x, y);
    }
    for (const [id, t] of this.enemyText) if (!seenE.has(id)) (t.destroy(), this.enemyText.delete(id));
  }
}

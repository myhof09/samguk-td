// Phaser renderer + map input. Reads sim state, sends commands; never mutates the sim.

import Phaser from 'phaser';
import { BALANCE, LOOK, type Category } from '../../config/balance';
import {
  barracksOf,
  canStandOn,
  cellAt,
  cellNextToRoad,
  cellPos,
  centerCellAt,
  centerCount,
  isCenterCell,
  isLocked,
  enemyPos,
  GEO,
  getDef,
  mergeCandidates,
  pointAt,
  unitAtCell,
  unitRange,
  type SimEvent,
  type Unit,
} from '../sim';
import type { Client } from './client';
import { MapArt } from './mapart';

export const CATEGORY_KO: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기병', bow: '궁', strategist: '책략' };
const ENEMY_LETTER: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기', bow: '궁', strategist: '책' };

// Soldier sprites: art/sprites/soldiers/<category>_<tier>.png -> unit def "s:<category>:<tier>"
const SPRITE_URLS = import.meta.glob('../../art/sprites/soldiers/*_[0-9].png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const spriteKey = (def: string) => 'spr_' + def.replace(/:/g, '_');

const T = 48; // map art tile size (art batch 2); unit sprites are 48 px tall too
const MARGIN = { left: 2, right: 2, top: 2, bottom: 3 }; // tiles of scenery around the play area
const MX = MARGIN.left * T;
const MY = MARGIN.top * T;
const BAR_Y = MY + (GEO.gridH + 2) * T + 14; // barracks row top (under each loop)
export const CANVAS_W = MX + (GEO.width + MARGIN.right) * T;
export const CANVAS_H = MY + (GEO.height + MARGIN.bottom) * T;
const CENTER_ZONE = 2; // spotAt(): zone id for the shared center cells
const LONG_PRESS_MS = 550;
const MAX_FLOATS = 40; // floating damage numbers on screen at once
const DRAG_PX = 8;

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

interface Press {
  unit: number;
  x: number;
  y: number;
  dragging: boolean;
  timer: Phaser.Time.TimerEvent;
}

interface Spot {
  zone: number;
  cell: number;
  slot: number;
}

export class GameScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  private over!: Phaser.GameObjects.Graphics;
  private unitText = new Map<number, Phaser.GameObjects.Text>();
  private unitSprite = new Map<number, Phaser.GameObjects.Image>();
  private enemyText = new Map<number, Phaser.GameObjects.Text>();
  private shots: Shot[] = [];
  private castleText!: Phaser.GameObjects.Text;
  private alpha = 0;
  private press: Press | null = null;
  private hasSprite = new Set<string>();
  private badgeText = new Map<number, Phaser.GameObjects.Text>();
  private badgeSeen = new Set<number>();
  private centerText!: Phaser.GameObjects.Text;
  private art!: MapArt;
  private hud!: Phaser.GameObjects.Graphics;
  private hpPanel = new Phaser.Geom.Rectangle();
  private centerPanel = new Phaser.Geom.Rectangle();
  private floats: { t: Phaser.GameObjects.Text; x: number; y: number; born: number; total: number; crit: boolean }[] = [];

  constructor(private client: Client) {
    super('game');
  }

  preload() {
    for (const [path, url] of Object.entries(SPRITE_URLS)) {
      const m = path.match(/([a-z]+)_(\d)\.png$/);
      if (!m) continue;
      const def = `s:${m[1]}:${m[2]}`;
      this.load.image(spriteKey(def), url);
      this.hasSprite.add(def);
    }
    MapArt.preload(this);
  }

  create() {
    for (const def of this.hasSprite) this.textures.get(spriteKey(def)).setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.art = new MapArt(this, { T, px, py, barY: BAR_Y, margin: MARGIN });
    if (!this.art.draw()) this.drawShapes(); // no atlas: placeholder shapes
    this.drawBarracks();
    this.g = this.add.graphics();
    this.over = this.add.graphics().setDepth(30);
    // castle HP panel to the right of the castle, center counters to its left (never over the art)
    const cb = this.art.castleBounds() ?? new Phaser.Geom.Rectangle(px(GEO.castle.x - 1.5), py(GEO.castle.y - 0.5), 3 * T, T);
    const midY = cb.y + cb.height * 0.55;
    this.hpPanel.setTo(cb.right + 8, midY - 18, 112, 36);
    this.centerPanel.setTo(cb.x - 8 - 88, midY - 18, 88, 36);
    this.hud = this.add.graphics().setDepth(4);
    this.castleText = this.add
      .text(this.hpPanel.centerX, this.hpPanel.y + 11, '', { fontSize: '12px', color: '#fff', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(5);
    this.centerText = this.add
      .text(this.centerPanel.centerX, this.centerPanel.centerY, '', { fontSize: '11px', color: '#d1c4e9', align: 'center', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(5);
    this.input.mouse?.disableContextMenu();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    this.input.on('gameout', () => this.cancelPress());
    this.client.onEvents((ev) => this.onSimEvents(ev));
  }

  private drawShapes() {
    const s = this.add.graphics();
    for (const zone of [0, 1]) {
      const ox = GEO.zoneOffsetX[zone];
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        s.fillStyle(cellNextToRoad(GEO, c) ? 0x35553a : 0x2b4430, 1);
        s.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
      s.fillStyle(0x7a6146, 1);
      for (let x = 0; x < GEO.gridW + 2; x++) {
        for (const y of [0, GEO.gridH + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
      for (let y = 1; y <= GEO.gridH; y++) {
        for (const x of [0, GEO.gridW + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
    }
    // bridge between the loops (top row of the gap) and the center corridor down to the castle
    s.fillStyle(0x7a6146, 1);
    s.fillRect(px(GEO.gridW + 2), py(0), (GEO.zoneOffsetX[1] - GEO.gridW - 2) * T, T);
    s.fillStyle(0x86663f, 1);
    s.fillRect(px(GEO.corridorX), py(GEO.corridorTop), T, (GEO.corridorBottom - GEO.corridorTop + 1) * T);
    // shared center cells
    for (const c of GEO.centerCells) {
      s.fillStyle(0x4a3f5c, 1);
      s.fillRect(px(c.x - 0.5) + 1, py(c.y - 0.5) + 1, T - 2, T - 2);
      s.lineStyle(1, 0xb39ddb, 0.6);
      s.strokeRect(px(c.x - 0.5) + 1, py(c.y - 0.5) + 1, T - 2, T - 2);
    }
    // castle at the bottom of the corridor
    const cx0 = px(GEO.castle.x - 0.5);
    const cy0 = py(GEO.castle.y - 0.5);
    s.fillStyle(0x8d6e63, 1);
    s.fillRect(cx0 - T * 0.5, cy0 + 2, T * 2, T - 4);
    s.lineStyle(2, 0xffe082, 1);
    s.strokeRect(cx0 - T * 0.5, cy0 + 2, T * 2, T - 4);
    for (const side of [0, 1] as const) {
      const p0 = GEO.paths[side].points[0];
      s.fillStyle(0xb71c1c, 1);
      const dir = side === 0 ? 1 : -1;
      s.fillTriangle(px(p0.x) - 10 * dir, py(p0.y) - 12, px(p0.x) - 10 * dir, py(p0.y) + 12, px(p0.x) + 12 * dir, py(p0.y));
    }
  }

  /** Barracks slots and labels (drawn over the map art or the placeholder shapes). */
  private drawBarracks() {
    const s = this.add.graphics();
    for (const zone of [0, 1]) {
      this.add.text(px(GEO.zoneOffsetX[zone]) + 4, BAR_Y - 13, zone === 0 ? 'A팀 병영 (좌석 1·2)' : 'B팀 병영 (좌석 3·4)', {
        fontSize: '11px',
        color: '#eceff1',
        stroke: '#000',
        strokeThickness: 3,
      });
    }
    for (const zone of [0, 1]) {
      for (let i = 0; i < BALANCE.team.barracksSlots; i++) {
        s.lineStyle(1, 0x607d8b, 1);
        s.fillStyle(0x1c262b, 0.85);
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

  private spotAt(x: number, y: number): Spot | null {
    const tx = (x - MX) / T;
    const ty = (y - MY) / T;
    const cc = centerCellAt(GEO, tx, ty);
    if (cc >= 0) return { zone: CENTER_ZONE, cell: cc, slot: -1 };
    for (const zone of [0, 1]) {
      const cell = cellAt(GEO, zone, tx, ty);
      if (cell >= 0) return { zone, cell, slot: -1 };
      const sx = Math.floor(tx) - GEO.zoneOffsetX[zone];
      if (y >= BAR_Y && y < BAR_Y + T && sx >= 0 && sx < BALANCE.team.barracksSlots) return { zone, cell: -1, slot: sx };
    }
    return null;
  }

  private unitAtSpot(sp: Spot): Unit | undefined {
    const s = this.client.sim;
    if (sp.zone === CENTER_ZONE) return s.units.find((u) => u.cell === sp.cell);
    return sp.cell >= 0 ? unitAtCell(s, sp.zone as 0 | 1, sp.cell) : barracksOf(s, sp.zone as 0 | 1)[sp.slot];
  }

  private cancelPress() {
    this.press?.timer.remove();
    this.press = null;
  }

  private onDown(p: Phaser.Input.Pointer) {
    const c = this.client;
    const sp = this.spotAt(p.x, p.y);
    const there = sp ? this.unitAtSpot(sp) : undefined;
    if (p.rightButtonDown()) {
      // right-click: sell own unit, otherwise deselect
      if (there && there.team === c.team) c.send({ t: 'sell', seat: c.seat, unit: there.id });
      c.selected = null;
      return;
    }
    if (!sp) {
      c.selected = null;
      return;
    }
    if ((sp.zone !== c.team && sp.zone !== CENTER_ZONE) || (there && there.team !== c.team)) {
      if (there) c.selected = there.id; // inspect only
      else c.addLog(`좌석 ${c.seat}은(는) ${sp.zone === 0 ? 'A' : 'B'}구역을 조작할 수 없습니다`, 'warn');
      return;
    }
    if (there) {
      const id = there.id;
      const timer = this.time.delayedCall(LONG_PRESS_MS, () => {
        if (this.press && !this.press.dragging && this.press.unit === id) {
          c.send({ t: 'sell', seat: c.seat, unit: id });
          c.selected = null;
          this.press = null;
        }
      });
      this.press = { unit: id, x: p.x, y: p.y, dragging: false, timer };
    }
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (!this.press || !p.isDown) return;
    if (!this.press.dragging && Math.hypot(p.x - this.press.x, p.y - this.press.y) > DRAG_PX) {
      this.press.dragging = true;
      this.press.timer.remove();
      this.client.selected = this.press.unit;
    }
  }

  private onUp(p: Phaser.Input.Pointer) {
    const c = this.client;
    const s = c.sim;
    if (p.rightButtonReleased()) return;
    const press = this.press;
    this.cancelPress();
    const sp = this.spotAt(p.x, p.y);

    if (press?.dragging) {
      if (sp && (sp.zone === c.team || sp.zone === CENTER_ZONE)) {
        if (sp.cell >= 0) c.send({ t: 'place', seat: c.seat, unit: press.unit, cell: sp.cell });
        else if (!this.unitAtSpot(sp)) c.send({ t: 'store', seat: c.seat, unit: press.unit });
      }
      c.selected = null;
      return;
    }
    if (!sp || (sp.zone !== c.team && sp.zone !== CENTER_ZONE)) return;
    const there = this.unitAtSpot(sp);
    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected && u.team === c.team) : undefined;

    if (there && press && press.unit === there.id) {
      // click on a unit: second click on the selected one merges when 3 identical exist
      if (sel === there && mergeCandidates(s, there).length >= BALANCE.merge.count) {
        c.send({ t: 'merge', seat: c.seat, unit: there.id });
        c.selected = null;
      } else if (sel === there) c.selected = null;
      else c.selected = there.id;
      return;
    }
    // click on an empty spot with a selection: move there
    if (sel && !there) {
      if (sp.cell >= 0) c.send({ t: 'place', seat: c.seat, unit: sel.id, cell: sp.cell });
      else if (sel.cell >= 0) c.send({ t: 'store', seat: c.seat, unit: sel.id });
    }
    c.selected = null;
  }

  // ------------------------------------------------------------ events

  private onSimEvents(ev: SimEvent[]) {
    const now = this.time.now;
    for (const e of ev) {
      if (e.e === 'shot') {
        this.shots.push({ x0: px(e.x0), y0: py(e.y0), x1: px(e.x1), y1: py(e.y1), color: LOOK.categoryColor[e.category], until: now + 90 });
      } else if (e.e === 'dmg') {
        this.floatDamage(px(e.x), py(e.y) - 14, e.amount, LOOK.damageColor[e.counter], e.crit);
      } else if (e.e === 'leak') {
        this.art.hit(now);
      } else if (e.e === 'kill') {
        this.floatText(px(e.x), py(e.y) + 4, `+${e.coins}`, '#ffd54f', 11);
      }
    }
    if (this.shots.length > 300) this.shots.splice(0, this.shots.length - 300);
  }

  /** Keep floating numbers inside the play area (not piled at the spawn gates on the screen edge). */
  private clampToMap(x: number, y: number) {
    const a = this.art.playArea.width ? this.art.playArea : new Phaser.Geom.Rectangle(px(0), py(0), GEO.width * T, GEO.height * T);
    return { x: Phaser.Math.Clamp(x, a.x + 14, a.right - 14), y: Phaser.Math.Clamp(y, a.y + 10, a.bottom - 10) };
  }

  /** Hits on the same spot within 0.2 s add up into one number; at most MAX_FLOATS on screen. */
  private floatDamage(x0: number, y0: number, amount: number, color: string, crit: boolean) {
    const now = this.time.now;
    const { x, y } = this.clampToMap(x0, y0);
    const same = this.floats.find((f) => now - f.born < 200 && Math.abs(f.x - x) < 16 && Math.abs(f.y - y) < 16);
    if (same) {
      same.total += amount;
      same.crit ||= crit;
      same.t.setText(same.crit ? `${same.total}!` : `${same.total}`);
      if (crit) same.t.setFontSize(16);
      return;
    }
    if (this.floats.length >= MAX_FLOATS) return;
    const t = this.add
      .text(x + (Math.random() - 0.5) * 10, y, crit ? `${amount}!` : `${amount}`, { fontSize: `${crit ? 16 : 12}px`, color, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(34);
    const f = { t, x, y, born: now, total: amount, crit };
    this.floats.push(f);
    this.tweens.add({
      targets: t,
      y: y - 26,
      alpha: 0,
      duration: 650,
      onComplete: () => {
        t.destroy();
        this.floats.splice(this.floats.indexOf(f), 1);
      },
    });
  }

  private floatText(x0: number, y0: number, text: string, color: string, size: number) {
    if (this.children.length > 900 || this.floats.length >= MAX_FLOATS) return;
    const { x, y } = this.clampToMap(x0, y0);
    const t = this.add
      .text(x, y, text, { fontSize: `${size}px`, color, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(34);
    this.tweens.add({ targets: t, y: y - 26, alpha: 0, duration: 650, onComplete: () => t.destroy() });
  }

  /** Center units: team letter, and the lock countdown while they cannot leave. */
  private centerBadge(u: Unit, x: number, y: number, r: number) {
    const s = this.client.sim;
    const left = isLocked(s, u) ? Math.ceil(((u.lockUntil ?? 0) - s.tick) / BALANCE.ticksPerSecond) : 0;
    const label = `${u.team === 0 ? 'A' : 'B'}${left ? ` ${left}s` : ''}`;
    let t = this.badgeText.get(u.id);
    if (!t) {
      t = this.add.text(0, 0, '', { fontSize: '11px', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 0).setDepth(12);
      this.badgeText.set(u.id, t);
    }
    t.setText(label)
      .setColor(left ? '#ffcc80' : u.team === 0 ? '#ffe082' : '#81d4fa')
      .setPosition(x, y + r - 2);
    this.badgeSeen.add(u.id);
  }

  // ------------------------------------------------------------ frame

  update() {
    this.alpha = this.client.alpha();
    this.art.update(this.time.now, this.client.sim.castleHp, this.client.sim.faction);
    this.render();
  }

  private render() {
    const c = this.client;
    const s = c.sim;
    const g = this.g;
    const now = this.time.now;
    g.clear();
    this.over.clear();

    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected) : undefined;
    if (c.selected !== null && !sel) c.selected = null;
    const dragging = this.press?.dragging ? s.units.find((u) => u.id === this.press!.unit) : undefined;
    const focus = dragging ?? sel;

    // valid cells for the selected / dragged unit
    if (focus && focus.team === c.team) {
      const def = getDef(focus.def);
      for (let cell = 0; cell < GEO.cellCount; cell++) {
        const p = cellPos(GEO, focus.team, cell);
        g.fillStyle(canStandOn(def, cell) ? 0x81c784 : 0xe57373, 0.14);
        g.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
      const full = !isCenterCell(focus.cell) && centerCount(s, focus.team) >= BALANCE.center.maxUnitsPerTeam;
      for (const p of GEO.centerCells) {
        g.fillStyle(full ? 0xe57373 : 0x81c784, 0.14);
        g.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
    }
    const ox = GEO.zoneOffsetX[c.team];
    g.lineStyle(3, 0xffeb3b, 0.6);
    g.strokeRect(px(ox), py(0), (GEO.gridW + 2) * T, BAR_Y + T + 4 - py(0));

    // castle HP panel (right of the castle) and center counters (left of it)
    const hpFrac = s.castleHp / BALANCE.castle.hp;
    const hp = this.hpPanel;
    const cp = this.centerPanel;
    const hud = this.hud;
    hud.clear();
    hud.fillStyle(0x10161a, 0.78);
    hud.fillRoundedRect(hp.x, hp.y, hp.width, hp.height, 6);
    hud.fillRoundedRect(cp.x, cp.y, cp.width, cp.height, 6);
    hud.lineStyle(1, 0xffe082, 0.5);
    hud.strokeRoundedRect(hp.x, hp.y, hp.width, hp.height, 6);
    hud.lineStyle(1, 0xb39ddb, 0.6);
    hud.strokeRoundedRect(cp.x, cp.y, cp.width, cp.height, 6);
    hud.fillStyle(0x000000, 0.7);
    hud.fillRect(hp.x + 8, hp.bottom - 12, hp.width - 16, 6);
    hud.fillStyle(hpFrac > 0.5 ? 0x66bb6a : hpFrac > 0.25 ? 0xffca28 : 0xef5350, 1);
    hud.fillRect(hp.x + 8, hp.bottom - 12, (hp.width - 16) * hpFrac, 6);
    this.castleText.setText(`성 HP ${s.castleHp}/${BALANCE.castle.hp}`);

    // units
    const twins = sel ? sel.def : null;
    const pulse = 0.5 + 0.5 * Math.sin(now / 150);
    const seenU = new Set<number>();
    for (const u of s.units) {
      const def = getDef(u.def);
      let { x, y } = this.unitScreenPos(u);
      if (u === dragging) {
        const ptr = this.input.activePointer;
        x = ptr.x;
        y = ptr.y;
      }
      const r = T * (def.tier >= 3 ? 0.38 : 0.36);
      if (u === sel && u.cell >= 0) {
        g.lineStyle(1, 0xffffff, 0.5);
        g.fillStyle(0xffffff, 0.06);
        g.fillCircle(x, y, unitRange(def) * T);
        g.strokeCircle(x, y, unitRange(def) * T);
      }
      const gr = u === dragging ? this.over : g;
      const sprite = this.hasSprite.has(def.key);
      // category color ring (sprites keep a translucent disc + ring, generals a solid circle)
      gr.fillStyle(LOOK.categoryColor[def.category], sprite ? 0.28 : 1);
      gr.fillCircle(x, y, r);
      gr.lineStyle(def.tier >= 3 ? 4 : 3, sprite ? LOOK.categoryColor[def.category] : LOOK.tierRingColor[def.tier], 1);
      gr.strokeCircle(x, y, r);
      if (twins && u.def === twins && u.team === sel!.team) {
        gr.lineStyle(2, 0xffffff, u === sel ? 1 : 0.4 + 0.5 * pulse);
        gr.strokeCircle(x, y, r + 5);
      }
      if (isCenterCell(u.cell)) this.centerBadge(u, x, y, r);
      seenU.add(u.id);
      if (sprite) {
        let img = this.unitSprite.get(u.id);
        if (!img || img.texture.key !== spriteKey(def.key)) {
          img?.destroy();
          img = this.add.image(0, 0, spriteKey(def.key)).setOrigin(0.5, 0.62);
          this.unitSprite.set(u.id, img);
        }
        img.setPosition(Math.round(x), Math.round(y)).setDepth(u === dragging ? 31 : 6);
        this.unitText.get(u.id)?.destroy();
        this.unitText.delete(u.id);
      } else {
        this.unitSprite.get(u.id)?.destroy();
        this.unitSprite.delete(u.id);
        let t = this.unitText.get(u.id);
        if (!t) {
          t = this.add.text(0, 0, '', { fontSize: '14px', color: '#fff', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
          this.unitText.set(u.id, t);
        }
        t.setText(def.short).setPosition(x, y).setFontSize(def.short.length > 1 ? 12 : 15).setDepth(u === dragging ? 32 : 10);
      }
    }
    for (const [id, t] of this.unitText) if (!seenU.has(id)) (t.destroy(), this.unitText.delete(id));
    for (const [id, t] of this.badgeText) if (!seenU.has(id) || !this.badgeSeen.has(id)) (t.destroy(), this.badgeText.delete(id));
    this.badgeSeen.clear();
    this.centerText.setText(`중앙 배치\nA ${centerCount(s, 0)}/${BALANCE.center.maxUnitsPerTeam} · B ${centerCount(s, 1)}/${BALANCE.center.maxUnitsPerTeam}`);
    for (const [id, t] of this.unitSprite) if (!seenU.has(id)) (t.destroy(), this.unitSprite.delete(id));

    // drop target while dragging
    if (dragging) {
      const ptr = this.input.activePointer;
      const sp = this.spotAt(ptr.x, ptr.y);
      if (sp && (sp.zone === c.team || sp.zone === CENTER_ZONE)) {
        const ok =
          sp.zone === CENTER_ZONE
            ? isCenterCell(dragging.cell) || centerCount(s, dragging.team) < BALANCE.center.maxUnitsPerTeam
            : sp.cell >= 0
              ? canStandOn(getDef(dragging.def), sp.cell) && !(isCenterCell(dragging.cell) && isLocked(s, dragging))
              : !isLocked(s, dragging);
        const pos = sp.cell >= 0 ? cellPos(GEO, sp.zone, sp.cell) : null;
        const rx = pos ? px(pos.x - 0.5) : px(GEO.zoneOffsetX[sp.zone as 0 | 1] + sp.slot);
        const ry = pos ? py(pos.y - 0.5) : BAR_Y;
        this.over.lineStyle(3, ok ? 0x81c784 : 0xe57373, 1);
        this.over.strokeRect(rx + 2, ry + 2, T - 4, T - 4);
      }
    }

    // shots
    this.shots = this.shots.filter((sh) => sh.until > now);
    for (const sh of this.shots) {
      g.lineStyle(2, sh.color, 0.8);
      g.lineBetween(sh.x0, sh.y0, sh.x1, sh.y1);
    }

    // enemies (interpolated along the path), drawn above the unit sprites
    const eg = this.over;
    const seenE = new Set<number>();
    for (const e of s.enemies) {
      let spd = BALANCE.enemies.speed[e.tier] / BALANCE.ticksPerSecond;
      if (e.slowTicks > 0) spd *= 1 - e.slow;
      const p = c.paused ? enemyPos(e) : pointAt(GEO.paths[e.side], e.dist + spd * this.alpha);
      const x = px(p.x);
      const y = py(p.y);
      const half = e.tier === 'boss' ? T * 0.42 : e.tier === 'normal' ? T * 0.22 : T * 0.28;
      eg.fillStyle(LOOK.factionColor[e.faction % LOOK.factionColor.length], 1);
      eg.fillRect(x - half, y - half, half * 2, half * 2);
      eg.lineStyle(e.tier === 'normal' ? 2 : 3, e.tier === 'normal' ? LOOK.categoryColor[e.category] : 0xffffff, 1);
      eg.strokeRect(x - half, y - half, half * 2, half * 2);
      if (e.slowTicks > 0) {
        eg.lineStyle(2, 0x80deea, 1);
        eg.strokeRect(x - half - 3, y - half - 3, half * 2 + 6, half * 2 + 6);
      }
      eg.fillStyle(0x000000, 0.7);
      eg.fillRect(x - half, y - half - 6, half * 2, 4);
      eg.fillStyle(0xef5350, 1);
      eg.fillRect(x - half, y - half - 6, half * 2 * Math.max(0, e.hp / e.maxHp), 4);
      seenE.add(e.id);
      let t = this.enemyText.get(e.id);
      if (!t) {
        t = this.add
          .text(0, 0, ENEMY_LETTER[e.category], { fontSize: e.tier === 'boss' ? '18px' : '11px', color: hex(LOOK.categoryColor[e.category]), fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
          .setOrigin(0.5)
          .setDepth(33);
        this.enemyText.set(e.id, t);
      }
      t.setPosition(x, y);
    }
    for (const [id, t] of this.enemyText) if (!seenE.has(id)) (t.destroy(), this.enemyText.delete(id));
  }
}

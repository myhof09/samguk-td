// Phaser renderer + map input. Reads sim state, sends commands; never mutates the sim.

import { PHONE_CAM, PHONE_VIEW, RES, STAGE_WIDTH, textRes } from './res';
import { loadingDone, loadingProgress } from '../platform/onestore';
import spriteMetrics from '../../art/sprites/metrics.json';
import feetRows from '../../art/enemies_feet.json';
import Phaser from 'phaser';
import { CastleBar } from './castlebar';
import { BALANCE, LOOK, type Category } from '../../config/balance';
import { AUG_ONLY } from '../../config/augment';
import { BOSS_NAME } from '../../config/bosses';
import type { MapGeo } from '../sim/map';
import {
  barracksOf,
  bossAhead,
  canStandOn,
  cellAt,
  counterMultiplier,
  cellNextToRoad,
  cellPos,
  centerCellAt,
  centerCount,
  isCenterCell,
  isLocked,
  enemyPos,
  enemySpeed,
  GEO,
  GEO4,
  GEOVS,
  GEOHEX,
  hexBusy,
  unitMaxHp,
  type GameMode,
  getDef,
  mergeCandidates,
  mergePickable,
  mergeTwins,
  fiveOn,
  guardOn,
  oathOn,
  tigerOn,
  unitRangeOf,
  pointAt,
  unitAtCell,
  awakenedOn,
  awakeOn,
  gwLand,
  unitPos,
  isFiend,
  type SimEvent,
  type Enemy,
  type Unit,
  arenaFor,
  isFrontCell,
} from '../sim';
import { type TameLook, AugFx } from './aug-fx';
import { AugShoot } from './aug-shoot';
import { DuelFloor } from './duel-floor';
import { augQ, augQualityFrame } from './aug-quality';
import { AugGenFx } from './aug-genfx';
import { augRange } from '../sim/aug';
import { DuelPanel, duelCellAt, duelFighter, placedAt, prizeOf } from './duelview';
import { conquerBanner, MythUi, mythBanner, noteMyths } from './mythic-ui';
import { MYTH_SPRITE } from './mythart';
import { rainbowCss, rainbowHex } from './rainbow';
import { MYTH, MYTH_ONLY, MYTH_SKILL } from '../../config/mythic';
import STELE_URL from '../../art/fx-stele/stele.webp?url';
import STELE_META from '../../art/fx-stele/stele.json';
import { rememberChamp } from './champLog';
import { rememberItem } from './items-ui';
import { ITEM_BY_ID } from '../../config/items';
import { championById, DUEL } from '../../config/duel';
const ITEM_GRADE_HEX = [0xc8c0b0, 0x5aa0e8, 0xc070f0, 0xf0b030];
import type { Client } from './client';
import { setPlayRects } from './hudfit';
import { boxMergePick, canStartMerge, cancelMerge, enterMerge, mergeBusy, mergePickableNow, toggleMergePick } from './merge';
import { enemyTipHtml, unitTipHtml } from './unitcard';
import { KINGDOM, kingdomColor } from './kingdoms';
import { MapArt, PX_OVAL } from './mapart';
import { MapArtVs } from './mapartvs';
import { hexCorners, MapArtHex, wallKey } from './mapart-hex';
import { HEX_R } from '../sim/map';
import { art4Urls, MapArt4, preloadArt4, TEAM4 } from '../map4/art4';
import { MAP4 } from '../map4/geo4';
import { GENERAL_INFO } from './generalInfo';
import { prefs } from './prefs';
import { FX_COLOR } from './fxcolors';
import { shortName } from './names';
import { SkillFx, elementColor, rarityLevel } from './skillfx';
import { GENERAL_TEXT } from '../../config/generalText';
import { KIT } from '../../config/kits';
import { SoundDirector } from './sound';
import { fmtDmg } from './fmt';
import { LINGER_DEPTH, SHEET, SHEET_PX, Vfx } from './vfx';
import { screenFxOn, screenPulse } from './screenfx';
import { WeaponFx } from './weaponfx';
import { awakenLayer, primeWeapon } from './awakenMoment';
import { weaponColorNum, weaponOf } from './weaponArt';
import { rememberAwakened } from './awakenLog';
import { TEAM_NAME } from './teams';
import { lang, t, td, tt } from '../i18n';
import { GLOBAL } from '../edition';
import { loadPixelfx } from './pixelfx';
import { bake, StampLayer } from './stamps';
import { dmgFontHas, dmgText } from './dmgfont';
import { augPartner, partyScene } from './partyview';

export const CATEGORY_KO: Record<Category, string> = { sword: t('검'), spear: t('창'), cavalry: t('기병'), bow: t('궁'), strategist: t('책략') };
export const TIER_KO = [t('일반'), t('숙련'), t('정예'), t('희귀'), t('전설'), t('고대')];
const ENEMY_LETTER: Record<Category, string> = { sword: t('검'), spear: t('창'), cavalry: t('기'), bow: t('궁'), strategist: t('책') };
// Enemy sprites (art/enemies): <faction>_<category>_<s|a> (s: normal / rare, a: armored elite / legend), boss_<round>
const ENEMY_URLS = import.meta.glob('../../art/enemies_atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ENEMY_ATLAS = 'enemies';
const PARTNER_ID = 1e7; // 증강 개인 together: the partner's enemy ids are drawn as id + this (apart from mine)
// 일기토 champions (art/champions, scripts/build-champions.py): loaded when the first duel with one opens
const CHAMP_URLS = import.meta.glob('../../art/champions/champions.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const CHAMP_ATLAS = 'champions';
const CHAMP_SCALE = 0.6; // (a bit bigger than a general: the duel's one big enemy)
// 백귀야행 (rounds 101-110, art/enemies/add_yokai.py): their own atlas, loaded in the background once the game is at
// round 90 or later (a late watcher too), so the first load stays as it was; until it is in, the tinted stand-ins
const YOKAI_URLS = import.meta.glob('../../art/enemies_yokai.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const YOKAI_ATLAS = 'enemies_yokai';
// each frame's empty rows under the feet (art/enemies/feet.py): an enemy stands with its visible feet on its road point
const FEET: Record<string, number> = feetRows as Record<string, number>;
// fliers: a slow float above their shadow, no steps (텐구 / 누에 are drawn hovering: their gap stays; the older ones lift)
const FLY = new Set(['crow', 'bifang', 'ember', 'tengu', 'nue']);
const FLY_DRAWN = new Set(['tengu', 'nue']);
const SHADOW = 'eshadow';
const CROWD = 150; // enemies on the field past which a plain soldier is drawn cheaper (drawEnemy)
const STRIDE = { light: 9, heavy: 15 }; // screen px of road per step
const DUST_PER_S = 12; // footstep dust puffs a second at most (the whole field)
const YOKAI_FROM = 90;
const FACTION_IDS = ['yellow', 'dong', 'yuan', 'nanman', 'wuhuan', 'mongol', 'terracotta', 'wukong', 'shanhai', 'yokai']; // BALANCE.factions order
// 제천대성 (81-90): the user's GPT art, one frame per kind (wukong_<kind>, art/enemies/cut_wukong.py); without it (an
// old atlas): another faction's frame, tinted
const KIND_STAND_IN: Record<string, { faction: string; armored: boolean; tint: number; frame?: string }> = {
  monkey: { faction: 'nanman', armored: false, tint: 0xe0a85a }, // 화과산 원숭이병: golden fur
  ox: { faction: 'dong', armored: false, tint: 0x9c7a62 }, // 소머리 요괴병: ox brown
  trick: { faction: 'wuhuan', armored: false, tint: 0xb894ff }, // 둔갑 요괴: violet
  imp: { faction: 'wuhuan', armored: false, tint: 0xd2bcff }, // 작은 요괴: paler, smaller
  bull: { faction: 'mongol', armored: true, tint: 0xa0503c }, // 우마왕: dark red
  // 산해경 (91-100): the user's GPT art (shanhai_<kind>, art/enemies/cut_shanhai.py; 불씨 = a small 필방); these only
  // with an old atlas
  fox: { faction: 'nanman', armored: false, tint: 0xffd9a0 }, // 구미호: pale gold
  crow: { faction: 'wuhuan', armored: false, tint: 0xff7a3c }, // 삼족오: sun orange
  bifang: { faction: 'wuhuan', armored: false, tint: 0x7fd0ff }, // 필방: blue-green fire bird
  ember: { faction: 'wuhuan', armored: false, tint: 0xffb74d }, // 불씨
  xiangliu: { faction: 'mongol', armored: true, tint: 0x6fbf73 }, // 상류: serpent green
  taotie: { faction: 'dong', armored: true, tint: 0xb08a3e }, // 도철: bronze
  hundun: { faction: 'yuan', armored: true, tint: 0x9e9ec8 }, // 혼돈: blur grey
  taowu: { faction: 'mongol', armored: true, tint: 0x8a6e5a }, // 도올: boar brown
  qiongqi: { faction: 'nanman', armored: true, tint: 0xd06464 }, // 궁기: red tiger
  brother: { faction: 'terracotta', armored: true, tint: 0xc9a26a }, // 청동 형제: bronze
  // 백귀야행 (101-110): Codex's art (yokai_<kind>, art/enemies/add_yokai.py); these only with an old atlas
  dokkaebi: { faction: 'nanman', armored: false, tint: 0x6fa8ff, frame: 'wukong_ox' }, // 도깨비: blue horned goblin
  jiangshi: { faction: 'wuhuan', armored: false, tint: 0x9fd8b0, frame: 'wukong_trick' }, // 강시: pale green corpse
  oni: { faction: 'mongol', armored: true, tint: 0xff5a4a, frame: 'wukong_bull' }, // 오니: red ogre
  kappa: { faction: 'yuan', armored: true, tint: 0x5fc87a, frame: 'shanhai_taowu' }, // 갓파: river green
  jangsan: { faction: 'nanman', armored: true, tint: 0xf2f2f2, frame: 'shanhai_qiongqi' }, // 장산범: white tiger
  baize: { faction: 'yuan', armored: true, tint: 0xfff3c4, frame: 'shanhai_hundun' }, // 백택: holy white
  tengu: { faction: 'wuhuan', armored: true, tint: 0xd84a3a, frame: 'shanhai_bifang' }, // 텐구: red, winged
  imugi: { faction: 'mongol', armored: true, tint: 0x4a7fa8, frame: 'shanhai_xiangliu' }, // 이무기: deep-water serpent
  nue: { faction: 'yuan', armored: true, tint: 0x7a5aa8, frame: 'shanhai_hundun' }, // 누에: night violet chimera
  bulgasari: { faction: 'mongol', armored: true, tint: 0x8c96a4, frame: 'shanhai_taowu' }, // 불가사리: iron grey
  kui: { faction: 'dong', armored: true, tint: 0x6ad0ff, frame: 'shanhai_taotie' }, // 기: thunder blue
  shuten: { faction: 'mongol', armored: true, tint: 0xc8323c, frame: 'wukong_bull' }, // 슈텐도지: blood-red oni king
  shade: { faction: 'nanman', armored: false, tint: 0x3a3448, frame: 'shanhai_qiongqi' }, // 장산범's 그림자 분신: its shape in shadow
};
const SHANHAI_KINDS = new Set(['fox', 'crow', 'bifang', 'ember', 'xiangliu', 'taotie', 'hundun', 'taowu', 'qiongqi', 'brother']);
const YOKAI_KINDS = new Set(['dokkaebi', 'jiangshi', 'oni', 'kappa', 'jangsan', 'baize', 'tengu', 'imugi', 'nue', 'bulgasari', 'kui', 'shuten', 'shade']);
/** The 백귀야행 mini-bosses' skill names (over their heads as they wind up). */
const YOKAI_SKILL: Record<string, string> = {
  kappa: t('물보라!'), jangsan: t('괴성!'), baize: t('벽사 부적!'), tengu: t('돌풍!'), imugi: t('몸통 박치기!'),
  nue: t('먹구름!'), bulgasari: t('쇠 먹기!'), kui: t('뇌고!'), shuten: t('술 마시기!'),
};
export const KIND_KO: Record<string, string> = {
  monkey: t('화과산 원숭이병'), ox: t('소머리 요괴병'), trick: t('둔갑 요괴'), imp: t('작은 요괴'), bull: t('우마왕'),
  fox: t('구미호'), crow: t('삼족오'), bifang: t('필방'), ember: t('불씨'), xiangliu: t('상류'), brother: t('청동 형제'),
  taotie: t('사흉 도철'), hundun: t('사흉 혼돈'), taowu: t('사흉 도올'), qiongqi: t('사흉 궁기'),
  dokkaebi: t('도깨비'), jiangshi: t('강시'), oni: t('오니'),
  shade: t('그림자 분신'),
  kappa: t('갓파'), jangsan: t('장산범'), baize: t('백택'), tengu: t('텐구'), imugi: t('이무기'), nue: t('누에'), bulgasari: t('불가사리'), kui: t('기'), shuten: t('슈텐도지'),
};
// until a faction / boss has its own frames: another's frame, tinted (병마용: the 몽고군's in clay; 진시황: 징기스칸's)
const STAND_IN: Record<string, { frame: (f: string) => string; tint: number }> = {
  terracotta: { frame: (f) => f.replace(/^terracotta_/, 'mongol_'), tint: 0xc8915c },
  boss_100: { frame: () => 'boss_90', tint: 0xd4a85a }, // 치우천왕 with an old atlas: 손오공's frame in bronze
  boss_110: { frame: () => 'boss_100', tint: 0xff6a5a }, // 염라대왕 with an old atlas: 치우천왕's frame in hellfire red
};
const ZOOM_STEP = 1.25; // one wheel notch / +/− press
/** Phones: zoom off (2026-11-23: a palm during a unit's drag pinch-zoomed the view and dropped the drag). */
const ZOOM_PHONE = false;
const ZOOM_MAX = 2; // x the usual view (the least: the whole map on the screen)

// on-screen scale of the 48 px enemy sprites (bosses: 96 px) by tier: a bit smaller than our units; bosses ~1.9x
// the enemy atlas is 2x (art/enemies/build_enemies.py: enemies 96 px, bosses 192 px): half of the 1x factors
const ENEMY_SCALE: Record<string, number> = { normal: 0.39, rare: 0.41, elite: 0.43, legend: 0.47, boss: 0.37 };
// enemy base ring: red family = enemy; tier by shade (legend gold, boss crimson)
const ENEMY_RING: Record<string, number> = { normal: 0xd32f2f, rare: 0xff8f00, elite: 0xab47bc, legend: 0xffd54f, boss: 0xb71c1c };

// Soldier sprites: art/sprites/soldiers/<category>_<tier>.png -> unit def "s:<category>:<tier>"
const SPRITE_URLS = import.meta.glob('../../art/sprites/soldiers/*_[0-9].png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
// General sprites: art/sprites/generals/<id>.png (ids as in docs/generals.md) -> unit def "g:<name>"
// per sprite: the old 64x64 sprite's opaque box (w, rows from its top to the frame bottom h, center offset cx), so the
// larger uncropped sprites keep their on-screen size and place (art/units/build_big.py writes it)
const SPRITE_METRICS = spriteMetrics as Record<string, { w: number; h: number; cx: number }>;
const JAMO = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ'; // 훈민정음's letters (the 24 in use today)
/** Skill shouts shown over the general when the skill fires. */
const SKILL_LABEL: Record<string, string> = { yisunsin: t('천자총통!'), yisunsin_charge: t('거북선 돌격!') };
const GENERAL_URLS = import.meta.glob('../../art/sprites/generals/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const spriteKey = (def: string) => 'spr_' + def.replace(/:/g, '_');

const T = 48; // map art tile size (art batch 2); unit sprites are 48 px tall too
const MARGIN = { left: 2, right: 2, top: 2, bottom: 3 }; // tiles of scenery around the play area
const MX = MARGIN.left * T;
const MY = MARGIN.top * T;
const BAR_Y = MY + (GEO.gridH + 2) * T + 14; // barracks row top (under each loop; 2-player map)
/** The 무기 각성 badge on a tile: the class icon's size (its 6.5 px circle), at most BADGE_MAX px on screen. */
const BADGE = 13;
const BADGE_MAX = 22;
export const CANVAS_W = MX + (GEO.width + MARGIN.right) * T;
export const CANVAS_H = MY + (GEO.height + MARGIN.bottom) * T;
// ?coop4: the 4-player co-op map (src/map4). The canvas keeps the 2-player size; the camera shows my zone (or the whole
// map), so the HUD around it is the same.
// The map of the current game: the scene switches (and rebuilds) when a game of the other mode starts.
let MODE4 = typeof location !== 'undefined' && new URLSearchParams(location.search).has('coop4');
// 2인 경쟁 (?vs practice, or a room's 경쟁 game): the 2-player canvas, two separate halves (src/sim/map.ts buildMapVs)
let MODEVS = !MODE4 && typeof location !== 'undefined' && new URLSearchParams(location.search).has('vs');
// 1인 (?solo, or a game from the 1인 button): the 2인 경쟁 map as is, the other half empty (the sim has only my road)
let MODESOLO = !MODE4 && !MODEVS && typeof location !== 'undefined' && new URLSearchParams(location.search).has('solo');
// 축성 (?hex, or a room's 축성 game): the tall hex field (src/sim/map.ts buildMapHex), its barracks block on the left
let MODEHEX = !MODE4 && !MODEVS && !MODESOLO && typeof location !== 'undefined' && new URLSearchParams(location.search).has('hex');
const geoFor = () => (MODE4 ? GEO4 : MODEVS || MODESOLO ? GEOVS : MODEHEX ? GEOHEX : GEO);
let G: MapGeo = geoFor();
let ZONES = MODE4 ? [0, 1, 2, 3] : MODEHEX ? [0] : [0, 1];
export const TEAM_NAMES = [t('홍군'), t('청군'), t('황군'), t('녹군')];
/** Barracks row top (px) of a zone: under its loop. */
const barY = (zone: number) => (MODE4 ? MY + ((G.zoneOffsetY?.[zone] ?? 0) + G.gridH + 2) * T + 14 : BAR_Y);
/** A barracks slot's top-left corner (world px): a row under the board; 축성: the 3 x 3 block left of the field. */
const slotXY = (zone: number, slot: number) => (MODEHEX ? { x: px(G.hex!.slots[slot].x), y: py(G.hex!.slots[slot].y) } : { x: px(G.zoneOffsetX[zone] + slot), y: barY(zone) });
/** 축성: a hex's outline (world px) on a graphics, filled and / or stroked by the caller's styles. */
function hexShape(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number) {
  g.beginPath();
  hexCorners(cx, cy, r).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
}
/** A cell's highlight (filled, and a frame of `line` px if given): a square tile, or the hex on the 축성 field. */
function cellMark(g: Phaser.GameObjects.Graphics, cx: number, cy: number, inset: number, line = 0) {
  if (MODEHEX) {
    hexShape(g, cx, cy, HEX_R * T - inset);
    g.fillPath();
    if (line) g.strokePath();
    return;
  }
  g.fillRect(cx - T / 2 + inset, cy - T / 2 + inset, T - 2 * inset, T - 2 * inset);
  if (line) g.strokeRect(cx - T / 2 + inset + 1, cy - T / 2 + inset + 1, T - 2 * inset - 2, T - 2 * inset - 2);
}
/** The world (px): the map with its margins (the 2-player map = the canvas). */
let WORLD_W = MX + (G.width + MARGIN.right) * T;
let WORLD_H = MY + (G.height + MARGIN.bottom) * T;
/** The other modes' maps into the browser cache, once, a while after the start at a low priority: not competing with
 *  the title and the first game, and a later mode switch (a room's 4인 / 경쟁 game) then loads them from the cache. */
let prefetched = false;
function prefetchMaps() {
  if (prefetched || typeof fetch === 'undefined') return;
  prefetched = true;
  setTimeout(() => {
    for (const u of [...MapArt.urls(), ...MapArtVs.urls(), ...MapArtHex.urls(), ...art4Urls()]) void fetch(u, { priority: 'low' } as RequestInit).catch(() => {});
  }, 20_000);
}

function setMapMode(mode: GameMode) {
  MODE4 = mode === 4;
  MODEVS = mode === 'vs';
  MODESOLO = mode === 'solo';
  MODEHEX = mode === 'hex';
  G = geoFor();
  ZONES = MODE4 ? [0, 1, 2, 3] : MODEHEX ? [0] : [0, 1];
  WORLD_W = MX + (G.width + MARGIN.right) * T;
  WORLD_H = MY + (G.height + MARGIN.bottom) * T;
}
const CENTER_ZONE = 100; // spotAt(): zone id for the shared center cells (4-player teams are 0..3)
const ULTIMATE_COLOR = '#ff9a5a'; // an 고대 general's skill hit (crit stays gold)
const MAX_FLOATS = 40; // floating damage numbers on screen at once
const AUG_FLOATS = 15; // (증강 개인)
/** 증강 개인 late game: past this many events in a tick the hits merge (mergeHits). */
const MERGE_HITS_FROM = 300;
type DmgEvent = Extract<SimEvent, { e: 'dmg' }>;
/**
 * A tick's hits as one per enemy (the amounts added, a crit if any was): late 증강 개인 deals tens of thousands of hits a
 * tick (the flash, the number and the sound of each froze phones; the numbers on one enemy merge on screen anyway). A
 * shot's own hits stay with it (merged within the events up to the next shot) and a killing hit stays just before its
 * kill. Only what the scene draws: the sim's events (stats, records) are untouched.
 */
function mergeHits(ev: SimEvent[]): SimEvent[] {
  const out: SimEvent[] = [];
  const at = new Map<number, number>(); // enemy -> its merged hit in out
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    if (e.e === 'dmg' && ev[i + 1]?.e !== 'kill') {
      const k = at.get(e.enemy);
      if (k !== undefined) {
        const o = out[k] as DmgEvent;
        o.amount += e.amount;
        o.dealt += e.dealt;
        if (e.crit) o.crit = true;
        continue;
      }
      at.set(e.enemy, out.length);
      out.push({ ...e });
      continue;
    }
    if (e.e === 'shot') at.clear();
    out.push(e);
  }
  return out;
}
const CHIBI_FLAMES = 100; // 적벽대화: flame sprites per wave over the whole map (the vfx pool holds 160)
// unit sprites (64 px canvas, figure 50-52 px) are drawn so the figure fills ~85% of the cell height
// The marks (kingdom flag | tier mark | category icon) sit along the cell's top edge. Name labels are screen-sized
// (NAME_WORLD_PX, at least NAME_MIN_PX on the screen, src/game/names.ts short forms) at the cell's bottom; 이름 표시 (prefs.nameMode) shows all, hides
// the ones that would overlap another, or only the selected one.
const UNIT_FILL = 0.9; // character height (head -> feet) / cell height, the same for every unit and every edition
const FEET_UP = 4; // the sprite's bottom this far above the cell's
// name labels: the web's 9 px (world) at the map's scale, like the units, but never under NAME_MIN_PX on the screen
// (zoomed out); drawn from a NAME_FONT px font
const NAME_WORLD_PX = 9;
const NAME_MIN_PX = 11;
// phones (landscape): a cell is at least MIN_TILE_CSS css px at the default fit (a general >= ~36 px tall at PHONE_FILL);
// name labels 9-11 css px by the sprite's size, never much wider than it (placeNames)
const MIN_TILE_CSS = 38;
const PHONE_FILL = 0.96;
const PHONE_NAME_MIN = 9;
const PHONE_NAME_MAX = 11;
const NAME_FONT = 16;
const PULSE_UP = 60; // attack pulse: 1.0 -> 1.10 in 60 ms, back in 120 ms (ease-out), anchored bottom-center
const PULSE_DOWN = 120;
const PULSE_PEAK = 1.1;
// tier base colors: grey, green, blue, purple, gold, red (신화: index 6, the shared rainbow, set per frame)
const TIER_COLOR = [0x9e9e9e, 0x66bb6a, 0x42a5f5, 0xab47bc, 0xffca28, 0xe53935, 0xffffff];
const GLOW_PAD = 3; // px kept free around elite+ sprites for their glow
const GLOW_BAKE = 8; // px of room each side of a baked-glow sprite (the halo's blur)
// outline glow strength by tier, stepped and soft so it never hides the sprite (normal / skilled: ground ring only)
const GLOW_STRENGTH = [0, 0, 0.2, 0.35, 0.35, 0.55, 0.8];
// general name labels by tier (rare purple, legend gold, ancient red; 신화 the rainbow), light enough to read on any ground
const NAME_COLOR = ['', '', '', '#d79bf0', '#ffd54f', '#ff6a5a', '#ffffff'];
const mythKey = (id: string) => `spr_myth_${id}`;

/** Padlock: the unit is never used as merge material. */
function padlock(g: Phaser.GameObjects.Graphics, x: number, y: number) {
  g.fillStyle(0x000000, 0.6);
  g.fillRoundedRect(x - 1, y - 1, 11, 12, 2);
  g.lineStyle(1.5, 0xffe082, 1);
  g.beginPath();
  g.arc(x + 4.5, y + 4, 2.6, Math.PI, 0, false);
  g.strokePath();
  g.fillStyle(0xffe082, 1);
  g.fillRect(x + 1, y + 4, 7, 5);
  g.fillStyle(0x5d4037, 1);
  g.fillRect(x + 4, y + 5.5, 1.5, 2);
}

/** Peach blossom (도원결의 buff on 유비, 관우, 장비): five petals around a yellow heart, a slow breath. */
function blossom(g: Phaser.GameObjects.Graphics, x: number, y: number, now: number) {
  const a = 0.8 + 0.2 * Math.sin(now / 350);
  g.fillStyle(0x000000, 0.45);
  g.fillCircle(x, y, 6.5);
  g.fillStyle(0xffa3c4, a);
  for (let i = 0; i < 5; i++) {
    const t = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    g.fillCircle(x + Math.cos(t) * 3.2, y + Math.sin(t) * 3.2, 2.6);
  }
  g.fillStyle(0xffe082, 1);
  g.fillCircle(x, y, 1.4);
}

/** Crossed blades in an ink circle with a red rim (악래와 호치 buff on 조조, 전위, 허저), a slow breath. */
function guardMark(g: Phaser.GameObjects.Graphics, x: number, y: number, now: number) {
  const a = 0.8 + 0.2 * Math.sin(now / 350);
  g.fillStyle(0x15100c, 0.85);
  g.fillCircle(x, y, 6.5);
  g.lineStyle(1.2, 0xc4362a, a);
  g.strokeCircle(x, y, 6.5);
  g.lineStyle(1.6, 0xf0e2c4, a);
  g.lineBetween(x - 3.5, y - 3.5, x + 3.5, y + 3.5);
  g.lineBetween(x + 3.5, y - 3.5, x - 3.5, y + 3.5);
}

/** Three claw strokes on an amber disc (강동의 호랑이 buff on 손견, 손책, 손권), a slow breath. */
function tigerMark(g: Phaser.GameObjects.Graphics, x: number, y: number, now: number) {
  const a = 0.8 + 0.2 * Math.sin(now / 350);
  g.fillStyle(0x2a1606, 0.85);
  g.fillCircle(x, y, 6.5);
  g.lineStyle(1.2, 0xf0a030, a);
  g.strokeCircle(x, y, 6.5);
  g.lineStyle(1.4, 0xffc860, a);
  for (const dx of [-2.6, 0, 2.6]) g.lineBetween(x + dx - 1.2, y - 3.6, x + dx + 1.2, y + 3.6);
}

/** Five gold dots on a ring around a red dot (오호대장군 buff on 관우, 장비, 조운, 마초, 황충), a slow breath. */
function fiveMark(g: Phaser.GameObjects.Graphics, x: number, y: number, now: number) {
  const a = 0.8 + 0.2 * Math.sin(now / 350);
  g.fillStyle(0x15100c, 0.85);
  g.fillCircle(x, y, 6.5);
  g.lineStyle(1.2, 0xffd34d, a);
  g.strokeCircle(x, y, 6.5);
  g.fillStyle(0xffd34d, a);
  for (let i = 0; i < 5; i++) {
    const t = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    g.fillCircle(x + Math.cos(t) * 3.6, y + Math.sin(t) * 3.6, 1.2);
  }
  g.fillStyle(0xc4362a, 1);
  g.fillCircle(x, y, 1.3);
}


/** Category icon (sword, spear, horse head, bow, fan) centered at x,y, ~11 px. */
function categoryIcon(g: Phaser.GameObjects.Graphics, cat: Category, x: number, y: number, color: number) {
  g.fillStyle(0x000000, 0.55);
  g.fillCircle(x, y, 6.5);
  g.lineStyle(1.6, color, 1);
  g.fillStyle(color, 1);
  switch (cat) {
    case 'sword':
      g.lineBetween(x - 3.5, y + 3.5, x + 3.5, y - 3.5);
      g.lineBetween(x - 3.5, y + 0.5, x - 0.5, y + 3.5); // guard
      break;
    case 'spear':
      g.lineBetween(x - 4, y + 4, x + 2, y - 2);
      g.fillTriangle(x + 4.5, y - 4.5, x + 0.5, y - 2.5, x + 2.5, y - 0.5);
      break;
    case 'cavalry':
      // horse head: neck + head + ear
      g.fillTriangle(x - 3, y + 4.5, x + 1, y - 3.5, x + 1.5, y + 4.5);
      g.fillTriangle(x + 0.5, y - 3.5, x + 4.5, y - 0.5, x + 1.5, y + 0.5);
      g.fillTriangle(x + 0.5, y - 3.5, x + 0.5, y - 5.5, x + 2, y - 3);
      break;
    case 'bow':
      g.beginPath();
      g.arc(x - 1.5, y, 4.5, -Math.PI / 2.4, Math.PI / 2.4, false);
      g.strokePath();
      g.lineStyle(1, color, 0.9);
      g.lineBetween(x + 0.4, y - 4.1, x + 0.4, y + 4.1); // string
      break;
    case 'strategist':
      g.slice(x, y + 3.5, 6, Phaser.Math.DegToRad(-150), Phaser.Math.DegToRad(-30), false);
      g.fillPath();
      g.lineStyle(1, 0x000000, 0.6);
      g.lineBetween(x, y + 3.5, x, y - 2);
      break;
  }
}
const DRAG_PX = 8; // a drag starts past this many screen px (a tap stays a tap; a phone's scaled-down stage too)
const LONG_PRESS_MS = 400; // a finger held still this long: the info card
const SWEEP_MS = 300; // a general held still this long (finger or mouse): 합성 by sweep (it can merge now; else the info card)
const CASTLE_HEX_BELOW = 72; // 축성: the castle image's px under its gate point (the frame's bottom)
const WALL_TAP_MS = 2500; // 축성 wall mode: a second tap on the same wall within this pulls it down
const LIFT = 0.85; // a finger drag: the general is drawn this many tiles above the finger (not under it), and it
// lands on the tile it is drawn over (the highlighted one), not the one under the finger

/**
 * Where an enemy is `d` tiles further on its way (the view's smoothing between ticks, a projectile's lead): along its
 * path; 축성: toward the hex it walks to (it stands still while it strikes a blocker), never past that hex's centre.
 */
function enemyAhead(e: Enemy, d: number): { x: number; y: number } {
  if (!MODEHEX) return pointAt(G.paths[e.side], e.dist + d);
  if (e.atk !== undefined || e.hc === undefined || d <= 0) return { x: e.x, y: e.y };
  const to = e.hc === -2 ? G.castle : G.hex!.cells[e.hc];
  const dx = to.x - e.x;
  const dy = to.y - e.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len <= d || len === 0) return { x: to.x, y: to.y };
  return { x: e.x + (dx / len) * d, y: e.y + (dy / len) * d };
}

const px = (tx: number) => MX + tx * T;
const py = (ty: number) => MY + ty * T;
const FACE_DX = 0.3; // tiles: a target this far to the side turns the unit
const FACE_HOLD_MS = 400; // keep a facing at least this long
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
  private enemyPool: { img: Phaser.GameObjects.Image; base: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image }[] = []; // reused enemy sprites
  private dustBudget = DUST_PER_S;
  private dustAt = 0;
  private stepShakeAt = 0;
  private hitStopUntil = 0; // big AoE kill: effects freeze for a moment
  // 손오공 (boss 90): 여의봉 (warning -> strike -> recover poses, the circle, the impact frames), 반도 복숭아 (a green
  // flash), the skill names over his head. Visual only: driven by the sim's staffWarn / staffStrike / peach events.
  private staff = new Map<number, { warnAt: number; strikeAt: number; x: number; y: number; fx?: Phaser.GameObjects.Image }>();
  // 백귀야행 mini-bosses' skills: when each one last acted (the cast / recover motion after its wind-up)
  private ykCast = new Map<number, number>();
  private peachAt = new Map<number, number>();
  private wfx!: WeaponFx; // 무기 각성: the awakening moment, weapon spirits, trails
  private wBadge = new Map<number, Phaser.GameObjects.Image>(); // 무기 각성: the weapon badge (bottom-right of the tile)
  private badgeHold = new Set<string>(); // 무기 각성: "team:name" whose badge waits for the big moment's weapon to land
  private primed = new Set<string>(); // weapon ids whose art is fetched (before any awakening)
  private wkLabels: { text: Phaser.GameObjects.Text; enemy: number; born: number }[] = [];
  private staffG!: Phaser.GameObjects.Graphics;
  // walk: screen px moved so far (the step phase follows the road, not the clock), steps: landings so far
  /** 증강 개인: each boss's last drawn look (보스 길들이기 draws the killed one as it was); kept a few seconds. */
  private bossSeen = new Map<number, { tex: string; frame: string; scale: number; x: number; y: number; t: number }>();
  /** 보스 길들이기: the look of the boss that fell at (x, y) tiles - its frame, walk frames and attack frames if it has them. */
  private tameLook(x: number, y: number): TameLook | undefined {
    const now = this.time.now;
    let b: { tex: string; frame: string; scale: number; x: number; y: number; t: number } | undefined;
    for (const [id, r] of this.bossSeen) {
      if (now - r.t > 4000) this.bossSeen.delete(id);
      else if (!b || Math.hypot(r.x - x, r.y - y) < Math.hypot(b.x - x, b.y - y)) b = r;
    }
    if (!b) {
      // (not seen falling - a reload: the round's boss frame, from whichever atlas has it)
      const br = Math.min(BALANCE.rounds.total, Math.max(10, Math.round(this.client.sim.round / 10) * 10));
      for (const tex of [ENEMY_ATLAS, YOKAI_ATLAS])
        for (const f of [`boss_${br}`, `boss_${br}_0`]) if (!b && this.textures.exists(tex) && this.textures.get(tex).has(f)) b = { tex, frame: f, scale: ENEMY_SCALE.boss ?? 1, x, y, t: now };
      if (!b) return undefined;
    }
    const at = this.textures.get(b.tex);
    const base = b.frame.replace(/_(\d|windup|impact|recover|cast)$/, '');
    const walk = at.has(`${base}_0`) && at.has(`${base}_3`) ? [0, 1, 2, 3].map((i) => `${base}_${i}`) : undefined;
    const atk = at.has(`${base}_impact`) ? [`${base}_windup`, `${base}_impact`, `${base}_recover`].filter((f) => at.has(f)) : at.has(`${base}_cast`) ? [`${base}_cast`, `${base}_recover`].filter((f) => at.has(f)) : undefined;
    return { tex: b.tex, frame: walk ? walk[0] : at.has(base) ? base : b.frame, scale: Math.abs(b.scale), walk, atk };
  }
  private enemyImg = new Map<number, { img: Phaser.GameObjects.Image; base: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; x: number; y: number; nx: number; ny: number; flip: boolean; round: number; walk: number; steps: number; name?: Phaser.GameObjects.Text }>();
  private shots: Shot[] = [];
  private augShoot = new AugShoot(this); // 증강 개인: the general's shooting animation
  private duelFloor = new DuelFloor(this); // 일기토: the painted arena floor (loaded at the first duel)
  private attackAt = new Map<number, number>(); // unit id -> time of its last attack (pulse restarts, never stacks)
  // unit id -> facing (sprites look right; flipped = looking left) and when it last turned
  private facing = new Map<number, { left: boolean; at: number }>();
  private spriteBox = new Map<string, Phaser.Geom.Rectangle>(); // texture key -> opaque bounds in the sprite
  private metric = new Map<string, { w: number; h: number; cx: number } | undefined>(); // texture key -> SPRITE_METRICS
  private alpha = 0;
  private press: Press | null = null;
  private lastTouch = false; // the last press was a finger (no hover tooltips then)
  private downOnMap = false; // the press began on the map (not on a HUD button: its lift is not a map tap)
  private longPressed = false; // a touch long press opened a unit's info card: its lift is not a click
  private hasSprite = new Set<string>();
  private lateSprites: [string, string][] = []; // generals' / 신화 sprites fetched after the start (key, url)
  private westSprites: [string, string, string, string][] = []; // 증강 개인's Western archers (key, url, def, id): only for that mode

  /** A 증강 game started in this scene (no restart): its Western archers' sprites too. */
  private westLater() {
    if (!this.westSprites.length || !this.client.aug) return;
    for (const [k, url, def, id] of this.westSprites) {
      this.lateSprites.push([k, url]);
      this.hasSprite.add(def);
      this.metric.set(k, SPRITE_METRICS[`generals/${id}`]);
    }
    this.westSprites = [];
    this.loadLater();
  }

  /** The generals' sprites, in the background once the scene runs (LINEAR, as the preloaded ones). */
  private loadLater() {
    const todo = this.lateSprites.filter(([k]) => !this.textures.exists(k));
    this.lateSprites = [];
    if (!todo.length) return;
    for (const [k, url] of todo) this.load.image(k, url);
    this.load.on('filecomplete', (key: string) => this.textures.exists(key) && this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR));
    this.load.start();
  }
  private starText = new Map<number, Phaser.GameObjects.Text>();
  private nameText = new Map<number, Phaser.GameObjects.Text>(); // generals' name labels
  private kingdomText = new Map<number, Phaser.GameObjects.Text>(); // generals' kingdom mark (촉 in a circle)
  private tipEl?: HTMLDivElement; // hover tooltip for generals (DOM)
  private tipHtml = '';
  private mouseX = 0;
  private mouseY = 0;
  private pressAt = 0; // touch: when the finger went down (0 = none / moved)
  private pressX = 0;
  private pressY = 0;
  private resistShown = new Map<number, number>(); // boss id -> time the next "보스 저항" may show
  private unitOvals = new Map<number, [Phaser.GameObjects.Image, Phaser.GameObjects.Image]>(); // shadow, tier base
  private coinFloat: ({ t: Phaser.GameObjects.Text; sum: number; born: number } | null)[] = [null, null];
  private marks!: Phaser.GameObjects.Graphics;
  // baked marks as pooled images (src/game/stamps.ts): under the units (g's depth), the marks (11), over (30)
  private stG!: StampLayer;
  private stM!: StampLayer;
  private stO!: StampLayer;
  private badgeText = new Map<number, Phaser.GameObjects.Text>();
  private badgeSeen = new Set<number>();
  private art!: MapArt | MapArt4 | MapArtVs | MapArtHex;
  private walls = new Map<number, Phaser.GameObjects.Image>(); // 축성: one image per wall (by hex)
  private wallTap = { cell: -1, at: 0 }; // 축성: a wall tapped once in wall mode (a second tap soon pulls it down)
  private blowAt = new Map<number, number>(); // 축성: hex -> time of the last blow on it (a shake / flash)
  private hexG?: Phaser.GameObjects.Graphics;
  private castleBar?: CastleBar;
  private castleBars: CastleBar[] = []; // 2인 경쟁: one per player's castle
  private vfx!: Vfx;
  private skillFx!: SkillFx;
  private sounds!: SoundDirector;
  private hitFlash = new Map<number, number>(); // enemy id -> flash white until (ms)
  // 일기토: the panel, each duel general's walk (distance -> the step bounce), a champion's warning shapes, the
  // generals' white hit flash (until, ms)
  private duelPanel?: DuelPanel;
  private mythUi?: MythUi;
  private mythAura = new Map<number, number>(); // 신화: the unit's next aura sheet (ms)
  private lubuTrailAt = 0; // 인중여포: his next dash afterimage (ms)
  private duelWalk = new Map<number, { x: number; y: number; w: number }>();
  private duelWarns: { enemy: number; shape: string; x: number; y: number; r: number; x1?: number; y1?: number; until: number }[] = [];
  private duelFlash = new Map<number, number>();
  // 일기토: positions at the last two input-clock steps (u<id>: a general, e<id>: an enemy) for the in-between frames,
  // the time each general went down (its tilt and fade)
  private duelSnap = { clk: -1, prev: new Map<string, { x: number; y: number }>(), cur: new Map<string, { x: number; y: number }>() };
  private duelKo = new Map<number, number>();
  private champLoad = false;
  private champs = new Map<number, { img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; walk: number; x: number; y: number; name?: Phaser.GameObjects.Text }>();
  // An enemy the sim killed on fire stays on screen, still walking, until the projectile that killed it lands
  // (view only): last frame's enemies, ids with a hit still in the air (until when), and the walking copies.
  private lastEnemies = new Map<number, Enemy>();
  private lateHit = new Map<number, number>();
  private ghosts = new Map<number, { e: Enemy; at: number; until: number }>();
  private floats: { t: Phaser.GameObjects.Text | Phaser.GameObjects.BitmapText; x: number; y: number; born: number; total: number; crit: boolean; skill: number; enemy?: number }[] = [];
  private augNumAvg = 0; // 증강 개인: the running average hit (a number shows only when a hit is well above it, a crit or a boss's)
  private skillHit = new Map<string, { until: number; lvl: number }>(); // general def key -> its skill just went off (its hits land as skill hits)
  private skillNameAt = new Map<number, number>(); // unit id -> next time its skill name may pop up

  constructor(private client: Client) {
    super('game');
    partyScene((c) => this.showClient(c));
  }

  /** 개인 모드 넘겨 보기: draw this client's game (another member's, watched; or mine again). The scene starts over on it;
   *  my own client keeps running by itself. */
  private showClient(c: Client) {
    if (c === this.client) return;
    this.client = c;
    this.duelPanel?.destroy();
    this.mythUi?.destroy();
    this.duelPanel = this.mythUi = undefined;
    if (this.sys.isActive()) this.scene.restart();
  }

  preload() {
    this.load.on('progress', (v: number) => loadingProgress(v)); // the ONE store app's loading screen (src/platform/onestore.ts)
    // the kingdom flags' hanja font (CSS @font-face): load it now, canvas text does not wait for it
    if (typeof document !== 'undefined') void document.fonts?.load("900 10px 'KingdomHanja'").catch(() => {});
    for (const [path, url] of Object.entries(SPRITE_URLS)) {
      const m = path.match(/([a-z]+)_(\d)\.png$/);
      if (!m) continue;
      const def = `s:${m[1]}:${m[2]}`;
      this.load.image(spriteKey(def), url);
      this.hasSprite.add(def);
      this.metric.set(spriteKey(def), SPRITE_METRICS[`soldiers/${m[1]}_${m[2]}`]);
    }
    // the generals' and 신화 sprites (a few hundred files): fetched right after the scene starts (create: loadLater), not
    // before the first frame (2026-12-11: they were most of a first game's requests); a general drawn before its sprite
    // is in shows its token for that moment. 증강 개인's Western archers only in that mode.
    const byId = new Map(Object.entries(GENERAL_INFO).map(([name, g]) => [g.id, name]));
    const west = new Set(AUG_ONLY.map((g) => g.id));
    for (const [path, url] of Object.entries(GENERAL_URLS)) {
      const id = path.match(/([a-z]+)\.png$/)?.[1] ?? '';
      const name = byId.get(id);
      if (!name) continue;
      if (west.has(id) && !this.client.aug) {
        this.westSprites.push([spriteKey(`g:${name}`), url, `g:${name}`, id]); // (queued when a 증강 game starts: westLater)
        continue;
      }
      this.lateSprites.push([spriteKey(`g:${name}`), url]);
      this.hasSprite.add(`g:${name}`);
      this.metric.set(spriteKey(`g:${name}`), SPRITE_METRICS[`generals/${id}`]);
    }
    for (const [id, url] of Object.entries(MYTH_SPRITE)) {
      this.lateSprites.push([mythKey(id), url]);
      this.metric.set(mythKey(id), SPRITE_METRICS[`generals/${id}`]);
    }
    for (const g of MYTH_ONLY) if (MYTH_SPRITE[g.id]) this.hasSprite.add(`g:${g.name}`); // (세종대왕: always mythic - his mythic picture is his)
    // only this mode's map (each is 1.3-3.9 MB and a big texture); a mode switch restarts the scene, which loads the
    // next one (prefetched a little after the start: prefetchMaps)
    MapArt.preload(this, !MODE4 && !MODEVS && !MODESOLO && !MODEHEX); // the arena atlas; the 2인 협동 GPT map
    if (MODEVS || MODESOLO) MapArtVs.preload(this); // 2인 경쟁 / 1인 map
    if (MODEHEX) MapArtHex.preload(this); // 축성: its castle (the ground is drawn in code)
    if (MODE4) preloadArt4(this); // the 4-player map's GPT art and atlas
    Vfx.preload(this);
    this.load.spritesheet('stele', STELE_URL, { frameWidth: STELE_META.frameWidth, frameHeight: STELE_META.frameHeight }); // 광개토대왕릉비
    const ei = Object.entries(ENEMY_URLS).find(([p]) => p.endsWith('.webp'))?.[1];
    const ej = Object.entries(ENEMY_URLS).find(([p]) => p.endsWith('.json'))?.[1];
    if (ei && ej) this.load.atlas(ENEMY_ATLAS, ei, ej);
  }

  /** A sprite with its tier glow baked in (WebGL; once per sprite, colour and strength): the sprite on a canvas GLOW_BAKE
   *  px larger each side, a soft halo of the colour around its shape under it (a canvas shadow - every browser has it),
   *  as Phaser's glow FX drew it (distance GLOW_PAD, outer strength s). Same pixel scale: its metric is the sprite's. */
  private glowBaked(key: string, color: number, s: number): string {
    const k = `glow|${key}|${color}|${s}`;
    if (this.textures.exists(k)) return k;
    if (!this.textures.exists(key)) return key;
    const src = this.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const w = src.width, h = src.height, P = GLOW_BAKE;
    const c = document.createElement('canvas');
    c.width = w + 2 * P;
    c.height = h + 2 * P;
    const g = c.getContext('2d')!;
    // the halo: the sprite's shadow only (the sprite drawn far off the canvas, its shadow shifted back), twice for strength
    const rgb = `${(color >> 16) & 255},${(color >> 8) & 255},${color & 255}`;
    g.shadowColor = `rgba(${rgb},${Math.min(1, s * 0.9)})`;
    g.shadowBlur = GLOW_PAD * 1.6;
    g.shadowOffsetX = 100000;
    for (let i = 0; i < (s >= 0.5 ? 2 : 1); i++) g.drawImage(src, P - 100000, P);
    g.shadowColor = 'transparent';
    g.shadowOffsetX = 0;
    g.drawImage(src, P, P);
    const t = this.textures.addCanvas(k, c);
    t?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const m = this.metric.get(key);
    if (m) this.metric.set(k, m);
    this.glowPad.set(k, [P, h]);
    return k;
  }
  private glowPad = new Map<string, [number, number]>();
  /** The feet anchor (the sprite's bottom middle) of a sprite or its baked-glow copy. */
  private glowOrigin(im: Phaser.GameObjects.Image, key: string) {
    const gp = this.glowPad.get(key);
    im.setOrigin(0.5, gp ? (gp[1] + gp[0]) / (gp[1] + 2 * gp[0]) : 1);
  }

  /** A map switch (the scene restarts for another mode): the other maps' big art leaves GPU memory (2026-12-11: the
   *  page starts on the 2인 map, so a 1인 / 증강 game kept its 3-8 MB pictures); a later switch back loads it again. */
  private dropOtherMaps() {
    const keep = MODE4 ? 'm4' : MODEVS || MODESOLO ? 'vs' : MODEHEX ? 'hex' : '2p';
    const MAPS: Record<string, string[]> = { '2p': ['gpt2p', 'gpt2p_castle'], m4: ['gpt4p', 'gpt4p_castle', 'm4ground'], vs: ['gptvs', 'gptvs_castle', 'vsground'], hex: ['hexforest', 'hexground'] };
    const need = new Set([...MAPS[keep], ...(MODEHEX ? ['gptvs', 'gptvs_castle'] : [])]);
    for (const k of Object.values(MAPS).flat()) if (!need.has(k) && this.textures.exists(k)) this.textures.remove(k);
  }

  create() {
    ((this.later = []), (this.laterNext = Infinity)); // (a restart: the old scene's hits in the air are gone, as its timers were)
    this.dropOtherMaps();
    loadingDone(); // (every asset is in: the ONE store app may show the game)
    prefetchMaps();
    setPlayRects(() => this.playRects()); // the HUD keeps clear of these (src/game/hudfit.ts)
    (window as unknown as { __playRects: () => unknown }).__playRects = () => this.playRects(); // tests / layout checks
    // DEV: the duel arena's box on screen (client px) - art sizing / screenshots
    if (import.meta.env.DEV)
      (window as unknown as { __duelBox: () => unknown }).__duelBox = () => {
        const d = this.client.sim.duel;
        const A = arenaFor(d?.a);
        const cam = this.cameras.main;
        const r = this.game.canvas.getBoundingClientRect();
        const k = r.width / this.game.canvas.width;
        const sx = (wx: number) => r.left + ((wx - cam.worldView.x) * cam.zoom + cam.x) * k;
        const sy = (wy: number) => r.top + ((wy - cam.worldView.y) * cam.zoom + cam.y) * k;
        return { duel: !!d, a: d?.a ?? 'solo', phase: d?.phase, x: Math.round(sx(px(A.x0))), y: Math.round(sy(py(A.y0))), w: Math.round(sx(px(A.x1)) - sx(px(A.x0))), h: Math.round(sy(py(A.y1)) - sy(py(A.y0))), dpr: devicePixelRatio };
      };
    // DEV: my units on screen (id, tier, client px) - gesture tests (합성 by sweep)
    if (import.meta.env.DEV)
      (window as unknown as { __unitsOnScreen: () => unknown }).__unitsOnScreen = () => {
        const cam = this.cameras.main;
        const r = this.game.canvas.getBoundingClientRect();
        const k = r.width / this.game.canvas.width;
        return this.client.sim.units
          .filter((u) => u.team === this.client.team && (u.cell >= 0 || u.slot >= 0))
          .map((u) => {
            const q = u.cell >= 0 ? cellPos(G, isCenterCell(u.cell) ? CENTER_ZONE : this.client.team, u.cell) : null;
            const sq = u.cell >= 0 ? null : slotXY(this.client.team, u.slot);
            const sx = ((q ? px(q.x) : sq!.x + T / 2) - cam.worldView.x) * cam.zoom + cam.x;
            const sy = ((q ? py(q.y) : sq!.y + T / 2) - cam.worldView.y) * cam.zoom + cam.y;
            return { id: u.id, tier: getDef(u.def).tier, x: Math.round(r.left + sx * k), y: Math.round(r.top + sy * k) };
          });
      };
    (window as unknown as { __canStand: (unit: number, cell: number) => boolean }).__canStand = (unit, cell) => { // tests: may this general stand there
      const u = this.client.sim.units.find((x) => x.id === unit);
      return !!u && canStandOn(getDef(u.def), cell);
    };
    // a restart (map switch) keeps this instance: forget the old game objects
    this.unitText = new Map();
    this.unitSprite = new Map();
    this.enemyText = new Map();
    this.enemyPool = [];
    this.enemyImg = new Map();
    this.staff = new Map();
    this.peachAt = new Map();
    this.wkLabels = [];
    this.shots = [];
    this.attackAt = new Map();
    this.facing = new Map();
    this.press = null;
    this.starText = new Map();
    this.nameText = new Map();
    this.kingdomText = new Map();
    this.tipEl?.remove();
    this.tipEl = undefined;
    this.tipHtml = '';
    this.resistShown = new Map();
    this.unitOvals = new Map();
    this.coinFloat = [null, null];
    this.badgeText = new Map();
    this.badgeSeen = new Set();
    this.castleBar = undefined;
    this.castleBars = [];
    this.walls = new Map();
    this.blowAt = new Map();
    this.camView = '';
    this.zoneTag = undefined; // (the scene's objects are new after a restart)
    this.zoneKey = '';
    this.pan = null;
    this.cameras.main.setZoom(RES).centerOn(CANVAS_W / 2, CANVAS_H / 2).removeBounds(); // RES: src/game/res.ts
    this.pcam.key = ''; // (phones: framePhone frames my camp again)
    // canvas text at the screen's resolution (the camera zooms by RES): every text gets resolution textRes() unless set
    const addText = this.add.text.bind(this.add);
    this.add.text = ((x: number, y: number, t: string | string[], st: Phaser.Types.GameObjects.Text.TextStyle = {}) =>
      addText(x, y, t, { resolution: textRes(), ...st })) as typeof this.add.text;
    const onRes = () => {
      this.cameras.main.setViewport(0, 0, this.scale.width, this.scale.height);
      if (PHONE_CAM) this.pcam.key = ''; // framePhone fits it again
      else if (MODE4 || MODEHEX) this.camView = ''; // frameCamera fits it again
      else this.cameras.main.setZoom(RES).centerOn(CANVAS_W / 2, CANVAS_H / 2);
      this.baseZoom = PHONE_CAM ? 0 : MODE4 || MODEHEX ? 0 : RES;
    };
    onRes();
    this.game.events.on('renderres', onRes);
    this.events.once('shutdown', () => this.game.events.off('renderres', onRes));
    for (const def of this.hasSprite) if (this.textures.exists(spriteKey(def))) this.textures.get(spriteKey(def)).setFilter(Phaser.Textures.FilterMode.LINEAR); // 2x art, drawn smaller
    // the generals' sprites: shortly after the title is up (it loads first), or at once at the first tap (the lobby, a
    // room: they are in by the time a game starts - no token in place of a general's picture)
    const later = () => this.sys.isActive() && this.loadLater();
    this.time.delayedCall(2000, later);
    window.addEventListener('pointerdown', later, { once: true });
    this.events.once('shutdown', () => window.removeEventListener('pointerdown', later));
    this.art = MODE4
      ? new MapArt4(this, MAP4, { T, M: MARGIN.left, W: WORLD_W, H: WORLD_H, px, py, barY, sea: 40 * T })
      : MODEHEX
        ? new MapArtHex(this, { T, px, py, barY: BAR_Y, margin: MARGIN, W: WORLD_W, H: WORLD_H })
      : MODEVS || MODESOLO
        ? new MapArtVs(this, { T, px, py, barY: BAR_Y, margin: MARGIN }, MODESOLO)
        : new MapArt(this, { T, px, py, barY: BAR_Y, margin: MARGIN });
    if (PHONE_CAM) this.framePhone(0);
    else if (MODE4 || MODEHEX) this.frameCamera();
    if (!this.art.draw()) this.drawShapes(); // no atlas: placeholder shapes
    this.outsideFill();
    this.drawBarracks();
    this.g = this.add.graphics();
    this.over = this.add.graphics().setDepth(30);
    this.staffG = this.add.graphics().setDepth(5); // 여의봉's warning circle, on the ground under the units
    this.wfx = new WeaponFx(this, T);
    this.genFx = undefined; // (a restarted scene: new images)
    this.wBadge = new Map();
    this.marks = this.add.graphics().setDepth(11);
    this.hexG = this.add.graphics().setDepth(12); // 축성: wall / unit HP bars
    this.stG = new StampLayer(this, 0);
    this.stM = new StampLayer(this, 11);
    this.stO = new StampLayer(this, 30);
    // castle HP and the center counters live in the HUD top / bottom bars (src/game/ui.ts)
    this.input.mouse?.disableContextMenu();
    if (this.input.manager.pointersTotal < 3) this.input.addPointer(1); // (two fingers: pinch zoom)
    this.mountZoomCtl();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('touchdebug')) this.mountTouchDebug();
    // iOS cancels a touch for a system gesture (an edge swipe, a long press's magnifier, a notification): the lift never comes, so the press and the
    // "first finger" are dropped here - the next touch starts clean
    const touchCancel = () => ((this.touchId = -1), (this.downOnMap = false), this.cancelPress(), (this.pan = null), this.tdLog('touchcancel: press dropped'));
    window.addEventListener('touchcancel', touchCancel);
    window.addEventListener('pointercancel', touchCancel);
    this.events.once('shutdown', () => (window.removeEventListener('touchcancel', touchCancel), window.removeEventListener('pointercancel', touchCancel)));
    // the duel tray's drop (portrait phones): a screen point (css px) -> the arena cell under it
    this.client.duelCellAtScreen = (x, y) => {
      const s = this.client.sim;
      if (!s.duel) return -1;
      const r = this.game.canvas.getBoundingClientRect();
      const k = this.game.canvas.width / (r.width || 1);
      const w = this.cameras.main.getWorldPoint((x - r.left) * k, (y - r.top) * k);
      return duelCellAt(s, (w.x - MX) / T, (w.y - MY) / T);
    };
    // the mouse left the canvas: no press. (Not a finger: a card opening under it reads as leaving, and the drag died)
    this.input.on('gameout', () => !this.lastTouch && this.cancelPress());
    // the mouse wheel zooms toward the cursor; Shift + wheel or a touchpad's sideways swipe still scrolls the view
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, dx: number, dy: number) => {
      if (p.event.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        const cam = this.cameras.main;
        const [mx, my] = p.event.shiftKey && !dx ? [dy, 0] : [dx, dy];
        if (PHONE_CAM) this.phoneLook(this.pcam.cx + mx / cam.zoom, this.pcam.cy + my / cam.zoom);
        else this.scrollCam(cam.scrollX + mx / cam.zoom, cam.scrollY + my / cam.zoom);
        return;
      }
      if (dy) this.zoomBy(dy > 0 ? 1 / ZOOM_STEP : ZOOM_STEP, p.x, p.y);
    });
    this.vfx = new Vfx(this);
    if (import.meta.env.DEV) // dev: play a pixelfx sheet (art/fx-pixelfx/<name>, loaded on first use) on a cell (tiles), a burst at impact
      (window as unknown as { __pixelfx: unknown }).__pixelfx = (name: string, tx: number, ty: number, flip = false) => {
        const play = () =>
          this.vfx.pixelfx(name, px(tx), py(ty), { scale: 0.5, flip, onImpact: (freeze) => {
            this.vfx.burst(px(tx), py(ty), 0xffe9a8, 0.6);
            if (freeze) this.vfx.shake(freeze); // (the act's hit-stop, as a shake)
            (window as unknown as { __pixelfxHit: unknown }).__pixelfxHit = { name, at: Math.round(this.time.now), freeze };
          } });
        if (this.vfx.hasPixelfx(name)) return play();
        loadPixelfx(this, name, `/art/fx-pixelfx/${name}/${name}.png`, `/art/fx-pixelfx/${name}/${name}.json`);
        this.load.once('complete', play);
        this.load.start();
        return -1; // (loading: plays when loaded)
      };
    if (import.meta.env.DEV) (window as unknown as { __augUnits: unknown }).__augUnits = () => this.client.sim.units.map((u) => ({ id: u.id, team: u.team, cell: u.cell, def: u.def })); // (dev: the touch tests read where the general stands)
    if (import.meta.env.DEV) // dev: one 증강 개인 effect (kind, tile x, y, r, tile x1, y1) through the same path as the sim's events
      (window as unknown as { __augFx: unknown }).__augFx = (k: string, x: number, y: number, r?: number, x1?: number, y1?: number, n?: number) => void this.augFxGet().add({ e: 'augFx', k, x, y, r, x1, y1, n }, this.time.now);
    this.sounds = new SoundDirector(this.client);
    this.skillFx = new SkillFx(this.vfx, {
      px,
      py,
      unit: (id) => this.unitFx(id),
      lead: (id, ms) => this.leadAt(id, ms),
      awakened: (id) => {
        const u = this.client.sim.units.find((o) => o.id === id);
        return !!u && awakeOn(this.client.sim, u, getDef(u.def));
      },
    });
    // (one listener per client: only the one on screen draws its events - 개인 모드 넘겨 보기 switches it)
    if (!this.heard.has(this.client)) {
      const c = this.client;
      this.heard.add(c);
      c.onEvents((ev) => c === this.client && this.onSimEvents(ev));
    }
  }

  private drawShapes() {
    const s = this.add.graphics();
    for (const zone of ZONES) {
      const ox = G.zoneOffsetX[zone];
      for (let c = 0; c < G.cellCount; c++) {
        const p = cellPos(G, zone, c);
        s.fillStyle(cellNextToRoad(G, c) ? 0x35553a : 0x2b4430, 1);
        s.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
      s.fillStyle(0x7a6146, 1);
      for (let x = 0; x < G.gridW + 2; x++) {
        for (const y of [0, G.gridH + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
      for (let y = 1; y <= G.gridH; y++) {
        for (const x of [0, G.gridW + 1]) s.fillRect(px(ox + x), py(y), T, T);
      }
    }
    // bridge between the loops (top row of the gap) and the center corridor down to the castle
    s.fillStyle(0x7a6146, 1);
    if (G.zoneOffsetX.length > 1) s.fillRect(px(G.gridW + 2), py(0), (G.zoneOffsetX[1] - G.gridW - 2) * T, T);
    s.fillStyle(0x86663f, 1);
    s.fillRect(px(G.corridorX), py(G.corridorTop), T, (G.corridorBottom - G.corridorTop + 1) * T);
    // shared center cells
    for (const c of G.centerCells) {
      s.fillStyle(0x4a3f5c, 1);
      s.fillRect(px(c.x - 0.5) + 1, py(c.y - 0.5) + 1, T - 2, T - 2);
      s.lineStyle(1, 0xb39ddb, 0.6);
      s.strokeRect(px(c.x - 0.5) + 1, py(c.y - 0.5) + 1, T - 2, T - 2);
    }
    // castle at the bottom of the corridor
    const cx0 = px(G.castle.x - 0.5);
    const cy0 = py(G.castle.y - 0.5);
    s.fillStyle(0x8d6e63, 1);
    s.fillRect(cx0 - T * 0.5, cy0 + 2, T * 2, T - 4);
    s.lineStyle(2, 0xffe082, 1);
    s.strokeRect(cx0 - T * 0.5, cy0 + 2, T * 2, T - 4);
    for (const side of [0, 1] as const) {
      const p0 = G.paths[side].points[0];
      s.fillStyle(0xb71c1c, 1);
      const dir = side === 0 ? 1 : -1;
      s.fillTriangle(px(p0.x) - 10 * dir, py(p0.y) - 12, px(p0.x) - 10 * dir, py(p0.y) + 12, px(p0.x) + 12 * dir, py(p0.y));
    }
  }

  /** Barracks slots and labels (drawn over the map art or the placeholder shapes). */
  private drawBarracks() {
    const s = this.add.graphics();
    this.barLabels = ZONES.map((zone) =>
      this.add.text(slotXY(zone, 0).x + 4, slotXY(zone, 0).y - 15, tt`${TEAM_NAMES[zone]} 병영`, {
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f7ecd2',
        stroke: '#1a0f06',
        strokeThickness: 3,
        resolution: textRes(),
      }).setVisible(!PHONE_CAM), // (phones: none - cut at the screen's edge and over the units' heads; my camp is the one framed)
    );
    for (const zone of ZONES) {
      for (let i = 0; i < BALANCE.team.barracksSlots; i++) {
        if (this.art.ready) continue; // the map art paints woven mats there
        s.lineStyle(1, 0x607d8b, 1);
        s.fillStyle(0x1c262b, 0.85);
        s.fillRect(slotXY(zone, i).x + 2, slotXY(zone, i).y + 2, T - 4, T - 4);
        s.strokeRect(slotXY(zone, i).x + 2, slotXY(zone, i).y + 2, T - 4, T - 4);
      }
    }
  }

  /**
   * Where the game needs input, in stage px (the 1200x720 box the HUD lives in; src/game/hudfit.ts keeps the HUD
   * clear of these): every board cell, barracks slot, shared cell and road tile, each with its kind. Off-screen ones
   * (4-player zoom) are left out.
   */
  playRects(): { kind: 'cell' | 'slot' | 'shared' | 'road'; zone: number; i: number; x: number; y: number; w: number; h: number }[] {
    const cam = this.cameras.main;
    const k = STAGE_WIDTH / this.game.canvas.width; // backing store px -> stage px (the canvas fills the stage)
    const view = cam.worldView;
    // the camera's viewport (phones: the field right of the left column, under the top bar)
    const r = PHONE_CAM
      ? { left: 0, top: 0, right: STAGE_WIDTH, bottom: CANVAS_H } // (phones: the camera covers the whole screen)
      : { left: cam.x * k, top: cam.y * k, right: (cam.x + cam.width) * k, bottom: (cam.y + cam.height) * k };
    const out: ReturnType<GameScene['playRects']> = [];
    const add = (kind: (typeof out)[number]['kind'], zone: number, i: number, wx: number, wy: number) => {
      const x = r.left + (wx - view.x) * cam.zoom * k;
      const y = r.top + (wy - view.y) * cam.zoom * k;
      const w = T * cam.zoom * k;
      if (x + w <= r.left || y + w <= r.top || x >= r.right || y >= r.bottom) return;
      // the visible part only (4-player zoom: cells cut by the canvas edge)
      const x0 = Math.max(x, r.left);
      const y0 = Math.max(y, r.top);
      out.push({ kind, zone, i, x: x0, y: y0, w: Math.min(x + w, r.right) - x0, h: Math.min(y + w, r.bottom) - y0 });
    };
    for (const zone of ZONES) {
      for (let c = 0; c < G.cellCount; c++) {
        const p = cellPos(G, zone, c);
        add('cell', zone, c, px(p.x - 0.5), py(p.y - 0.5));
      }
      for (let i = 0; i < BALANCE.team.barracksSlots; i++) add('slot', zone, i, slotXY(zone, i).x, slotXY(zone, i).y);
    }
    G.centerCells.forEach((c, i) => add('shared', CENTER_ZONE, i, px(c.x - 0.5), py(c.y - 0.5)));
    const seen = new Set<string>();
    G.paths.forEach((path, zone) => {
      for (let d = 0; d <= path.length; d += 0.5) {
        const p = pointAt(path, Math.min(d, path.length));
        const key = `${Math.floor(p.x)},${Math.floor(p.y)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        add('road', zone, seen.size, px(Math.floor(p.x)), py(Math.floor(p.y)));
      }
    });
    return out;
  }

  private slotPos(zone: number, slot: number) {
    const p = slotXY(zone, slot);
    return { x: p.x + T / 2, y: p.y + T / 2 };
  }

  private unitScreenPos(u: Unit) {
    const f = duelFighter(this.client.sim, u.id);
    if (f) {
      // 일기토: where it stands in the duel (between the sim's steps), a little bounce per step (the distance it walked),
      // facing where it walks, or its target when it stands
      const p = this.duelAt(`u${u.id}`, f.x, f.y);
      const x = px(p.x);
      const y = py(p.y);
      const w = this.duelWalk.get(u.id) ?? { x, y, w: 0 };
      const dx = x - w.x;
      const len = Math.hypot(dx, y - w.y);
      if (len < 40) w.w += len;
      ((w.x = x), (w.y = y));
      this.duelWalk.set(u.id, w);
      const now = this.time.now;
      const fighting = this.client.sim.duel?.phase === 'fight';
      const e = fighting && f.tgt >= 0 ? this.client.sim.duel?.sub.enemies.find((o) => o.id === f.tgt) : undefined;
      if (e) {
        // straight at it (no hold: the fight turns fast)
        const left = e.x < f.x;
        const fc = this.facing.get(u.id);
        if (!fc) this.facing.set(u.id, { left, at: now });
        else if (fc.left !== left && Math.abs(e.x - f.x) > 0.05) ((fc.left = left), (fc.at = now));
      } else if (Math.abs(dx) > 0.4) this.face(u.id, dx, now);
      return { x, y: y - Math.abs(Math.sin((w.w / 14) * Math.PI)) * 3 };
    }
    const at = placedAt(this.client.sim, u.id); // 일기토: dragged to a duel cell (it stands there now)
    if (at) return { x: px(at.x), y: py(at.y) };
    if (u.myth && u.cell >= 0 && !isCenterCell(u.cell) && getDef(u.def).skill === 'lubu') {
      // 신화 여포's 적토마 질주: where he rides on his road now (facing the way he rides)
      const p = unitPos(this.client.sim, u);
      const x = px(p.x), y = py(p.y);
      const last = this.duelWalk.get(u.id);
      if (last && Math.abs(x - last.x) > 0.5) this.face(u.id, x - last.x, this.time.now);
      this.duelWalk.set(u.id, { x, y, w: 0 });
      return { x, y };
    }
    if (u.cell >= 0) {
      const p = cellPos(G, u.team, u.cell);
      return { x: px(p.x), y: py(p.y) };
    }
    return this.slotPos(u.team, u.slot);
  }

  /**
   * Hover tooltip (DOM, crisp at any scale) for a unit (board or barracks) or an enemy / boss under the mouse; on a
   * touch screen a long press (held still) shows it until the finger lifts. Flips at the window's edges.
   */
  private tipSize?: { width: number; height: number };
  private hoverTip(dragging: unknown) {
    const ptr = this.input.activePointer;
    if (!this.tipEl) {
      this.tipEl = document.createElement('div');
      this.tipEl.className = 'unittip';
      document.body.append(this.tipEl);
      const move = (e: PointerEvent) => {
        this.mouseX = e.clientX;
        this.mouseY = e.clientY;
        if (this.pressAt && Math.hypot(e.clientX - this.pressX, e.clientY - this.pressY) > 10) this.pressAt = 0; // moved: no long press
      };
      const down = (e: PointerEvent) => ((this.lastTouch = e.pointerType !== 'mouse'), (this.pressAt = this.lastTouch ? performance.now() : 0), (this.pressX = e.clientX), (this.pressY = e.clientY), move(e));
      const up = () => (this.pressAt = 0);
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      this.events.once('shutdown', () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerdown', down);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        this.tipEl?.remove();
        this.tipEl = undefined;
      });
    }
    const touch = this.pressAt > 0 && performance.now() - this.pressAt > LONG_PRESS_MS;
    // a mouse: on hover; a finger: only while held (a tap leaves no tooltip behind)
    const sAg = this.client.sim.ag;
    // 증강 개인 on a phone: the selected general's tooltip stays up (a long press shows it too)
    const augSel = !!sAg && this.lastTouch && !dragging && this.client.selected === sAg.unit;
    const show = !dragging && (touch || augSel || (!this.lastTouch && !ptr.isDown && !this.pressAt));
    let html = '';
    let cls = 'unittip';
    if (show) {
      const sp = this.spotAt(ptr.worldX, ptr.worldY);
      const pressed = touch && this.press ? this.client.sim.units.find((x) => x.id === this.press!.unit) : undefined;
      const u = pressed ?? (augSel ? this.client.sim.units.find((x) => x.id === sAg!.unit) : sp ? this.unitAtSpot(sp) : undefined);
      // (a general armed for 합성 by sweep: its card waits for the lift - opened over the map now, it would take the
      // finger's moves away from the game; the small tooltip shows meanwhile)
      if (u && touch && !this.client.mergePick && !this.client.sim.ag && this.sweepArm !== u.id) {
        // a long press on a unit (phone): the full info card instead of the tooltip; the lift is not a click. The
        // press stays: moving the finger on from there still drags the general (people hold, then move; the card
        // closes then)
        this.client.selected = u.id;
        this.client.detail = true;
        this.pressAt = 0;
        this.longPressed = true;
      } else if (u) {
        html = unitTipHtml(this.client.sim, u);
        cls += ` ptier-${getDef(u.def).tier}`;
      } else {
        // the nearest enemy within ~half a tile of the pointer (bosses: a tile)
        let best: Enemy | undefined;
        let bd = Infinity;
        for (const e of this.client.sim.enemies) {
          const p = enemyPos(e);
          const d = Math.hypot(px(p.x) - ptr.worldX, py(p.y) - 10 - ptr.worldY);
          if (d < (e.tier === 'boss' ? T : T * 0.5) && d < bd) ((best = e), (bd = d));
        }
        if (best) {
          const bossRound = Math.min(BALANCE.rounds.total, Math.max(10, Math.round(this.client.sim.round / 10) * 10));
          const name = best.tier === 'boss' ? (td(BOSS_NAME[bossRound] ?? '보스')) : best.kind ? KIND_KO[best.kind] : tt`${BALANCE.factions[best.faction % BALANCE.factions.length]} ${CATEGORY_KO[best.category]}병`;
          html = enemyTipHtml(best, name, enemySpeed(best));
          cls += ` etip etier-${best.tier}`;
        }
      }
    }
    if (!html) {
      this.tipEl.style.display = 'none';
      return;
    }
    const changed = html !== this.tipHtml || cls !== this.tipEl.className || this.tipEl.style.display !== 'block';
    if (html !== this.tipHtml) this.tipEl.innerHTML = this.tipHtml = html;
    this.tipEl.className = cls;
    this.tipEl.style.display = 'block';
    // (the size is read only when the tooltip changed: a layout read every frame is a forced reflow)
    if (changed || !this.tipSize) this.tipSize = this.tipEl.getBoundingClientRect();
    const r = this.tipSize;
    const gap = touch ? 36 : 16; // a finger covers the spot: further away
    const x = this.mouseX + gap + r.width > window.innerWidth - 6 ? this.mouseX - gap - r.width : this.mouseX + gap;
    const y = this.mouseY + gap + r.height > window.innerHeight - 6 ? this.mouseY - gap - r.height : this.mouseY + gap;
    this.tipEl.style.transform = `translate(${Math.round(Math.max(6, x))}px, ${Math.round(Math.max(6, y))}px)`;
  }

  // ------------------------------------------------------------ input

  private spotAt(x: number, y: number): Spot | null {
    const tx = (x - MX) / T;
    const ty = (y - MY) / T;
    const cc = centerCellAt(G, tx, ty);
    if (cc >= 0) return { zone: CENTER_ZONE, cell: cc, slot: -1 };
    for (const zone of ZONES) {
      const cell = cellAt(G, zone, tx, ty);
      if (cell >= 0) return { zone, cell, slot: -1 };
      if (MODEHEX) {
        const k = G.hex!.slots.findIndex((q) => tx >= q.x && tx < q.x + 1 && ty >= q.y && ty < q.y + 1);
        if (k >= 0) return { zone, cell: -1, slot: k };
        continue;
      }
      const sx = Math.floor(tx) - G.zoneOffsetX[zone];
      if (y >= barY(zone) && y < barY(zone) + T && sx >= 0 && sx < BALANCE.team.barracksSlots) return { zone, cell: -1, slot: sx };
    }
    return null;
  }

  /**
   * A finger is bigger than a barracks slot (~23 screen px on a phone) and lands a little off: on touch, no spot
   * right under it (or not one that `want` accepts) = the nearest one within ~0.6 tile. A mouse: the exact spot.
   */
  private spotNear(x: number, y: number, touch: boolean, want?: (sp: Spot) => boolean): Spot | null {
    const exact = this.spotAt(x, y);
    if (!touch || (exact && (!want || want(exact)))) return exact;
    const r = T * 0.6;
    let best: Spot | null = null;
    let bd = Infinity;
    for (let dy = -r; dy <= r + 0.01; dy += r / 3)
      for (let dx = -r; dx <= r + 0.01; dx += r / 3) {
        const sp = this.spotAt(x + dx, y + dy);
        const d = dx * dx + dy * dy;
        if (sp && d < bd && d <= r * r && (!want || want(sp))) ((best = sp), (bd = d));
      }
    return best ?? exact;
  }

  /**
   * How far (world px) a dragged general is drawn above the pointer: a finger would hide it. Near the screen's bottom
   * edge it fades out, so a general can still be put over the bottom row (the barracks) - the finger cannot go lower.
   */
  private lift() {
    if (!this.lastTouch) return 0;
    const ptr = this.input.activePointer;
    const room = (this.cameras.main.worldView.bottom - ptr.worldY) / (T * 1.5);
    return T * LIFT * Math.max(0, Math.min(1, room));
  }

  private isTouch(p: Phaser.Input.Pointer) {
    return this.lastTouch || p.wasTouch;
  }

  private unitAtSpot(sp: Spot): Unit | undefined {
    const s = this.client.sim;
    if (sp.zone === CENTER_ZONE) return s.units.find((u) => u.cell === sp.cell);
    return sp.cell >= 0 ? unitAtCell(s, sp.zone as 0 | 1, sp.cell) : barracksOf(s, sp.zone as 0 | 1)[sp.slot];
  }

  private cancelPress() {
    document.body.classList.remove('unitdrag');

    this.press = null;
  }

  private touchDownAt = 0;
  private onDown(p: Phaser.Input.Pointer) {
    const c = this.client;
    // phones: one finger at a time - a second finger or a palm is ignored altogether (never a pinch, never the end of a
    // unit's drag); the camera keeps its fitted zoom and only pans on empty ground
    if (PHONE_CAM && p.wasTouch) {
      // (a first finger whose lift never came - iOS cancels a touch for a system gesture / an edge swipe - is stale after 2 s: a new
      // press must not be ignored for ever because of it)
      if (this.touchId >= 0 && this.touchId !== p.id && performance.now() - this.touchDownAt < 2000 && this.input.manager.pointers.some((q) => q.id === this.touchId && q.isDown)) return void this.tdLog(`GAME down IGNORED: pointer ${p.id} while pointer ${this.touchId} is still down`);
      this.touchId = p.id;
      this.touchDownAt = performance.now();
      this.pinch = null;
    }
    // PC touch screens: a second finger is a pinch zoom (the first finger's press, drag or pick is dropped; no tap)
    const fingers = PHONE_CAM ? [] : this.downFingers();
    if (fingers.length >= 2) {
      const [a, b] = fingers;
      this.pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
      this.cancelPress();
      this.pan = null;
      this.mergeTap = -1;
      this.downOnMap = false;
      return;
    }
    if (this.pinch) return;
    this.downOnMap = true;
    // 일기토 placement: a general standing on a duel cell can be picked up again (dragged to another cell / back)
    const dd = c.sim.duel;
    if (dd?.phase === 'place') {
      const cell = duelCellAt(c.sim, (p.worldX - MX) / T, (p.worldY - MY) / T);
      if (cell >= 0 && dd.place[cell] >= 0) {
        this.pan = null;
        this.box = null;
        this.press = { unit: dd.place[cell], x: p.x, y: p.y, dragging: false };
        return;
      }
    }
    // 4-player map, phones and a zoomed-in view: a drag that does not start on one of my units pans the camera
    // (portrait: a drag on empty ground pans, kept on the map; a touch on my unit drags the unit)
    if (MODE4 || PHONE_CAM || this.zoomedIn()) this.pan = { x: p.x, y: p.y, sx: this.cameras.main.scrollX, sy: this.cameras.main.scrollY, on: false };
    if (PHONE_CAM && this.pan) ((this.pan.sx = this.pcam.cx), (this.pan.sy = this.pcam.cy), (this.pcam.tx = null)); // (a finger stops the snap)
    const touch = this.isTouch(p);
    const mine = (q: Spot) => this.unitAtSpot(q)?.team === c.team;
    // (only off every slot / cell: an exact tap on an empty tile stays that tile - tap the general, then the tile)
    const sp = this.spotAt(p.worldX, p.worldY) ?? this.spotNear(p.worldX, p.worldY, touch, mine);
    const there = sp ? this.unitAtSpot(sp) : undefined;
    this.longPressed = false;
    // (zoomed in / 4인: a plain drag pans the camera, Shift + drag draws the box)
    const shift = !!(p.event as MouseEvent | undefined)?.shiftKey;
    this.box = !touch && !p.rightButtonDown() && !(there && there.team === c.team) && !c.wallMode && !c.spectating && (!this.pan || shift) ? { x0: p.worldX, y0: p.worldY, x1: p.worldX, y1: p.worldY, sx: p.x, sy: p.y, on: false } : null;
    if (this.box) this.pan = null;
    if (c.mergePick) {
      // 합성 by hand: a tap picks / unpicks (decided on release, so a camera drag is not a pick); my own units can
      // still be dragged to move them (the select mode stays on)
      this.mergeTap = !p.rightButtonDown() && sp && there ? there.id : -1;
      const own = !!sp && !!there && there.team === c.team && (sp.zone === c.team || sp.zone === CENTER_ZONE) && !p.rightButtonDown();
      this.press = own ? { unit: there!.id, x: p.x, y: p.y, dragging: false } : null;
      this.sweepAt = own && !c.spectating ? performance.now() : 0;
      return;
    }
    if (this.tdBox) {
      const g = c.sim.units.find((u) => u.id === c.sim.ag?.unit);
      const gq = g && g.cell >= 0 ? cellPos(G, c.team, g.cell) : null;
      const cam = this.cameras.main;
      this.tdLog(`GAME down: pointer ${p.id} xy ${Math.round(p.x)},${Math.round(p.y)} world ${Math.round(p.worldX)},${Math.round(p.worldY)} | general cell ${g?.cell ?? '-'} world ${gq ? `${Math.round(px(gq.x))},${Math.round(py(gq.y))}` : '-'} | cam zoom ${cam.zoom.toFixed(3)} res ${RES} q${augQ.level} canvas ${this.game.canvas.width}x${this.game.canvas.height} scale ${this.scale.displayScale.x.toFixed(3)},${this.scale.displayScale.y.toFixed(3)} touchId ${this.touchId}`);
    }
    this.tdLog(`GAME down ${touch ? 'touch' : 'mouse'} w${Math.round(p.worldX)},${Math.round(p.worldY)} hit ${sp ? (sp.cell >= 0 ? `cell ${sp.cell}` : `slot ${sp.slot}`) : '-'} unit ${there?.id ?? '-'} sel ${c.selected ?? '-'}`);
    // tests / bug reports: where the finger landed and what it hit
    (window as unknown as { __lastPress: unknown }).__lastPress = { client: [Math.round(this.pressX), Math.round(this.pressY)], world: [Math.round(p.worldX), Math.round(p.worldY)], touch, exact: this.spotAt(p.worldX, p.worldY), hit: sp, unit: there?.id ?? null };
    if (p.rightButtonDown()) {
      // right-click on a unit: its full info card (selling: the card's 판매 button or S, so a stray click never
      // sells); elsewhere: deselect
      c.selected = there ? there.id : null;
      c.detail = !!there;
      return;
    }
    if (!sp) {
      c.selected = null;
      return;
    }
    if ((sp.zone !== c.team && sp.zone !== CENTER_ZONE) || (there && there.team !== c.team)) {
      if (there) c.selected = there.id; // inspect only
      else if (!MODE4) c.addLog(tt`좌석 ${c.seat}은(는) ${sp.zone === 0 ? 'A' : 'B'}구역을 조작할 수 없습니다`, 'warn');
      return;
    }
    if (there) this.press = { unit: there.id, x: p.x, y: p.y, dragging: false };
    this.sweepAt = there && !c.sim.ag && !c.spectating && c.sim.duel?.phase !== 'place' ? performance.now() : 0; // (합성 by sweep: armed)
  }

  /**
   * ?touchdebug: a small log over the game - the browser's raw pointer / touch / mouse events (type, kind, position,
   * the element hit) and the game's own reading of each press and release (the cell or slot hit, the unit, the
   * selection), so a phone that cannot move a general can be screenshotted.
   */
  private tdLines: string[] = [];
  private tdBox?: HTMLDivElement;
  private tdLog(line: string) {
    if (!this.tdBox) return;
    this.tdLines.push(`${(performance.now() / 1000).toFixed(2)} ${line}`);
    if (this.tdLines.length > 14) this.tdLines.shift();
    this.tdBox.textContent = this.tdLines.join(String.fromCharCode(10));
  }
  private mountTouchDebug() {
    const box = document.createElement('div');
    box.className = 'touchdebug';
    document.body.append(box);
    this.tdBox = box;
    const where = (e: Event) => {
      const t = e.target as HTMLElement | null;
      return t ? `${t.tagName.toLowerCase()}${t.id ? `#${t.id}` : ''}${t.className && typeof t.className === 'string' ? `.${t.className.split(' ')[0]}` : ''}` : '-';
    };
    let lastMove = 0;
    const log = (e: Event) => {
      if (e.type.endsWith('move')) {
        if (performance.now() - lastMove < 120) return;
        lastMove = performance.now();
      }
      const pe = e as PointerEvent & TouchEvent;
      const pt = pe.changedTouches?.[0] ?? pe;
      const kind = (pe as PointerEvent).pointerType ?? (pe.changedTouches ? 'touch' : 'mouse');
      this.tdLog(`${e.type} ${kind} ${Math.round(pt.clientX ?? 0)},${Math.round(pt.clientY ?? 0)} ${where(e)}${e.cancelable ? '' : ' (not cancelable)'}${e.defaultPrevented ? ' prevented' : ''}`);
    };
    const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown', 'mouseup'];
    for (const ty of types) window.addEventListener(ty, log, { capture: true, passive: true });
    this.events.once('shutdown', () => {
      for (const ty of types) window.removeEventListener(ty, log, { capture: true });
      box.remove();
      this.tdBox = undefined;
    });
  }

  /** Move the camera (PC; phones: phoneLook), keeping the view's center over the map. (Phaser: the view's center is
   *  scroll + half the viewport at any zoom.) */
  private scrollCam(sx: number, sy: number) {
    const cam = this.cameras.main;
    const hw = cam.width / 2;
    const hh = cam.height / 2;
    // the center kept so the whole view stays on the map (a view wider than the map: its middle)
    const vw = hw / cam.zoom;
    const vh = hh / cam.zoom;
    const cx = vw * 2 >= WORLD_W ? WORLD_W / 2 : Math.max(vw, Math.min(WORLD_W - vw, sx + hw));
    const cy = vh * 2 >= WORLD_H ? WORLD_H / 2 : Math.max(vh, Math.min(WORLD_H - vh, sy + hh));
    cam.setScroll(cx - hw, cy - hh);
  }

  // ---- zoom (players and spectators, every map): two-finger pinch, the mouse wheel toward the cursor, the +/− / 맞춤
  // buttons. From the whole map on the screen up to ZOOM_MAX x the usual view; 맞춤 (and a new team view) goes back.
  private pinch: { d: number } | null = null;
  private baseZoom = 0; // PC: the usual view's camera zoom (0 = not framed yet)
  private teamSeq = 0;
  private touchId = -1; // phones: the one finger the map follows (-1 = none down)

  /** The fingers / mouse buttons down on the canvas now (touch: up to two). */
  private downFingers(): Phaser.Input.Pointer[] {
    return this.input.manager.pointers.filter((q) => q.isDown && q.wasTouch);
  }

  /** The view is closer than its usual framing (PC: a drag on empty ground pans it). */
  private zoomedIn(): boolean {
    return !PHONE_CAM && this.baseZoom > 0 && this.cameras.main.zoom > this.baseZoom * 1.001;
  }

  /** The zoom that shows the whole map in the view (PC: camera zoom; phones: pcam units). */
  private fitAllZoom(): number {
    const cam = this.cameras.main;
    return Math.min(cam.width / WORLD_W, cam.height / WORLD_H);
  }

  /** Zoom by f, keeping the world point under the screen point (sx, sy) where it is. */
  zoomBy(f: number, sx: number, sy: number) {
    const cam = this.cameras.main;
    if (PHONE_CAM && !ZOOM_PHONE) return; // (phones: the fitted zoom only - no pinch, no zoom buttons)
    if (PHONE_CAM) {
      const base = this.pcam.zoom * RES;
      const z0 = base * this.pcam.uz;
      // (locked to my camp: never smaller than its usual fit; 전체 보기: down to the whole map)
      const z1 = Math.max(base, Math.min(base * ZOOM_MAX, z0 * f)); // (never below my zone's fit: no whole-map view)
      if (Math.abs(z1 - z0) < 1e-6) return;
      const ox = sx - cam.x - cam.width / 2;
      const oy = sy - cam.y - cam.height / 2;
      const wx = this.pcam.cx + ox / z0;
      const wy = this.pcam.cy + oy / z0;
      this.pcam.uz = z1 / base;
      this.pcam.tx = null;
      cam.setZoom(z1);
      this.phoneLook(wx - ox / z1, wy - oy / z1);
      return;
    }
    if (!this.baseZoom) this.baseZoom = cam.zoom;
    const z0 = cam.zoom;
    const z1 = Math.max(Math.min(this.fitAllZoom(), this.baseZoom), Math.min(this.baseZoom * ZOOM_MAX, z0 * f));
    if (Math.abs(z1 - z0) < 1e-6) return;
    const ox = sx - cam.x - cam.width / 2;
    const oy = sy - cam.y - cam.height / 2;
    const wx = cam.scrollX + cam.width / 2 + ox / z0;
    const wy = cam.scrollY + cam.height / 2 + oy / z0;
    cam.setZoom(z1);
    this.scrollCam(wx - ox / z1 - cam.width / 2, wy - oy / z1 - cam.height / 2);
  }

  /** 맞춤: back to the usual view (my camp / zone; the 2-player map whole). */
  fitView() {
    if (PHONE_CAM) {
      this.pcam.uz = 1;
      this.pcam.key = ''; // framePhone frames the camp again
    } else if (MODE4 || MODEHEX) this.camView = '';
    else {
      this.cameras.main.setZoom(RES).centerOn(CANVAS_W / 2, CANVAS_H / 2);
      this.baseZoom = RES;
    }
  }

  /** 관전 팀 보기: fit that team's zone (phones and the 4-player map: their usual framing of it). */
  private fitTeam() {
    const c = this.client;
    if (PHONE_CAM || MODE4 || MODEHEX) return this.fitView();
    const box = this.camps()[c.team];
    if (!box) return this.fitView();
    const cam = this.cameras.main;
    this.baseZoom = RES;
    const z = Math.max(RES, Math.min(RES * ZOOM_MAX, Math.min(cam.width / box.w, cam.height / box.h)));
    cam.setZoom(z).centerOn(box.x + box.w / 2, box.y + box.h / 2);
    this.scrollCam(cam.scrollX, cam.scrollY);
  }

  /** The +, −, 맞춤 buttons (the HUD's panel frame), left under the top bar. */
  private zoomCtl?: HTMLDivElement;
  private mountZoomCtl() {
    this.zoomCtl?.remove();
    const box = document.createElement('div');
    box.className = 'zoomctl wood';
    box.innerHTML = t('<button class="wbtn" data-z="in" aria-label="확대" title="확대">+</button><button class="wbtn" data-z="out" aria-label="축소" title="축소">－</button><button class="wbtn" data-z="fit" aria-label="맞춤" title="원래 보기"><span class="ztxt">맞춤</span><svg class="zico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>');
    box.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      const cam = this.cameras.main;
      const [cx, cy] = [cam.x + cam.width / 2, cam.y + cam.height / 2];
      if (b.dataset.z === 'in') this.zoomBy(ZOOM_STEP, cx, cy);
      else if (b.dataset.z === 'out') this.zoomBy(1 / ZOOM_STEP, cx, cy);
      else this.fitView();
    };
    document.getElementById('hud')?.append(box);
    this.zoomCtl = box;
    this.events.once('shutdown', () => ((this.zoomCtl?.remove(), (this.zoomCtl = undefined))));
  }

  /** DRAG_PX screen px in pointer px (the canvas is scaled to the window: on a phone 8 game px is ~5 screen px). */
  private dragPx() {
    return (DRAG_PX * this.game.canvas.width) / (this.game.canvas.getBoundingClientRect().width || this.game.canvas.width);
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (PHONE_CAM && p.wasTouch && p.id !== this.touchId) return; // (phones: only the first finger counts)
    if (this.pinch) {
      const f = this.downFingers();
      if (f.length < 2) return;
      const [a, b] = f;
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      this.zoomBy(d / this.pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
      this.pinch.d = d;
      return;
    }
    const box = this.box;
    if (box && p.isDown) {
      box.x1 = p.worldX;
      box.y1 = p.worldY;
      if (!box.on && Math.hypot(p.x - box.sx, p.y - box.sy) > this.dragPx()) box.on = true;
      return;
    }
    const pan = this.pan;
    if (pan && !this.press && p.isDown) {
      if (!pan.on && Math.hypot(p.x - pan.x, p.y - pan.y) > this.dragPx()) {
        pan.on = true;
        this.input.setDefaultCursor('grabbing');
      }
      if (pan.on) {
        const z = this.cameras.main.zoom;
        if (PHONE_CAM) this.phoneLook(pan.sx - (p.x - pan.x) / z, pan.sy - (p.y - pan.y) / z);
        else this.scrollCam(pan.sx - (p.x - pan.x) / z, pan.sy - (p.y - pan.y) / z);
      }
      return;
    }
    if (this.sweep && p.isDown) return void this.sweepMove(p);
    if (this.sweepArm >= 0 && p.isDown && this.sweepReach(p)) return;
    if (!this.press || !p.isDown) return;
    if (this.sweepAt && Math.hypot(p.x - this.press.x, p.y - this.press.y) > this.dragPx()) this.sweepAt = 0; // (moved first: a normal drag)
    if (!this.press.dragging && Math.hypot(p.x - this.press.x, p.y - this.press.y) > this.dragPx()) {
      this.press.dragging = true;
      if (!this.client.mergePick) this.client.selected = this.press.unit; // (합성 select mode: no selection, it stays on)
      if (this.longPressed) ((this.longPressed = false), (this.client.detail = false)); // held, then moved: a drag after all
      document.body.classList.add('unitdrag'); // the HUD fades and lets the pointer through (style.css)
    }
  }

  private mergeTap = -1; // 합성 by hand: the unit the press began on (-1 = none)
  // 합성 by sweep (2026-12-10, the user): hold a general still (SWEEP_MS), then move the finger / mouse onto another
  // general of its grade -> the 합성 select mode with both picked; keep holding and pass over more to pick them (back over
  // the previous one: the last pick goes). Until the second general is reached the long press is only armed: its info
  // card opens as before (released there: the card), a drag still moves the general, nothing dims. While sweeping no
  // unit drag, no camera pan. The lift keeps the picks (3: the 확인 button, never an auto merge).
  private sweepAt = 0; // when the press on my general began (0: none / moved / not eligible)
  private sweepArm = -1; // armed: the long-pressed general (-1: none)
  private sweep: { over: number } | null = null; // sweeping: the unit under the pointer now (-1: none)
  /** Every frame: a press held still long enough on a general arms the sweep (in the 합성 mode: it starts at once). */
  private sweepTick() {
    const c = this.client;
    if (!this.sweepAt || this.sweep || !this.press || this.press.dragging || performance.now() - this.sweepAt < SWEEP_MS) return;
    const id = this.press.unit;
    this.sweepAt = 0;
    if (!c.mergePick) {
      if (canStartMerge(c, id)) this.sweepArm = id; // (armed: the info card still comes; the second general starts it)
      return;
    }
    c.mergeAsk = true; // (the picks wait for 확인)
    if (!c.mergePick!.includes(id)) toggleMergePick(c, id);
    if (!c.mergePick!.includes(id)) return void cancelMerge(c); // (not pickable with the picks already made)
    this.sweep = { over: id };
    this.pressAt = 0; // (no info card)
    this.longPressed = true;
    this.mergeTap = -1;
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration (iOS) */
    }
  }
  /** Armed: the pointer reaching another general of the long-pressed one's grade starts the sweep with both picked. */
  private sweepReach(p: Phaser.Input.Pointer): boolean {
    const c = this.client;
    const first = this.sweepArm;
    const sp = this.spotAt(p.worldX, p.worldY);
    const u = sp ? this.unitAtSpot(sp) : undefined;
    if (!u || u.id === first || u.team !== c.team || !mergePickable(c.sim, c.team, [first], mergeBusy(c)).has(u.id)) return false;
    this.sweepArm = -1;
    if (this.press?.dragging) ((this.press.dragging = false), document.body.classList.remove('unitdrag')); // (the drag ends where it began)
    c.detail = false; // (the long press's info card closes)
    enterMerge(c);
    c.mergeAsk = true; // (the picks wait for 확인)
    c.mergePick = [first, u.id];
    this.sweep = { over: u.id };
    this.pressAt = 0;
    this.longPressed = true;
    this.mergeTap = -1;
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration (iOS) */
    }
    return true;
  }
  /** While sweeping: the unit under the pointer is picked (back over the previous pick: the last one is unpicked). */
  private sweepMove(p: Phaser.Input.Pointer) {
    const c = this.client;
    const pick = c.mergePick;
    if (!pick || !this.sweep) return;
    const sp = this.spotAt(p.worldX, p.worldY);
    const u = sp ? this.unitAtSpot(sp) : undefined;
    const id = u && u.team === c.team ? u.id : -1;
    if (id === this.sweep.over) return;
    this.sweep.over = id;
    if (id < 0) return;
    if (pick.length >= 2 && pick[pick.length - 2] === id) pick.pop();
    else if (!pick.includes(id) && pick.length < BALANCE.merge.count && mergePickableNow(c).has(id)) {
      pick.push(id);
      try {
        navigator.vibrate?.(8);
      } catch {
        /* */
      }
    }
  }
  // 합성 by box (mouse, like a StarCraft group select): a left drag from off my units draws this box (world px); on
  // release the units inside go to the 합성 select mode, picked (C / 확인 merges)
  private box: { x0: number; y0: number; x1: number; y1: number; sx: number; sy: number; on: boolean } | null = null;
  /** 합성 by box: my units drawn inside the box (field cells and barracks slots) -> the 합성 select mode. */
  private boxPick(b: { x0: number; y0: number; x1: number; y1: number }) {
    const c = this.client;
    const [xa, xb] = [Math.min(b.x0, b.x1), Math.max(b.x0, b.x1)];
    const [ya, yb] = [Math.min(b.y0, b.y1), Math.max(b.y0, b.y1)];
    const inside = c.sim.units.filter((u) => {
      if (u.team !== c.team) return false;
      let x: number;
      let y: number;
      if (u.cell >= 0) {
        const q = cellPos(G, isCenterCell(u.cell) ? CENTER_ZONE : c.team, u.cell);
        [x, y] = [px(q.x), py(q.y)];
      } else if (u.slot >= 0) {
        const q = slotXY(c.team, u.slot);
        [x, y] = [q.x + T / 2, q.y + T / 2];
      } else return false;
      return x >= xa && x <= xb && y >= ya && y <= yb;
    });
    if (!boxMergePick(c, inside)) c.addLog(tt`같은 등급 ${BALANCE.merge.count}명이 필요해요`, 'warn');
  }

  private onUp(p: Phaser.Input.Pointer) {
    const c = this.client;
    const s = c.sim;
    // phones: only the first finger's lift counts (a second finger / palm lifting does nothing)
    if (PHONE_CAM && p.wasTouch) {
      if (p.id !== this.touchId) return void this.tdLog(`GAME up IGNORED: pointer ${p.id} is not the first finger (${this.touchId})`);
      this.touchId = -1;
    }
    // pinch: no tap; it ends when every finger is up
    if (this.pinch) {
      if (!this.downFingers().length) this.pinch = null;
      return void this.tdLog('GAME up IGNORED: a pinch');
    }
    // Phaser also reports the lift of a press that began on a HUD button (the window's pointer up): not a map tap. It
    // would deselect / move the selected general before the button's click (합성 on the card over the barracks)
    if (!this.downOnMap) return void this.tdLog('GAME up IGNORED: the press did not begin on the map');
    this.downOnMap = false;
    const box = this.box;
    this.box = null;
    if (box?.on) {
      this.cancelPress();
      this.mergeTap = -1;
      this.boxPick(box);
      return;
    }
    const pan = this.pan;
    const panned = pan?.on;
    this.pan = null;
    if (panned) {
      this.input.setDefaultCursor('default');
      return void this.tdLog('GAME up IGNORED: the camera was panned (the press was not on my general)'); // the end of a camera drag is not a click
    }
    this.sweepAt = 0;
    const armed = this.sweepArm;
    this.sweepArm = -1;
    if (armed >= 0 && !this.sweep && !this.press?.dragging && this.lastTouch) {
      // a long press released without reaching a second general: its info card (as every long press)
      this.cancelPress();
      this.mergeTap = -1;
      this.longPressed = false;
      c.selected = armed;
      c.detail = true;
      return;
    }
    if (this.sweep) {
      // the end of a sweep: the picks stay (3: the 확인 button; fewer: finish by tapping)
      this.sweep = null;
      this.longPressed = false;
      this.mergeTap = -1;
      this.cancelPress();
      return;
    }
    // (phones: no double-tap zoom / fit - the view never zooms; 내 진영 brings it back)
    if (c.mergePick && !this.press?.dragging && this.longPressed) {
      // (the lift of the long press that just started 합성 by hand: not a tap - it would cancel the mode at once)
      this.longPressed = false;
      this.mergeTap = -1;
      this.cancelPress();
      return;
    }
    if (c.mergePick && !this.press?.dragging) {
      // 합성 by hand: a tap on a unit picks / unpicks it (a dimmed one does nothing); a tap on anything else cancels.
      // A drag moves the unit like outside the mode (below)
      const id = this.mergeTap;
      this.mergeTap = -1;
      this.cancelPress();
      if (id < 0) cancelMerge(c);
      else toggleMergePick(c, id);
      return;
    }
    this.mergeTap = -1;
    if (p.rightButtonReleased()) return;
    if (this.longPressed) {
      this.longPressed = false;
      return; // the long press opened the info card
    }
    const press = this.press;
    this.cancelPress();
    this.tdLog(`GAME up press ${press ? `${press.unit}${press.dragging ? ' drag' : ''}` : '-'} sel ${c.selected ?? '-'}`);
    // a drag drops where the general is drawn (lifted above a finger); a tap is where the finger is
    const sp = this.spotNear(p.worldX, p.worldY - (press?.dragging ? this.lift() : 0), this.isTouch(p));

    // 일기토 placement: a general dropped on / a tap on a duel cell (a selected general goes there; a placed one taps off)
    if (s.duel?.phase === 'place') {
      const wy = p.worldY - (press?.dragging ? this.lift() : 0);
      const cell = duelCellAt(s, (p.worldX - MX) / T, (wy - MY) / T);
      if (cell >= 0) {
        const unit = press?.dragging ? press.unit : c.selected;
        if (unit !== null && unit !== undefined && s.duel.place[cell] !== unit) c.send({ t: 'duelPlace', seat: c.seat, unit, cell });
        else if (s.duel.place[cell] >= 0) c.send({ t: 'duelPlace', seat: c.seat, unit: s.duel.place[cell], cell: -1 });
        c.selected = null;
        return;
      }
      if (press?.dragging && s.duel.place.includes(press.unit)) {
        // dragged from a duel cell to anywhere else: back to its own cell
        c.send({ t: 'duelPlace', seat: c.seat, unit: press.unit, cell: -1 });
        c.selected = null;
        return;
      }
    }
    if (press?.dragging) {
      this.tdLog(`GAME drop w${Math.round(p.worldX)},${Math.round(p.worldY - this.lift())} -> ${sp ? (sp.cell >= 0 ? `cell ${sp.cell}` : `slot ${sp.slot}`) + ` zone ${sp.zone}` : 'nothing'}`);
      if (sp && (sp.zone === c.team || sp.zone === CENTER_ZONE)) {
        // a cell: place (taken: swap); a barracks slot: that slot (taken: swap), from the field or another slot
        if (sp.cell >= 0) (this.tdLog(`GAME SEND place unit ${press.unit} -> cell ${sp.cell}`), c.send({ t: 'place', seat: c.seat, unit: press.unit, cell: sp.cell }));
        else if (sp.slot >= 0) c.send({ t: 'store', seat: c.seat, unit: press.unit, slot: sp.slot });
      } else this.tdLog(`GAME drop: no command (spot ${sp ? `zone ${sp.zone}, my team ${c.team}` : 'none'})`);
      c.selected = null;
      return;
    }
    if (!sp || (sp.zone !== c.team && sp.zone !== CENTER_ZONE)) return void this.tdLog(`GAME tap: no command (spot ${sp ? `zone ${sp.zone}, my team ${c.team}` : 'none'})`);
    const there = this.unitAtSpot(sp);
    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected && u.team === c.team) : undefined;
    // 축성 wall mode: a tap on an empty hex builds a wall; on a wall, a second tap pulls it down (nothing back)
    if (MODEHEX && c.wallMode && sp.cell >= 0 && !there && !sel) {
      if (s.walls?.some((w) => w.cell === sp.cell)) {
        const again = this.wallTap.cell === sp.cell && this.time.now - this.wallTap.at < WALL_TAP_MS;
        this.wallTap = again ? { cell: -1, at: 0 } : { cell: sp.cell, at: this.time.now };
        if (again) c.send({ t: 'unwall', seat: c.seat, cell: sp.cell });
        else c.addLog(t('한 번 더 누르면 성벽을 허물어요 (돌려받는 금은 없어요)'), 'warn');
      } else {
        const why = hexBusy(s, sp.cell);
        if (why) c.addLog(td(why), 'warn');
        else c.send({ t: 'wall', seat: c.seat, cell: sp.cell });
      }
      return;
    }

    if (there && press && press.unit === there.id) {
      // click on a unit: select it; clicking the selected one again deselects. Merging is explicit (the info card's
      // 합성 button, M, or the 합성 list): since any 3 of a tier can merge, a second click would merge almost always
      if (sel === there) c.selected = null;
      else c.selected = there.id;
      return;
    }
    // click on an empty spot with a selection: move there
    if (sel && !there) {
      if (sp.cell >= 0) (this.tdLog(`GAME SEND place unit ${sel.id} -> cell ${sp.cell}`), c.send({ t: 'place', seat: c.seat, unit: sel.id, cell: sp.cell }));
      else if (sp.slot >= 0) c.send({ t: 'store', seat: c.seat, unit: sel.id, slot: sp.slot });
    }
    c.selected = null;
  }

  /**
   * One enemy: its sprite (faction, category, tier), a red enemy base, a 2-frame walk bob, facing its direction
   * along the road, white hit flash, status tints, HP bar (boss: wide, with its name) and a small category letter.
   */
  private plainNames = new Map<string, string>();
  private walkMap = new Map<string, string[] | null>();
  private walkYokai = false;
  /** `<faction>_<category>_<a|s>` without building the string every frame. */
  private plainFrame(fac: string, category: string, armored: boolean): string {
    const k = fac + category + (armored ? 'a' : 's');
    let f = this.plainNames.get(k);
    if (f === undefined) this.plainNames.set(k, (f = `${fac}_${category}_${armored ? 'a' : 's'}`));
    return f;
  }
  /** The four walk frames of a frame (null: it has none); asked every frame for every enemy, so remembered (again once the 백귀야행 atlas is in). */
  private walkNames(frame: string, atlas: { has: (f: string) => boolean }): string[] | null {
    const y = this.textures.exists(YOKAI_ATLAS);
    if (y !== this.walkYokai) (this.walkYokai = y), this.walkMap.clear();
    let w = this.walkMap.get(frame);
    if (w === undefined) this.walkMap.set(frame, (w = atlas.has(`${frame}_0`) ? [0, 1, 2, 3].map((i) => `${frame}_${i}`) : null));
    return w;
  }

  private drawEnemy(e: Enemy, x: number, y: number, now: number, faceX?: number) {
    const s = this.client.sim;
    let o = this.enemyImg.get(e.id);
    if (!o) {
      const pooled = this.enemyPool.pop();
      const base = (pooled?.base ?? this.add.image(0, 0, PX_OVAL).setDepth(19)).setVisible(true);
      const img = (pooled?.img ?? this.add.image(0, 0, ENEMY_ATLAS).setOrigin(0.5, 1).setDepth(20)).setVisible(true).clearTint();
      // the ground shadow: every one at the same depth under all the enemies (one batch, one texture)
      const shadow = (pooled?.shadow ?? this.add.image(0, 0, this.shadowTex()).setDepth(18.9)).setVisible(true);
      o = { img, base, shadow, x, y, flip: false, round: s.round, nx: 0, ny: 1, walk: ((e.id * 7919) % 97) / 9, steps: 0 };
      this.enemyImg.set(e.id, o);
    }
    // a little spread across the road width (visual only, stable per enemy) so clumps do not stack into one blob
    const mx = x - o.x;
    const my = y - o.y;
    const len = Math.hypot(mx, my);
    if (len > 0.2) {
      o.nx = -my / len;
      o.ny = mx / len;
    }
    o.y = y;
    if (len < 40) o.walk += len; // (a jump - a new road, a knockback - is not a step)
    const lane = ((((e.id * 2654435761) >>> 0) % 1000) / 1000 - 0.5) * 14;
    x += o.nx * lane;
    y += o.ny * lane;
    const boss = e.tier === 'boss';
    const fac = FACTION_IDS[e.faction % FACTION_IDS.length];
    const armored = e.tier === 'elite' || e.tier === 'legend';
    const bossRound = Math.min(BALANCE.rounds.total, Math.max(10, Math.round(o.round / 10) * 10));
    let frame = boss ? `boss_${bossRound}` : this.plainFrame(fac, e.category, armored);
    let standIn = 0; // a tint while the frame is another's
    const ks = e.kind ? KIND_STAND_IN[e.kind] : undefined;
    const kf = e.kind ? `${YOKAI_KINDS.has(e.kind) ? 'yokai' : SHANHAI_KINDS.has(e.kind) ? 'shanhai' : 'wukong'}_${e.kind === 'ember' ? 'bifang' : e.kind}` : '';
    const atlas = this.enemyAtlas; // (both enemy atlases)
    if (ks && !atlas.has(kf)) {
      frame = ks.frame && atlas.has(ks.frame) ? ks.frame : `${ks.faction}_${e.category}_${ks.armored ? 'a' : 's'}`;
      standIn = ks.tint;
    } else if (ks) frame = kf;
    let rise = 0;
    if (e.kind === 'wukong') {
      const st = this.staff.get(e.id);
      if (st && st.strikeAt < 0) {
        frame = 'boss_90_windup'; // the warning: winding up, rising a little
        rise = 8 * Math.min(1, (now - st.warnAt) / 350);
      } else if (st) {
        const d = now - st.strikeAt;
        if (d < 400) frame = 'boss_90_impact';
        else if (d < 700) frame = 'boss_90_recover';
      }
    }
    // 염라대왕's 생사부 심판: boss_110_windup while the circle is warned, then _cast / _recover as it comes down
    if (e.kind === 'yeomra' && e.fog && atlas.has('boss_110_windup')) {
      const d = ((s.tick - e.fog.on) / BALANCE.ticksPerSecond) * 1000;
      frame = d < 0 ? 'boss_110_windup' : d < 400 ? 'boss_110_cast' : d < 700 ? 'boss_110_recover' : frame;
    }
    // 백귀야행 mini-bosses' skill motion: yokai_<kind>_windup / _cast / _recover (art/enemies/add_yokai.py); without
    // them (an old atlas) a rise during the wind-up and a little hop when it acts
    let skillTint = 0;
    if (e.kind && e.kind in BALANCE.yokai.skills) {
      const castAt = this.ykCast.get(e.id) ?? -1e9;
      const d = now - castAt;
      const motion = e.cast ? 'windup' : d < 350 ? 'cast' : d < 650 ? 'recover' : '';
      if (motion && atlas.has(`yokai_${e.kind}_${motion}`)) frame = `yokai_${e.kind}_${motion}`;
      else if (motion === 'windup') ((rise = 6 * (0.5 + 0.5 * Math.sin(now / 90))), (skillTint = 0xfff0a0));
      else if (motion === 'cast') rise = 10 * (1 - d / 350);
    }
    // steps: the phase follows the road walked (stops when it stops, slower when slowed); fliers float instead
    const heavy = boss || isFiend(e);
    const fly = FLY.has(e.kind ?? '');
    const phase = o.walk / (heavy ? STRIDE.heavy : STRIDE.light);
    const walk = this.walkNames(frame, atlas);
    const walkFrames = !!walk;
    if (walk) frame = walk[Math.floor(phase * 2) % 4]; // walk frames: two a step, tied to the road (no sliding feet)
    else if (!atlas.has(frame) && !ks) {
      const si = STAND_IN[boss ? frame : fac];
      if (si) ((frame = si.frame(frame)), (standIn = si.tint));
    }
    // 병마용 crumbled / risen (its last life): the same soldier as a clay statue (<frame>_c), when drawn
    const clay = (e.revived || e.reviveTicks) && atlas.has(`${frame}_c`);
    if (clay) frame = `${frame}_c`;
    if (o.img.frame.name !== frame && atlas.has(frame)) {
      const key = this.textures.get(ENEMY_ATLAS).has(frame) ? ENEMY_ATLAS : YOKAI_ATLAS;
      if (o.img.texture.key !== key) o.img.setTexture(key, frame);
      else o.img.setFrame(frame);
    }
    // facing: sprites look right; flip while moving left (keep the last facing on vertical legs)
    if (faceX !== undefined) o.flip = faceX < x; // (일기토: toward its target)
    else if (Math.abs(mx) > 0.2) o.flip = mx < 0;
    o.x = x - o.nx * lane;
    // bosses: the elephant (50R) and the final boss 추악 (60R) are drawn larger
    // (진시황 at 징기스칸's factor: his canvas is 1.5x as wide, so he is 1.5x the size)
    const fiend = isFiend(e); // 사흉: mini-bosses with their name; their frames are 1.5x a soldier's, shown at a soldier's scale
    const k = (ENEMY_SCALE[e.tier] ?? 0.8) * (e.kind === 'imp' || e.kind === 'ember' ? 0.75 : e.kind === 'bull' || e.kind === 'xiangliu' ? 1.12 : fiend ? ENEMY_SCALE.normal / ENEMY_SCALE.legend : 1) * (boss ? ({ 50: 1.12, 60: 1.2, 70: 1.25, 80: 1.25, 90: 1.25, 100: 1.25, 110: 1.35 } as Record<number, number>)[bossRound] ?? 1 : 1);
    // the feet on the road point: the frame's empty rows under them go below it (fliers drawn hovering keep their gap)
    const feet = Math.round(y);
    const pad = FLY_DRAWN.has(e.kind ?? '') ? 0 : (FEET[frame] ?? 0) * k;
    // no walk frames: a bounce each step (up between landings), a little squash on landing, a ±3° waddle
    const sw = Math.abs(Math.sin(phase * Math.PI));
    const land = !walkFrames && !fly ? (1 - sw) ** 6 : 0;
    const bounce = fly ? 2 * Math.sin(now / 380 + e.id) - (FLY_DRAWN.has(e.kind ?? '') ? 0 : 9) : walkFrames ? 0 : -sw * (heavy ? 3 : 2);
    const squash = land * (heavy ? 0.1 : 0.05);
    const tilt = walkFrames || fly ? 0 : ((3 * Math.PI) / 180) * Math.sin(phase * Math.PI);
    o.img
      .setPosition(Math.round(x), feet + pad + bounce - Math.round(rise))
      .setScale(k * (1 + squash) * (o.flip ? -1 : 1), k * (1 - squash))
      .setRotation(tilt);
    if (boss && s.ag) this.bossSeen.set(e.id, { tex: o.img.texture.key, frame: o.img.frame.name, scale: k, x: e.x, y: e.y, t: now }); // (보스 길들이기: its look when it falls)
    if (o.img.depth !== 20 + feet / 1000) o.img.setDepth(20 + feet / 1000); // (a new depth queues a re-sort of every sprite)
    // a landing (each step): heavy ones shake the screen a hair, some kick up dust
    const stepNo = Math.floor(phase);
    if (stepNo !== o.steps && !fly && !e.stunTicks) {
      o.steps = stepNo;
      if (heavy && !prefs.reduceFx && now - this.stepShakeAt > 300) ((this.stepShakeAt = now), this.cameras.main.shake(70, 0.0012));
      if ((heavy || e.id % 5 === 0) && stepNo % 3 === 0 && this.dust(now)) this.vfx.sheet('dust_step', Math.round(x), feet, { depth: 19.5, scale: heavy ? 1.3 : 0.8 });
    }
    // the shadow on the ground (fliers: left on the ground under them, a little smaller)
    // crowded field (증강 개인: hundreds): a plain soldier loses its ground shadow and its HP bar's backing (the tier ring stays)
    // (증강 개인 together: the partner's enemies count toward the crowd, and are always the light kind - their half is only to look at)
    const lod = (s.enemies.length + this.partnerE.size > [CROWD, 100, 40, 0][augQ.level] || e.id >= PARTNER_ID) && !boss && !fiend && e.tier !== 'legend';
    if (lod) o.shadow.setVisible(false);
    else {
      const sw0 = Math.max(o.img.frame.realWidth * k * (heavy ? 0.7 : 0.55), (boss ? 40 : 20) * 1.35) * (fly ? 0.8 : 1); // (wider than the tier ring on it)
      o.shadow.setVisible(true).setPosition(Math.round(x), feet + 1).setDisplaySize(sw0, sw0 * 0.32).setAlpha(fly ? 0.25 : 0.35);
    }
    const hit = (this.hitFlash.get(e.id) ?? 0) > now;
    o.img.setAlpha(e.reviveTicks ? 0.55 : 1); // 병마용 crumbled: rising again soon
    if (e.reviveTicks) o.img.setTint(clay ? 0xb0a090 : 0x8a7a6a);
    else if (hit) {
      // 증강 개인: past a few white flashes a frame (or at a lower quality step, or by the castle) the flash is a warm tint pulse, not
      // solid white - a crowd all white reads as a glare
      const castle = this.augFx?.castle;
      const nearCastle = !!castle && Math.abs(castle.x - x) < T * 2.6 && Math.abs(castle.y - y) < T * 2.6;
      if (s.ag && (++this.flashN > 5 || augQ.level >= 1 || nearCastle)) o.img.setTint(0xffc9a0);
      else o.img.setTintFill(0xffffff);
    }
    else if ((this.peachAt.get(e.id) ?? -1e9) > now - 350) o.img.setTint(0x8dffa8); // 반도 복숭아: a green flash
    else if (skillTint) o.img.setTint(skillTint); // a mini-boss winding up its skill
    else if ((e.ward ?? 0) > s.tick) o.img.setTint(Math.sin(now / 80) > 0 ? 0xfff3a0 : 0xffffff); // 백택: 벽사 부적
    else if ((e.iron ?? 0) > s.tick) o.img.setTint(0x8a96a8); // 불가사리: 쇠 먹기
    else if (e.stunTicks) o.img.setTint((s.ag?.fzu?.[e.id] ?? 0) > s.tick ? 0xa9c8ec : 0x9fe8ff); // (증강 개인 frozen: a pale ice blue)
    else if (e.burnTicks) o.img.setTint(Math.sin(now / 60 + e.id) > 0 ? 0xffb080 : 0xffd0a0);
    else if (standIn) o.img.setTint(standIn);
    else o.img.clearTint();
    if ((e.hidden ?? 0) > s.tick) o.img.setAlpha(0.3); // 누에: in its black cloud
    const bw = boss ? 40 : 20;
    if (lod && e.tier === 'normal') o.base.setVisible(false); // (a crowd: a plain soldier has no ring either)
    else o.base.setVisible(true).setPosition(Math.round(x), feet + 1).setDisplaySize(bw, boss ? 9 : 6).setTint(ENEMY_RING[e.tier] ?? 0xd32f2f).setAlpha(0.9);
    const top = feet - o.img.frame.realHeight * k;
    const eg = this.over;
    if (e.tier === 'legend') {
      this.stO.put(bake(this, `eell:${bw + 6}`, (bw + 6) / 2 + 1, (f) => f.lineStyle(1, 0xffffff, 1).strokeEllipse(0, 0, bw + 6, 9)), x, feet + 1, 0xffd54f, 0.5 + 0.3 * Math.sin(now / 200 + e.id));
    }
    // HP bar (+ category letter on its left); boss: wide bar with the name above
    const hw = boss ? 56 : 22;
    const hy = Math.round(top - (boss ? 6 : 3));
    if (lod) {
      if (e.hp < e.maxHp) eg.fillStyle(0xef5350, 1).fillRect(x - hw / 2, hy, hw * Math.max(0, e.hp / e.maxHp), 2); // (only a hurt one)
    } else {
      eg.fillStyle(0x000000, 0.75);
      eg.fillRect(x - hw / 2 - 1, hy - 1, hw + 2, boss ? 6 : 4);
      eg.fillStyle(boss ? 0xff5252 : 0xef5350, 1);
      eg.fillRect(x - hw / 2, hy, hw * Math.max(0, e.hp / e.maxHp), boss ? 4 : 2);
      eg.fillStyle(LOOK.categoryColor[e.category], 1);
      eg.fillRect(x - hw / 2 - 5, hy - 1, 3, boss ? 6 : 4); // category color tick
    }
    if (fiend) {
      if (!o.name) o.name = this.add.text(0, 0, KIND_KO[e.kind!], { fontSize: '11px', fontStyle: 'bold', color: '#ffe0a0', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(33);
      o.name.setPosition(Math.round(x), hy - 2);
    }
    if (boss) {
      if (!o.name) o.name = this.add.text(0, 0, td(BOSS_NAME[bossRound] ?? '보스'), { fontSize: '12px', fontStyle: 'bold', color: '#ffcdd2', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(33);
      o.name.setPosition(Math.round(x), hy - 2);
      // 손오공's skill names follow him: rising a little, fading over 1.2 s
      for (const l of this.wkLabels) {
        if (l.enemy !== e.id) continue;
        const kk = Math.min(1, (now - l.born) / 1200);
        l.text.setPosition(Math.round(x), hy - 14 - 14 * kk).setAlpha(kk < 0.6 ? 1 : 1 - (kk - 0.6) / 0.4);
      }
    }
    // 받는 피해 증가 on it (any source): the purple diamond
    if (e.amp && s.enemies.length <= 100) { // (one small mark; none in a crowd)
      eg.fillStyle(0xc04dff, 0.9);
      eg.fillTriangle(x, hy - 12, x - 4, hy - 7, x + 4, hy - 7);
      eg.fillTriangle(x, hy - 2, x - 4, hy - 7, x + 4, hy - 7);
    }
  }

  /** Attack pulse factor: 1 -> PULSE_PEAK in PULSE_UP ms, back to 1 in PULSE_DOWN ms, both ease-out. */
  private pulse(id: number, now: number) {
    const t0 = this.attackAt.get(id);
    if (t0 === undefined) return 1;
    const t = now - t0;
    if (t < 0 || t >= PULSE_UP + PULSE_DOWN) {
      this.attackAt.delete(id);
      return 1;
    }
    const easeOut = (v: number) => 1 - (1 - v) * (1 - v);
    const up = t < PULSE_UP ? easeOut(t / PULSE_UP) : 1 - easeOut((t - PULSE_UP) / PULSE_DOWN);
    return 1 + (PULSE_PEAK - 1) * up;
  }

  /** Opaque bounds of a unit sprite (read once per texture). */
  /** Metrics of a sprite without an entry in SPRITE_METRICS: its own opaque box. */
  private oldBox(key: string) {
    const bb = this.opaqueBox(key);
    const src = this.textures.get(key).getSourceImage() as HTMLImageElement;
    return { w: bb.width, h: src.height - bb.y, cx: bb.centerX - src.width / 2 };
  }

  private opaqueBox(key: string) {
    let r = this.spriteBox.get(key);
    if (r) return r;
    const src = this.textures.get(key).getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d')!;
    g.drawImage(src, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width;
    let y0 = c.height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] < 16) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
    r = x1 < 0 ? new Phaser.Geom.Rectangle(0, 0, c.width, c.height) : new Phaser.Geom.Rectangle(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.spriteBox.set(key, r);
    return r;
  }

  // ------------------------------------------------------------ events

  /**
   * Sim events -> visuals. A bow attack's arrow is in the air for a moment: the hit flash, damage numbers,
   * kill effects and proc impacts of that attack wait until it lands (the sim already decided them).
   */
  /** 축성: each wall (its image, shaken / reddened by a blow, darker as it cracks), its HP bar once hurt, a wall
   *  tapped once in wall mode pulsing red; each hurt unit's HP bar. */
  private drawWalls(now: number) {
    const s = this.client.sim;
    const hg = this.hexG;
    hg?.clear();
    if (!this.textures.exists(wallKey(1)) || !G.hex) return;
    const seen = new Set<number>();
    const bar = (x: number, y: number, k: number) => {
      if (!hg) return;
      const w = T * 0.7;
      hg.fillStyle(0x000000, 0.7);
      hg.fillRect(x - w / 2 - 1, y - 1, w + 2, 5);
      hg.fillStyle(k > 0.5 ? 0x7bd36b : k > 0.25 ? 0xf2c14e : 0xe0503c, 1);
      hg.fillRect(x - w / 2, y, Math.max(1, w * k), 3);
    };
    for (const w of s.walls ?? []) {
      seen.add(w.cell);
      const p = G.hex.cells[w.cell];
      let img = this.walls.get(w.cell);
      // (the art is 2x: 96 px wide, its top face's centre at 45% of its height)
      if (!img) this.walls.set(w.cell, (img = this.add.image(px(p.x), py(p.y), wallKey(1)).setOrigin(0.5, 0.45).setScale(T / 96).setDepth(3)));
      const hit = now - (this.blowAt.get(w.cell) ?? -1e9) < 140;
      const k = w.hp / BALANCE.hex.wallHp;
      if (img.texture.key !== wallKey(k)) img.setTexture(wallKey(k));
      const marked = this.wallTap.cell === w.cell && now - this.wallTap.at < WALL_TAP_MS;
      if (hit || marked) img.setTint(0xff9a8a);
      else img.clearTint();
      img.setAlpha(marked ? 0.65 + 0.35 * Math.sin(now / 70) : 1);
      img.x = px(p.x) + (hit ? Math.sin(now / 9) * 1.5 : 0);
      if (k < 1) bar(px(p.x), py(p.y) - T * 0.42, k);
    }
    for (const [cell, img] of this.walls) if (!seen.has(cell)) (img.destroy(), this.walls.delete(cell));
    for (const u of s.units) {
      if (u.cell < 0 || u.hp === undefined) continue;
      const p = G.hex.cells[u.cell];
      if (p) bar(px(p.x), py(p.y) - T * 0.5, u.hp / unitMaxHp(u));
    }
  }

  private onSimEvents(ev: SimEvent[]) {
    if (this.client.sim.ag && ev.length > MERGE_HITS_FROM) ev = mergeHits(ev); // 증강 개인 late game: one number per enemy a tick
    const now = this.time.now;
    const c = this.client;
    this.skillFx.timeScale = Math.max(1, c.net ? c.net.speed : c.speed);
    // skill projectiles: the sim lists a skill's hits (dmg / kill) right before the skill event; they land with it
    const skillDelay = new Map<number, number>();
    for (let k = 0; k < ev.length; k++) {
      const se = ev[k];
      if (se.e !== 'skill') continue;
      const d = this.skillFx.impactDelay(se);
      if (d <= 0) continue;
      for (let j = k - 1; j >= 0 && (ev[j].e === 'dmg' || ev[j].e === 'kill' || ev[j].e === 'resist'); j--) skillDelay.set(j, d);
    }
    let cur: { unit: number; enemy: number; delay: number; any: boolean } | null = null;
    let lastDelayed = false;
    let lastEnemy = -1; // the enemy of the latest dmg event (a kill event follows the hit that killed)
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i];
      if (e.e === 'shot') {
        if (!this.vfx.ready) this.shots.push({ x0: px(e.x0), y0: py(e.y0), x1: px(e.x1), y1: py(e.y1), color: LOOK.categoryColor[e.category], until: now + 90 });
        this.attackAt.set(e.unit, now);
        if (c.sim.ag?.unit === e.unit) this.augShoot.shot(now);
        this.face(e.unit, e.x1 - e.x0, now);
        {
          const u = c.sim.units.find((o) => o.id === e.unit);
          const d = u && getDef(u.def);
          const w = d && awakeOn(c.sim, u!, d) ? weaponOf(d.skill) : undefined;
          if (w) this.wfx.trail({ x: px(e.x0), y: py(e.y0) }, { x: px(e.x1), y: py(e.y1) }, weaponColorNum(w), now);
        }
        this.sounds.shot(e);
        // the rest of this attack: events up to the next shot (procs of the same unit, hits on its targets)
        let j = i + 1;
        while (j < ev.length && ev[j].e !== 'shot') j++;
        const group = ev.slice(i + 1, j);
        const special = group.find((g) => g.e === 'skill' && g.unit === e.unit && (g.id === 'sunce' || g.id === 'huangzhong'));
        const extra = group.filter((g): g is Extract<SimEvent, { e: 'dmg' }> => g.e === 'dmg' && g.enemy !== e.enemy);
        const delay = this.skillFx.shot(e, { special: special?.e === 'skill' ? special.id : undefined, extra: extra.map((g) => ({ x: g.x, y: g.y, enemy: g.enemy })) });
        if (c.sim.ag) (this.genFx ??= new AugGenFx(this, px, py, () => this.client.sim)).ev(e, delay); // 증강 개인: the general's own arrow look
        cur = delay > 0 ? { unit: e.unit, enemy: e.enemy, delay, any: extra.length > 0 } : null;
        lastDelayed = false;
        continue;
      }
      const delayed: boolean =
        !!cur &&
        ((e.e === 'dmg' && (e.enemy === cur.enemy || cur.any)) || (e.e === 'kill' && lastDelayed) || (e.e === 'skill' && e.unit === cur.unit));
      if (e.e === 'skill' && cur && e.unit !== cur.unit) cur = null; // another unit's skill: this attack's events are over
      lastDelayed = delayed;
      if (e.e === 'dmg') lastEnemy = e.enemy;
      const wait = delayed ? cur!.delay : (skillDelay.get(i) ?? 0);
      if (wait > 0) this.applyLater(e, wait, e.e === 'dmg' ? e.enemy : e.e === 'kill' ? lastEnemy : -1);
      else this.applyEvent(e);
    }
    // big AoE kill (5+ enemies in one go): a short hit-stop and a bright ring where they fell (no full-view flash)
    const kills = ev.filter((e): e is Extract<SimEvent, { e: 'kill' }> => e.e === 'kill');
    if (!prefs.reduceFx && kills.length >= 5 && now > this.hitStopUntil + 400) {
      this.hitStopUntil = now + 70;
      const cx = kills.reduce((a, k) => a + k.x, 0) / kills.length;
      const cy = kills.reduce((a, k) => a + k.y, 0) / kills.length;
      this.vfx.fx('ring', px(cx), py(cy), { dur: 320, s0: 0.3, s1: 1.5, tint: 0xfff1c0, a0: 0.75 });
    }
    if (kills.some((k) => k.tier === 'boss')) screenPulse('#ffe2b0'); // a boss falls: the one soft full-view pulse
    if (this.shots.length > 300) this.shots.splice(0, this.shots.length - 300);
    if (this.hitFlash.size > 400) for (const [id, t] of this.hitFlash) if (t < now) this.hitFlash.delete(id);
  }

  /**
   * Turn a unit toward its target: only when the target is clearly on the other side (FACE_DX tiles), and not
   * sooner than FACE_HOLD_MS after the last turn (no flicker on targets right above / below it).
   */
  private face(unit: number, dx: number, now: number) {
    if (Math.abs(dx) < FACE_DX) return;
    const f = this.facing.get(unit);
    if (!f) this.facing.set(unit, { left: dx < 0, at: now });
    else if (f.left !== dx < 0 && now - f.at >= FACE_HOLD_MS) {
      f.left = dx < 0;
      f.at = now;
    }
  }

  /**
   * A hit still in the air: its flash, number (and the death poof) play when it lands, where the enemy is by then
   * (alive, or its dying copy that keeps walking until this moment).
   */
  private applyLater(e: SimEvent, wait: number, enemy: number) {
    const at = this.time.now + wait;
    if (enemy >= 0) this.lateHit.set(enemy, Math.max(this.lateHit.get(enemy) ?? 0, at));
    // (our own queue, not a Phaser timer each: Phaser's clock drops finished timers one indexOf + splice at a time -
    // thousands of hits in the air late in 증강 개인 froze the page)
    this.later.push({ at, e, enemy });
    if (at < this.laterNext) this.laterNext = at;
  }
  private later: { at: number; e: SimEvent; enemy: number }[] = [];
  private laterNext = Infinity;
  /** The hits whose time came (in the order they were queued). */
  private flushLater() {
    const now = this.time.now;
    if (now < this.laterNext) return;
    const q = this.later;
    let k = 0;
    let next = Infinity;
    for (let i = 0; i < q.length; i++) {
      const x = q[i];
      if (x.at > now) {
        q[k++] = x;
        if (x.at < next) next = x.at;
        continue;
      }
      const p = x.enemy >= 0 ? this.enemyNow(x.enemy) : null;
      const e = x.e;
      this.applyEvent(p && (e.e === 'dmg' || e.e === 'kill') ? { ...e, x: p.x, y: p.y } : e);
    }
    q.length = k;
    this.laterNext = next;
  }

  /** Where an enemy is drawn now (tiles): alive, or its dying copy. */
  /** 무기 각성: the moment over the general (every copy of that name on that player's field; else in the barracks), and
   *  the notice everyone in the room sees. */
  private awakenShow(team: number, name: string) {
    const s = this.client.sim;
    const mine = s.units.filter((u) => u.team === team && getDef(u.def).name === name);
    const def = mine[0] ? getDef(mine[0].def) : undefined;
    const w = weaponOf(def?.skill);
    if (!w) return;
    const on = mine.filter((u) => u.cell >= 0);
    const all = on.length ? on : mine.slice(0, 1);
    const tileNow = (id: number) => {
      const v = this.client.sim.units.find((o) => o.id === id);
      if (!v) return null;
      const p = this.unitScreenPos(v);
      return this.toStage(p.x + T / 2 - 9, p.y - T / 2 + 21); // (the badge spot: under the class icon)
    };
    const key = `${team}:${name}`;
    const owner = team === this.client.team && !this.client.spectating;
    const z = this.zoneCenter(team);
    this.badgeHold.add(key);
    awakenLayer().play({
      id: w.id,
      name,
      weapon: w.weapon,
      center: this.toStage(z.x, z.y),
      target: () => (all[0] ? tileNow(all[0].id) : null),
      badge: this.badgeStagePx(),
      full: owner,
      onLand: () => {
        this.badgeHold.delete(key);
        for (const u of all.slice(1)) {
          const p = tileNow(u.id);
          if (p) awakenLayer().pop(w.id, p, this.badgeStagePx());
        }
      },
    });
    // the awakening moment on the field: a brief flash and the full signature once on each awakened unit
    const sig = `g_${def!.skill}_awk`;
    for (const u of all) {
      const p = this.unitScreenPos(u);
      this.vfx.fx('flash', p.x, p.y - 8, { dur: 140, s0: 1.2, tint: FX_COLOR[def!.skill!] ?? 0xfff2cc, a0: 0.85 });
      const on = this.unitFx(u.id);
      if (this.vfx.hasSheet(sig)) this.vfx.sheet(sig, p.x, p.y - 6, { scale: 1.1, delay: 120, ...(on ? { on } : {}) }); // (an aura: on his feet)
    }
    const net = this.client.net;
    const who = net?.players.find((p) => p.seat === team + 1)?.nick ?? TEAM_NAME[team] ?? '';
    this.client.notice = { text: tt`${who}님 ${name} 무기 각성! (${td(w.weapon)})`, until: Date.now() + 3500 };
    rememberAwakened(this.client, team, w.id);
  }

  /** World px -> stage px (the 1200x720 box the HUD and the DOM effects live in). */
  private toStage(wx: number, wy: number) {
    const cam = this.cameras.main;
    const k = STAGE_WIDTH / this.game.canvas.width;
    return { x: cam.x * k + (wx - cam.worldView.x) * cam.zoom * k, y: cam.y * k + (wy - cam.worldView.y) * cam.zoom * k };
  }

  /** The center of a player's board (world px). */
  private zoneCenter(zone: number) {
    if (MODEHEX) return { x: px(G.castle.x), y: py(G.height / 2) };
    return { x: px(G.zoneOffsetX[zone] + 1 + G.gridW / 2), y: py((G.zoneOffsetY?.[zone] ?? 0) + 1 + G.gridH / 2) };
  }

  /** The weapon badge's size on the stage (stage px). */
  private badgeStagePx() {
    const cam = this.cameras.main;
    return Math.min(BADGE, BADGE_MAX / this.stageScale) * cam.zoom * (STAGE_WIDTH / this.game.canvas.width);
  }

  /** A skill name over 손오공 (bold, dark outline; positioned by drawEnemy, gone after 1.2 s). */
  private wkLabel(enemy: number, text: string, color: string, now: number) {
    const t = this.add.text(0, -100, text, { fontSize: '15px', fontStyle: 'bold', color, stroke: '#1a0a00', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(34);
    this.wkLabels.push({ text: t, enemy, born: now });
  }

  /** 여의봉: the red warning circle (1 s, filling up), the impact frames 1 -> 3 (0.4 s); old labels removed. */
  private wukongFx(now: number) {
    const g = this.staffG;
    g.clear();
    const r = BALANCE.wukong.staff.radius * T;
    for (const [id, st] of this.staff) {
      if (st.strikeAt < 0) {
        const k = Math.min(1, (now - st.warnAt) / 1000);
        const cx = px(st.x);
        const cy = py(st.y);
        g.fillStyle(0xd32f2f, 0.12 + 0.08 * Math.sin(now / 70));
        g.fillCircle(cx, cy, r);
        g.fillStyle(0xff5252, 0.25);
        g.fillCircle(cx, cy, r * k); // fills up as the strike comes
        g.lineStyle(2.5, 0xff3d3d, 0.95);
        g.strokeCircle(cx, cy, r);
        if (!this.enemyImg.has(id) && now - st.warnAt > 1500) this.staff.delete(id);
        continue;
      }
      const d = now - st.strikeAt;
      if (st.fx) {
        if (d < 400) st.fx.setFrame(`fx_slam_${Math.min(2, Math.floor(d / 134))}`).setAlpha(1);
        else if (d < 600) st.fx.setAlpha(1 - (d - 400) / 200);
        else {
          st.fx.destroy();
          st.fx = undefined;
        }
      }
      if (d > 800) this.staff.delete(id);
    }
    // 갓파's 물보라 / 기's 뇌고 (from the sim state): their warning circle, filling up until it acts
    const sim = this.client.sim;
    for (const e of sim.enemies) {
      if (!e.cast || (e.kind !== 'kappa' && e.kind !== 'kui')) continue;
      const S = BALANCE.yokai.skills[e.kind];
      const k = 1 - Math.max(0, e.cast.at - sim.tick) / (S.warn * BALANCE.ticksPerSecond);
      const col = e.kind === 'kappa' ? 0x4fc3f7 : 0xffe066;
      const cx = px(e.cast.x);
      const cy = py(e.cast.y);
      g.fillStyle(col, 0.12 + 0.06 * Math.sin(now / 70));
      g.fillCircle(cx, cy, S.radius * T);
      g.fillStyle(col, 0.22);
      g.fillCircle(cx, cy, S.radius * T * Math.min(1, k));
      g.lineStyle(2.5, col, 0.95);
      g.strokeCircle(cx, cy, S.radius * T);
    }
    // 치우천왕's 병장기 안개 (from the sim state): a grey ring while warned, then the fog lying there; 염라대왕's 생사부
    // 심판 the same in hellfire red
    for (const e of sim.enemies) {
      if (!e.fog) continue;
      const yama = e.kind === 'yeomra';
      const F = yama ? BALANCE.yokai.judge : BALANCE.shanhai.fog;
      const cx = px(e.fog.x);
      const cy = py(e.fog.y);
      const fr = F.radius * T;
      if (sim.tick < e.fog.on) {
        g.fillStyle(yama ? 0xc62828 : 0x9e9e9e, 0.12 + 0.06 * Math.sin(now / 80));
        g.fillCircle(cx, cy, fr);
        g.lineStyle(2.5, yama ? 0xff7043 : 0xd0d0d0, 0.9);
        g.strokeCircle(cx, cy, fr);
      } else {
        for (let i = 0; i < 5; i++) {
          const a = now / 900 + i * 1.256;
          g.fillStyle(yama ? (i % 2 ? 0xd84315 : 0x5d1010) : 0x8a8f96, 0.22);
          g.fillCircle(cx + Math.cos(a) * fr * 0.35, cy + Math.sin(a) * fr * 0.35, fr * 0.7);
        }
        g.lineStyle(1.5, yama ? 0xff8a65 : 0xbdbdbd, 0.6);
        g.strokeCircle(cx, cy, fr);
      }
    }
    this.wkLabels = this.wkLabels.filter((l) => {
      if (now - l.born < 1200 && this.enemyImg.has(l.enemy)) return true;
      l.text.destroy();
      return false;
    });
  }

  private enemyNow(id: number): { x: number; y: number } | null {
    const g = this.ghosts.get(id);
    if (g) return this.ghostPos(g, this.time.now);
    const list = this.client.sim.enemies;
    if (list !== this.idxOf.arr || list.length !== this.idxOf.len) {
      // (an id -> index map per enemy list: thousands of hits land a frame late in 증강 개인, a find each was n x m)
      this.idxOf.arr = list;
      this.idxOf.len = list.length;
      this.idxOf.m.clear();
      for (let i = 0; i < list.length; i++) this.idxOf.m.set(list[i].id, i);
    }
    const i = this.idxOf.m.get(id);
    const e = (i === undefined ? undefined : list[i]?.id === id ? list[i] : list.find((x) => x.id === id)) ?? this.client.sim.duel?.sub.enemies.find((x) => x.id === id);
    return e ? enemyPos(e) : null;
  }
  private idxOf = { arr: null as Enemy[] | null, len: -1, m: new Map<number, number>() };

  private ghostPos(g: { e: Enemy; at: number }, now: number) {
    const c = this.client;
    const speed = Math.max(1, c.net ? c.net.speed : c.speed);
    let spd = enemySpeed(g.e); // tiles per tick
    if (g.e.slowTicks > 0) spd *= 1 - g.e.slow;
    if (g.e.stunTicks) spd = 0;
    const paused = c.paused || !!c.net?.paused;
    return enemyAhead(g.e, paused ? 0 : (spd * (now - g.at) * speed) / (1000 / BALANCE.ticksPerSecond));
  }

  /** 신화: the merge (rainbow burst + flash + the name), each mythic skill's look, 항우 going berserk. */
  private mythEvent(e: Extract<SimEvent, { e: 'mythic' | 'mythSkill' }>) {
    const s = this.client.sim;
    const u = s.units.find((o) => o.id === e.unit);
    const sheet = (key: string, x: number, y: number, o: { scale?: number; rot?: number; depth?: number } = {}) => {
      if (this.vfx.hasSheet(key)) this.vfx.sheet(key, x, y, o);
      else this.vfx.burst(x, y, rainbowHex(this.time.now), o.scale ?? 1);
    };
    if (e.e === 'mythic') {
      if (!u) return;
      if (e.team === this.client.team && !this.client.spectating) noteMyths([getDef(e.def).skill ?? '']);
      const p = this.unitScreenPos(u);
      sheet('my_merge', p.x, p.y - T * 0.3, { scale: 1.6, depth: 21 });
      if (!prefs.reduceFx) {
        screenPulse('#ffffff');
        this.vfx.shake(220, 0.006);
      }
      const d = getDef(u.def);
      const sk = MYTH_SKILL[d.skill ?? ''];
      mythBanner(td(d.name), sk ? t(sk.name) : '');
      return;
    }
    const X = px(e.x), Y = py(e.y);
    switch (e.id) {
      case 'yisunsin': // a cannon on an empty cell: the puff there, the ball's hit
        sheet('my_cannon', X, Y - 6, { scale: 0.7 });
        if (e.pts) this.vfx.later(160, () => sheet('my_cannon_hit', px(e.pts![0]), py(e.pts![1]) - 8, { scale: 0.7 }));
        return;
      case 'dengai':
        sheet('my_dengai', X, Y - 10, { scale: 0.9 });
        return;
      case 'zhouyu':
        for (let i = 0; e.pts && i < e.pts.length && i < 16; i += 2) sheet('my_zhouyu', px(e.pts[i]), py(e.pts[i + 1]) - 8, { scale: 0.6 });
        return;
      case 'lukang': // 양육지교: the dead enemy bursts on the ones around it
        sheet('my_lukang', X, Y - 10, { scale: 1.1 });
        for (let i = 0; e.pts && i < e.pts.length && i < 16; i += 2) this.vfx.later(90, () => sheet('my_gwanggaeto_hit', px(e.pts![i]), py(e.pts![i + 1]) - 8, { scale: 0.6 }));
        return;
      case 'xiangyu': // 역발산: hurled from where it was (pts 0, 1) to here; a boss: the heavy blow only
        if (e.r && e.pts) {
          const fx = px(e.pts[0]), fy = py(e.pts[1]);
          this.vfx.projectile('ring', fx, fy - 20, X, Y - 10, 360, { tint: 0xff8a50 }, 0, () => {
            sheet('my_xiangyu', X, Y - T * 0.3, { scale: 1.1, depth: 21 });
            if (!prefs.reduceFx) this.vfx.shake(160, 0.005);
          });
        } else sheet('my_xiangyu', X, Y - T * 0.3, { scale: 1.3, depth: 21 });
        return;
      case 'sejong': // 훈민정음: the cast (n -1) at the king; each letter falls on its enemy (효과 줄이기: every other one drawn)
        if (e.n === -1) {
          sheet('my_stele', X, Y - T * 0.5, { scale: 1.2, depth: 21 });
          return;
        }
        if (prefs.reduceFx && (e.n ?? 0) % 2) return;
        {
          const ch = JAMO[(e.n ?? 0) % JAMO.length];
          const tx = this.add.text(X, Y - T * 1.4, ch, { fontFamily: 'serif', fontSize: `${Math.round(T * 0.55)}px`, color: '#ffe27a', stroke: '#6a3a00', strokeThickness: 3 }).setOrigin(0.5).setDepth(22).setAlpha(0.2);
          this.tweens.add({ targets: tx, y: Y - T * 0.25, alpha: 1, duration: 170, ease: 'Quad.easeIn', onComplete: () => {
            sheet('my_gwanggaeto_hit', X, Y - T * 0.25, { scale: 0.55 });
            this.tweens.add({ targets: tx, alpha: 0, scale: 1.4, duration: 220, onComplete: () => tx.destroy() });
          } });
        }
        return;
      case 'gwanggaeto':
        if (e.r) {
          // 광개토대왕릉비 (n 1: called - the shadow and the falling stele are drawn every frame, drawSteles; 2: it lands;
          // 3: it crumbles)
          if (e.n === 2) {
            sheet('my_stele_impact', X, Y - T * 0.15, { scale: 1, depth: 21 });
            this.steleFlash.set(`${e.x},${e.y}`, this.time.now);
            if (!prefs.reduceFx && screenFxOn()) {
              this.vfx.shake(280, 0.009);
              screenPulse('#fff1c0');
            }
          } else if (e.n === 3) {
            sheet('my_stele_crumble', X, Y - T * 0.5, { scale: 1, depth: 21 });
            const rub = this.add.image(X, Y + T * 0.15, 'stele', 3).setOrigin(0.5, 1).setScale((T * 1.9) / STELE_META.frameHeight).setDepth(9.4);
            this.tweens.add({ targets: rub, alpha: 0, delay: 500, duration: 900, onComplete: () => rub.destroy() });
          }
          return;
        }
        // 영토 확장 (older rules): the land is drawn every frame (drawLand); a glint on the king now and then
        sheet('my_stele', X, Y - T * 0.5, { scale: 0.7 });
        return;
      default: // 조조 / 관우 / 여포 / 항우 / 노부나가: at the general
        sheet(`my_${e.id}`, X, Y - T * 0.35, { scale: 1.2, depth: 21 });
        if (u && e.id === 'guanyu' && e.n) this.floatText(X, Y - T, tt`관문 ${e.n}/5`, '#9cff9c', 13);
    }
  }

  /** 광개토대왕릉비: per stele - a growing shadow and a red ring of where it lands; it falls in the last 40% of the warning;
   *  standing: intact, cracked (55%), crumbling (85%), the carved hanja glowing (a flash as it lands). Pooled per stele. */
  private steles = new Map<string, { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image }>();
  private steleFlash = new Map<string, number>();
  private drawSteles(g: Phaser.GameObjects.Graphics, now: number) {
    const s = this.client.sim;
    const list = s.my?.stele ?? [];
    const seen = new Set<string>();
    const sc = (T * 1.9) / STELE_META.frameHeight;
    const R = MYTH.stele.r * T;
    for (const t of list) {
      const k = `${t.unit}:${t.at}`;
      seen.add(k);
      const X = px(t.x), Y = py(t.y);
      const wp = Math.min(1, (s.tick - t.at) / Math.max(1, t.land - t.at));
      let o = this.steles.get(k);
      if (!o) {
        const img = this.add.image(X, Y, 'stele', 0).setOrigin(0.5, 0.97).setScale(sc).setDepth(9.5).setVisible(false);
        const glow = this.add.image(X, Y, 'stele', 0).setOrigin(0.5, 0.97).setScale(sc).setDepth(9.6).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc860).setAlpha(0).setVisible(false);
        this.steles.set(k, (o = { img, glow }));
      }
      if (!t.landed) {
        // where it will land: a faint red ring, a shadow that grows as it nears
        g.lineStyle(2, 0xff5a3a, 0.2 + 0.45 * wp).strokeEllipse(X, Y, R * 2, R);
        g.fillStyle(0x000000, 0.12 + 0.38 * wp).fillEllipse(X, Y, T * 1.3 * (0.3 + 0.7 * wp), T * 0.5 * (0.3 + 0.7 * wp));
        const f = (wp - 0.6) / 0.4; // falling in the last 40%
        o.img.setVisible(f > 0).setFrame(0).setPosition(X, Y - T * 7 * (1 - Math.max(0, f)) ** 2);
        o.glow.setVisible(false);
        continue;
      }
      const sp = (s.tick - t.land) / Math.max(1, t.until - t.land);
      const frame = sp < 0.55 ? 0 : sp < 0.85 ? 1 : 2;
      o.img.setVisible(true).setFrame(frame).setPosition(X, Y);
      const flashAt = this.steleFlash.get(`${t.x},${t.y}`) ?? 0;
      const flash = Math.max(0, 1 - (now - flashAt) / 600);
      o.glow.setVisible(!prefs.reduceFx || flash > 0).setFrame(frame).setPosition(X, Y).setAlpha(Math.min(1, 0.22 + 0.12 * Math.sin(now / 220) + flash * 0.8));
    }
    for (const [k, o] of this.steles)
      if (!seen.has(k)) {
        o.img.destroy();
        o.glow.destroy();
        this.steles.delete(k);
      }
    if (!list.length && this.steleFlash.size) this.steleFlash.clear();
  }

  /** 신화 광개토대왕's 영토 확장: his land on the road, a soft gold band of stones (it grows a tile a round). */
  private drawLand(g: Phaser.GameObjects.Graphics, now: number) {
    const s = this.client.sim;
    for (const u of s.units) {
      if (!u.myth || u.cell < 0 || getDef(u.def).skill !== 'gwanggaeto') continue;
      const land = gwLand(s, u);
      const path = land && G.paths[land.side];
      if (!land || !path) continue;
      // (the road is sand-colored: a dark red banner stone with a gold rim reads on it)
      const a = 0.42 + 0.12 * Math.sin(now / 500);
      for (let d = land.from; d <= land.to; d += 0.5) {
        const q = pointAt(path, d);
        g.fillStyle(0x8e1b1b, a).fillRect(px(q.x) - 6, py(q.y) - 6, 12, 12);
        g.lineStyle(1.5, 0xffd54f, a + 0.3).strokeRect(px(q.x) - 6, py(q.y) - 6, 12, 12);
      }
    }
  }

  private applyEvent(e: SimEvent) {
    const now = this.time.now;
    if (e.e === 'augFx' && (e.k === 'orbs' || e.k === 'orbHit')) return this.sounds.event(e), void (this.genFx ??= new AugGenFx(this, px, py, () => this.client.sim)).ev(e); // 천선주: the orbs (aug-genfx.ts)
    // 팔진도: the enemies on a sprung trap flash white a little longer than an ordinary hit (~7 frames)
    if (e.e === 'augFx' && e.k === 'trap') for (const en of this.client.sim.enemies) if (en.hp > 0 && Math.hypot(en.x - e.x, en.y - e.y) <= (e.r ?? 0.5) + 0.6) this.hitFlash.set(en.id, now + 120);
    // 인중여포's strike: 여포's own 개인전 afterimage (적토마, skillfx lubu_charge) where he cuts
    if (e.e === 'augFx' && e.k === 'lubuHit' && !prefs.reduceFx) this.vfx.fx('lubu', px(e.x), py(e.y) - 6, { dur: 380, s0: 0.5, s1: 0.62, a0: 0.85 });
    // 보스 길들이기: its strike - the tamed boss attacks, an impact on each enemy around it (a few)
    if (e.e === 'augFx' && e.k === 'tameHit') {
      const foes: { x: number; y: number }[] = [];
      for (const en of this.client.sim.enemies) if (en.hp > 0 && foes.length < 5 && Math.hypot(en.x - e.x, en.y - e.y) <= (e.r ?? 2.5)) foes.push({ x: px(en.x), y: py(en.y) });
      this.augFxGet().tameHit(e.x, e.y, foes, now);
    }
    if (e.e === 'augZone' || e.e === 'augFx') return this.sounds.event(e), void this.augFxGet().add(e, now); // 증강 개인 (phase 1: simple shapes)
    if (e.e === 'duelWarn') this.duelWarns.push({ ...e, until: now + 900 });
    if (e.e === 'duelOpen') (this.duelPanel ??= new DuelPanel(this.client)).banner();
    if (e.e === 'duelOpen' && e.champ && !this.textures.exists(CHAMP_ATLAS)) {
      const img = Object.entries(CHAMP_URLS).find(([k]) => k.endsWith('.webp'))?.[1];
      const json = Object.entries(CHAMP_URLS).find(([k]) => k.endsWith('.json'))?.[1];
      // (queued even while the loader is busy with something else: it takes it in that run; started when idle)
      if (img && json && !this.champLoad) {
        this.champLoad = true;
        this.load.atlas(CHAMP_ATLAS, img, json);
        if (!this.load.isLoading()) this.load.start();
      }
    }
    if (e.e === 'duelItem') {
      // the prize: over its new owner (a famous horse on its rider: a line of its own)
      const it = ITEM_BY_ID[e.item];
      const u = e.unit !== undefined ? this.client.sim.units.find((o) => o.id === e.unit) : undefined;
      if (it && u) {
        const p = this.unitScreenPos(u);
        const owner = it.owners?.includes(getDef(u.def).name);
        this.floatText(p.x, p.y - T, owner ? tt`${td(it.name)}${t('이(가) 주인을 알아봅니다!')}` : tt`장비 획득: ${td(it.name)}`, owner ? '#ffd54f' : '#fff3c4', owner ? 16 : 14);
      }
      const mine = e.team === undefined || e.team === this.client.team;
      if (!this.client.spectating && mine) rememberItem(e.item, true);
      if (mine) (this.duelPanel ??= new DuelPanel(this.client)).result({ won: true, item: e.item, unit: e.unit, replaced: e.replaced });
    }
    if (e.e === 'duelEnd' && !e.declined && !e.won) (this.duelPanel ??= new DuelPanel(this.client)).result({ won: false });
    if (e.e === 'duelFight' && !prefs.reduceFx && this.client.sim.duel) {
      // the fight begins: one dust burst in the middle of the arena (the drum: sound.ts)
      const A = arenaFor(this.client.sim.duel.a);
      this.vfx.sheet('du_slam', px((A.x0 + A.x1) / 2), py((A.y0 + A.y1) / 2), { scale: 2.4 });
    }
    if (e.e === 'duelOpen' && !this.client.spectating && this.client.sim.duel) rememberItem(prizeOf(this.client.sim.duel, this.client.team), false);
    if (e.e === 'duelCast') {
      // the champion's swing: its sheet at the aim (a charge: along its line; a volley: on every general it hit)
      this.duelWarns = this.duelWarns.filter((w) => w.enemy !== e.enemy);
      const key = `du_${e.shape}`;
      if (e.shape === 'volley')
        for (const id of e.units) {
          const f = this.client.sim.duel?.side.find((o) => o.u === id);
          if (f) this.vfx.sheet(key, px(f.x), py(f.y) - T * 0.4);
        }
      else if (e.shape === 'charge' && e.x1 !== undefined) this.vfx.sheet(key, px((e.x + e.x1) / 2), py((e.y + e.y1!) / 2) - T * 0.3, { rot: Math.atan2(e.y1! - e.y, e.x1 - e.x), scale: Math.max(1, Math.hypot(e.x1 - e.x, e.y1! - e.y) / 2) });
      else if (e.shape === 'cleave' && e.x1 !== undefined) this.vfx.sheet(key, px(e.x), py(e.y) - T * 0.4, { flip: e.x1 < e.x, scale: 1.3 });
      else this.vfx.sheet(key, px(e.x), py(e.y) - T * 0.2, { scale: e.r / 1.2 });
      if (!prefs.reduceFx) this.cameras.main.shake(120, 0.003);
    }
    if (e.e === 'duelHit') {
      this.floatDamage(px(e.x), py(e.y) - T * 0.6, e.dmg, '#ff6b6b', false);
      this.duelFlash.set(e.unit, now + 90);
      this.vfx.sheet('du_hit', px(e.x), py(e.y) - T * 0.4);
      if (e.ko && !this.duelKo.has(e.unit)) {
        this.duelKo.set(e.unit, now);
        this.vfx.sheet('du_ko', px(e.x), py(e.y) - T * 0.9);
      }
    }
    if (e.e === 'duelEnd') {
      this.duelWalk.clear();
      this.duelKo.clear();
      this.duelSnap.prev.clear();
      this.duelSnap.cur.clear();
      for (const img of this.unitSprite.values()) img.setAlpha(1).setRotation(0).clearTint();
    }
    if (e.e === 'duelFight') this.duelKo.clear();
    // 일기토 도감: the champions of my own duels (a spectator's view does not count)
    if (!this.client.spectating) {
      if (e.e === 'duelOpen') for (const id of e.champs ?? (e.champ ? [e.champ] : [])) rememberChamp(id, false);
      if (e.e === 'duelEnd' && e.won) for (const id of e.champs ?? (e.champ ? [e.champ] : [])) rememberChamp(id, true);
    }
    this.sounds.event(e);
    this.skillFx.handle(e);
    if (e.e === 'chibi') this.chibiSweep();
    if (e.e === 'comboFx') this.comboFx(e);
    if (e.e === 'staffWarn') {
      this.staff.set(e.enemy, { warnAt: now, strikeAt: -1, x: e.x, y: e.y });
      this.wkLabel(e.enemy, t('여의봉!'), '#ffd54f', now);
    }
    if (e.e === 'staffStrike') {
      const st = this.staff.get(e.enemy) ?? { warnAt: now - 1000, strikeAt: -1, x: e.x, y: e.y };
      st.strikeAt = now;
      st.fx?.destroy();
      // the impact frames 1 -> 3 at the circle's centre, the effect's ring the size of the circle (radius 2 tiles)
      st.fx = this.add.image(px(e.x), py(e.y), ENEMY_ATLAS, 'fx_slam_0').setDepth(25).setScale((2 * e.r * T) / 240);
      this.staff.set(e.enemy, st);
      if (!prefs.reduceFx) this.cameras.main.shake(180, 0.004);
    }
    const speed = this.skillFx.timeScale;
    const yama = (id: number) => this.client.sim.enemies.some((x) => x.id === id && x.kind === 'yeomra');
    if (e.e === 'fogWarn') {
      this.wkLabel(e.enemy, yama(e.enemy) ? t('생사부 심판!') : t('병장기 안개!'), yama(e.enemy) ? '#ff8a65' : '#e0e0e0', now);
      this.vfx.sheet('boss_fogwarn', px(e.x), py(e.y), { scale: Math.min(1.6, Math.max(0.7, (e.r * T) / (40 * SHEET_PX))), speed, depth: LINGER_DEPTH + 1 });
    }
    if (e.e === 'fog') {
      for (const id of e.units.slice(0, prefs.reduceFx ? 3 : 9)) {
        const u = this.unitFx(id);
        if (u) this.vfx.sheet('boss_fog', u.x, u.y - 10, { speed, scale: 0.5 });
      }
    }
    if (e.e === 'brothers') {
      this.wkLabel(e.enemy, yama(e.enemy) ? t('지옥의 옥졸!') : t('청동 형제!'), '#ffcc80', now);
      if (this.vfx.hasSheet('boss_brothers')) this.vfx.sheet('boss_brothers', px(e.x), py(e.y) - 8, { speed });
      else this.vfx.fx('ring', px(e.x), py(e.y) - 20, { dur: 500, s0: 0.3, s1: 1.6, tint: 0xd4a85a, a0: 0.9 });
    }
    if (e.e === 'enrage') {
      this.wkLabel(e.enemy, yama(e.enemy) ? t('업화!') : t('격노!'), '#ff5252', now);
      this.vfx.sheet('boss_enrage', px(e.x), py(e.y) - 16, { speed });
      if (!prefs.reduceFx) this.cameras.main.shake(260, 0.006);
    }
    if (e.e === 'yokaiWarn') this.wkLabel(e.enemy, YOKAI_SKILL[e.kind] ?? '', '#ffe0a0', now);
    if (e.e === 'yokaiSkill') {
      this.ykCast.set(e.enemy, now);
      const at = e.r ? { x: px(e.x), y: py(e.y) } : this.enemyNow(e.enemy);
      if (at && this.vfx.hasSheet(`yk_${e.kind}`)) this.vfx.sheet(`yk_${e.kind}`, at.x, at.y - (e.r ? 0 : 14), { speed, depth: LINGER_DEPTH + 1 });
      for (const id of e.units.slice(0, prefs.reduceFx ? 3 : 9)) {
        const u = this.unitFx(id);
        if (u && this.vfx.hasSheet(`yk_${e.kind}_hit`)) this.vfx.sheet(`yk_${e.kind}_hit`, u.x, u.y - 10, { speed, scale: 0.5 });
      }
      if (e.kind === 'kui' && !prefs.reduceFx) this.cameras.main.shake(160, 0.004);
    }
    if (e.e === 'peach') {
      this.peachAt.set(e.enemy, now);
      this.wkLabel(e.enemy, t('반도 복숭아!'), '#7dff9a', now);
      if (this.vfx.hasSheet('boss_peach')) this.vfx.sheet('boss_peach', px(e.x), py(e.y) - 24, { speed });
      else this.vfx.fx('ring', px(e.x), py(e.y) - 30, { dur: 500, s0: 0.3, s1: 1.4, tint: 0x7dff9a, a0: 0.9 });
    }
    if (e.e === 'awaken') this.awakenShow(e.team, e.name);
    if (e.e === 'mythic' || e.e === 'mythSkill') this.mythEvent(e);
    if (e.e === 'conquer') conquerBanner(); // 무한도전 begins
    if (e.e === 'merge') {
      const d = getDef(e.to);
      const w = d.tier >= 3 && awakenedOn(this.client.sim, e.team, d) ? weaponOf(d.skill) : undefined;
      const u = w && [...this.client.sim.units].reverse().find((o) => o.team === e.team && o.def === e.to);
      if (w && u) {
        const p = this.unitScreenPos(u);
        awakenLayer().pop(w.id, this.toStage(p.x + T / 2 - 9, p.y - T / 2 + 21), this.badgeStagePx());
      }
    }
    if (e.e === 'awkSkill') {
      const u = this.client.sim.units.find((o) => o.id === e.unit);
      const d = u && getDef(u.def);
      const w = weaponOf(d?.skill);
      if (u && d && w) {
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i < e.pts.length; i += 2) pts.push({ x: px(e.pts[i]), y: py(e.pts[i + 1]) });
        const ranged = !BALANCE.units.byCategory[d.category].melee;
        this.skillFx.awakened(px(e.x), py(e.y), d.skill!, d.category);
        this.wfx.skill(w, ranged, { x: px(e.x0), y: py(e.y0) }, { x: px(e.x), y: py(e.y) }, pts, u.team === this.client.team && !this.client.spectating, now);
      }
    }
    if (e.e === 'split' && this.vfx.hasSheet('boss_split')) this.vfx.sheet('boss_split', px(e.x), py(e.y) - 4, { speed });
    else if (e.e === 'split') this.vfx.fx('smoke', px(e.x), py(e.y), { dur: 500, s0: 0.3, s1: 0.8, a0: 0.8, tint: 0xc8a8ff, normal: true, vy: -10 }); // 둔갑 요괴: a puff of violet smoke
    if (e.e === 'crumble' && this.vfx.hasSheet('boss_crumble')) this.vfx.sheet(e.rise ? 'boss_rise' : 'boss_crumble', px(e.x), py(e.y) - 4, { speed });
    else if (e.e === 'crumble') this.vfx.fx('smoke', px(e.x), py(e.y), { dur: 600, s0: 0.3, s1: 0.7, a0: 0.75, tint: e.rise ? 0xd8b07a : 0x9a7a5a, normal: true, vy: e.rise ? -14 : -4 });
    if (e.e === 'skill') this.skillCast(e, now);
    if (e.e === 'dmg') this.genFx?.ev(e); // 증강 개인: the general's hit / crit
    if (e.e === 'dmg') {
      // a skill hit (the general's skill went off a moment ago): longer white flash, a bigger number; 고대 skills: the ultimate color
      const sk = this.skillHit.get(e.by);
      const lvl = sk && sk.until > now ? sk.lvl : 0;
      this.hitFlash.set(e.enemy, now + (lvl ? 60 + 15 * lvl : 34)); // white for ~1-2 frames (skill hits: ~4-5)
      if (this.client.sim.ag) this.augNumber(e, lvl);
      else this.floatDamage(px(e.x), py(e.y) - 14, e.amount, LOOK.damageColor[e.counter], e.crit, lvl);
    } else if (e.e === 'skill' && SKILL_LABEL[e.id]) {
      // a shout over the general (이순신's two skills have no other sign of which one fired)
      const u = this.unitFx(e.unit);
      if (u) this.floatText(u.x, u.y - 34, SKILL_LABEL[e.id], '#ffd54f', 12);
    } else if (e.e === 'resist') {
      if ((this.resistShown.get(e.enemy) ?? 0) < now) {
        this.resistShown.set(e.enemy, now + 1500);
        this.floatText(px(e.x), py(e.y) - 30, t('보스 저항'), '#80deea', 11);
      }
    } else if (e.e === 'blow') {
      this.blowAt.set(e.cell, now);
      const p = G.hex?.cells[e.cell];
      if (p) this.vfx.burst(px(p.x), py(p.y) - 6, e.unit === undefined ? 0xc9b89a : 0xff6b5a, 0.35);
    } else if (e.e === 'wallDown') {
      const p = G.hex?.cells[e.cell];
      if (p) (this.vfx.burst(px(p.x), py(p.y), 0x9a8f80, 1.1), this.floatText(px(p.x), py(p.y) - 14, t('성벽 붕괴'), '#ffcc80', 13));
    } else if (e.e === 'unitDown') {
      const p = G.hex?.cells[e.cell];
      if (p) (this.vfx.burst(px(p.x), py(p.y), 0xff5252, 1.1), this.floatText(px(p.x), py(p.y) - 14, tt`${td(getDef(e.def).name)} 쓰러짐`, '#ff8a80', 13));
    } else if (e.e === 'leak') {
      // 2인 경쟁: the castle of that enemy's player
      const side = MODEVS ? e.side : 0;
      if (!this.client.sim.ag || now - this.leakFlash > 450) {
        this.leakFlash = now; // (증강 개인: a leak a tick would keep the castle red: one flash per 0.45 s)
        if (this.art instanceof MapArtVs) this.art.hit(now, side);
        else this.art.hit(now);
      }
      const cb = this.art instanceof MapArtVs ? this.art.castleBounds(side) : this.art.castleBounds();
      if (this.client.sim.ag) this.augLeak(cb ? cb.centerX : px(G.castle.x), cb ? cb.top + 30 : py(G.castle.y), e.damage, now);
      else this.floatText(cb ? cb.centerX : px(G.castle.x), cb ? cb.top + 30 : py(G.castle.y), `-${e.damage}`, '#ff5252', 18);
      // (2인 경쟁: only my own castle)
      if (!MODEVS || side === this.client.team) this.castleHitOffscreen(cb ? cb.centerX : px(G.castle.x), cb ? cb.top + 30 : py(G.castle.y));
    } else if (e.e === 'kill') {
      this.floatCoins(e.team, px(e.x), py(e.y) + 4, e.coins);
      if (e.side) this.floatCoins(e.side.team, px(e.x), py(e.y) - 10, e.side.coins); // a boss: the other team's round
    }
  }

  /**
   * 적벽대화: flames sweep along every enemy path (each zone and the shared road) in ~1 s, from the entrances on. Local
   * sprites only (no screen effect), at most CHIBI_FLAMES of them over the whole map (the shared road counted once).
   */
  private chibiSweep() {
    const seen = new Set<string>();
    const pts: { x: number; y: number; t: number }[] = [];
    for (const path of G.paths) {
      for (let d = 0; d <= path.length; d += 1.2) {
        const p = pointAt(path, d);
        const k = `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        pts.push({ x: p.x, y: p.y, t: d / path.length });
      }
    }
    const every = Math.max(1, Math.ceil(pts.length / CHIBI_FLAMES));
    pts.forEach((p, i) => {
      if (i % every) return;
      if (this.vfx.hasSheet('chibi_flame')) this.vfx.sheet('chibi_flame', px(p.x), py(p.y) - 8, { delay: p.t * 900, depth: LINGER_DEPTH + 1 });
      else this.vfx.fx('fire', px(p.x), py(p.y), { dur: 650, delay: p.t * 900, s0: 0.45, s1: 0.85, vy: -14, a0: 0.95 });
    });
  }

  /** A 조합's effect, local at its targets / road stretch (no screen effect): each with its own look. */
  private comboFx(e: Extract<SimEvent, { e: 'comboFx' }>) {
    const v = this.vfx;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < e.pts.length && pts.length < 24; i += 2) pts.push({ x: px(e.pts[i]), y: py(e.pts[i + 1]) });
    if (!pts.length) return;
    const src = { x: px(e.x0), y: py(e.y0) };
    const r = (e.r ?? 1) * T;
    const ring = (p: { x: number; y: number }, tint: number, k = 1) => v.fx('ring', p.x, p.y, { dur: 420, s0: 0.2, s1: ((r * 2) / 96) * k, tint, a0: 0.8 });
    const key = `combo_${e.id}_${e.kind}`;
    if (v.hasSheet(key)) {
      const m = SHEET[key];
      const speed = this.skillFx.timeScale;
      if (m.use === 'each') pts.slice(0, prefs.reduceFx ? 4 : 12).forEach((p, i) => v.sheet(key, p.x, p.y - 4, { delay: (i * 50) / speed, speed }));
      else if (m.use === 'aim') {
        const t0 = pts[0];
        const L = Math.hypot(t0.x - src.x, t0.y - src.y);
        v.sheet(key, (src.x + t0.x) / 2, (src.y + t0.y) / 2, { rot: Math.atan2(t0.y - src.y, t0.x - src.x), scale: Math.min(1.6, Math.max(0.6, L / (m.size * 0.8 * SHEET_PX))), speed });
      } else v.sheet(key, pts[0].x, pts[0].y, { scale: Math.min(1.6, Math.max(0.7, r / (m.reach * SHEET_PX))), speed });
      return;
    }
    switch (`${e.id}.${e.kind}`) {
      case 'dudu.zhouyu': // fire whirlwind down the road
        pts.forEach((p, i) => v.fx('fire', p.x, p.y, { dur: 620, delay: i * 50, s0: 0.5, s1: 0.95, vy: -16, spin: 2 }));
        break;
      case 'dudu.lusu': // the marked: a blue seal over each
        for (const p of pts) v.fx('lusu', p.x, p.y - 10, { dur: 900, s0: 0.35, s1: 0.45, a0: 0.9 });
        break;
      case 'dudu.lumeng': // a dash: afterimages from him to the target
        v.chain([src, ...pts], 0xd9a441, 'lumeng', 50, 0.7);
        v.burst(pts[0].x, pts[0].y, 0xd9a441, 1.1);
        break;
      case 'dudu.luxun':
        for (const p of pts) v.fx('fire', p.x, p.y, { dur: 420, s0: 0.3, s1: 0.5, vy: -10 });
        break;
      case 'zongqin.caocao': // lightning on the strongest
        for (const p of pts) {
          v.fx('streak', p.x, p.y - 30, { dur: 160, s0: 0.6, s1: 0.8, tint: 0xbfd8ff, rot: Math.PI / 2 });
          v.burst(p.x, p.y, 0x9ec4ff, 0.9);
        }
        break;
      case 'zongqin.xiahouyuan': // arrow rain
        for (let i = 0; i < 7; i++) v.fx('arrow', pts[0].x + ((i * 37) % 60) - 30, pts[0].y + ((i * 23) % 40) - 20, { dur: 300, delay: i * 40, s0: 0.5, rot: Math.PI / 2 });
        ring(pts[0], 0xc8b07a);
        break;
      case 'zongqin.caoren': // the 팔괘 seal on the ground
        ring(pts[0], 0xe8c35a);
        v.fx('ring', pts[0].x, pts[0].y, { dur: 1500, s0: (r * 2) / 96, s1: (r * 2) / 96, tint: 0xe8c35a, a0: 0.5 });
        break;
      case 'wuzi.act': // a golden slash down the road
        v.chain(pts, 0xf2c94c, 'slash', 25, 0.8);
        break;
      case 'weimou.act':
        ring(pts[0], 0x7a5ab8);
        v.fx('simayi', pts[0].x, pts[0].y, { dur: 800, s0: 0.4, s1: 0.6, a0: 0.8 });
        break;
      case 'zhinang.act': // the 팔진도 maze
        ring(pts[0], 0x5fa36a);
        v.fx('zhugeliang', pts[0].x, pts[0].y, { dur: 1600, s0: (r * 2) / 128, s1: (r * 2) / 128, spin: 0.6, a0: 0.55 });
        break;
      case 'beifa.act': // crossbow bolts
        pts.forEach((p) => v.projectile('proj_bolt', src.x, src.y, p.x, p.y, 160, { s0: 0.6 }, 0x9ad0ff, () => v.sparks(p.x, p.y, 0xcfe6ff, 3, 70)));
        break;
      case 'haojie.act': // ghost cavalry
        pts.forEach((p, i) => v.fx('ganning', p.x, p.y, { dur: 420, delay: i * 35, s0: 0.45, s1: 0.55, a0: 0.55, tint: 0xe8f4ff }));
        break;
      case 'xiapi.act': // the oath: a red mark on everyone in 여포's range
        for (const p of pts) v.fx('lubu', p.x, p.y - 8, { dur: 700, s0: 0.25, s1: 0.32, a0: 0.75 });
        break;
      case 'hebei.act': // white-horse volley
        v.fx('gongsunzan', pts[0].x, pts[0].y, { dur: 500, s0: 0.5, s1: 0.8, a0: 0.9 });
        ring(pts[0], 0xffffff);
        break;
      case 'xiliang.act': // sandstorm
        for (const p of pts) v.fx('smoke', p.x, p.y, { dur: 900, s0: 0.4, s1: 0.9, a0: 0.7, tint: 0xd8b878, normal: true, vy: -6 });
        break;
    }
  }

  /** Keep floating numbers inside the play area (not piled at the spawn gates on the screen edge). */
  private clampToMap(x: number, y: number) {
    const a = this.art.playArea.width ? this.art.playArea : new Phaser.Geom.Rectangle(px(0), py(0), G.width * T, G.height * T);
    return { x: Phaser.Math.Clamp(x, a.x + 14, a.right - 14), y: Phaser.Math.Clamp(y, a.y + 10, a.bottom - 10) };
  }

  /** A general's skill went off: its next hits are skill hits; 전설 / 고대 skills pop up their name over the general (not 영웅). */
  private skillCast(e: Extract<SimEvent, { e: 'skill' }>, now: number) {
    const u = this.unitFx(e.unit);
    if (!u) return;
    const lvl = rarityLevel(u.def.tier);
    if (lvl < 1) return;
    this.skillHit.set(u.def.key, { until: now + 600, lvl });
    if (this.skillHit.size > 200) for (const [k, v] of this.skillHit) if (v.until < now) this.skillHit.delete(k);
    if (lvl < 2 || SKILL_LABEL[e.id] || e.id.endsWith('_hit') || (this.skillNameAt.get(e.unit) ?? 0) > now) return;
    const base = e.id.replace(/_(charge|hit|boom|\d)$/, '');
    const text = GENERAL_TEXT[base]?.ko ?? KIT.get(base)?.skill;
    if (!text) return;
    this.skillNameAt.set(e.unit, now + 2500);
    if (this.skillNameAt.size > 300) this.skillNameAt.clear();
    const name = td(text).split(/\s*[(（:：]/)[0];
    const col = elementColor(e.id, u.def.category);
    this.floatText(u.x, u.y - 34, name, col !== undefined ? hex(col) : '#ffd54f', lvl === 3 ? 13 : 11);
  }

  /** 증강 개인: hundreds of hits a second would bury the field in numbers - only crits, a boss's hits and hits well above the
   *  running average show (with 이펙트 줄이기: crits only), one number per enemy per short window, at most AUG_FLOATS. */
  private augNumber(e: Extract<SimEvent, { e: 'dmg' }>, lvl: number) {
    const avg = this.augNumAvg || e.amount;
    this.augNumAvg = avg * 0.97 + e.amount * 0.03;
    const boss = this.lastEnemies.get(e.enemy)?.tier === 'boss';
    if (!(e.crit || lvl || (!prefs.reduceFx && (boss || e.amount > avg * 3)))) return;
    this.floatDamage(px(e.x), py(e.y) - 14, e.amount, LOOK.damageColor[e.counter], e.crit, lvl, e.enemy);
  }

  /** Hits on the same spot within 0.2 s add up into one number; at most MAX_FLOATS on screen. */
  private floatDamage(x0: number, y0: number, amount: number, color: string, crit: boolean, skill = 0, enemy?: number) {
    const now = this.time.now;
    const { x, y } = this.clampToMap(x0, y0);
    const same = this.floats.find((f) => now - f.born < 300 && (enemy !== undefined && f.enemy === enemy ? true : Math.abs(f.x - x) < 24 && Math.abs(f.y - y) < 18));
    if (same) {
      same.total += amount;
      same.crit ||= crit;
      same.t.setText(same.crit ? `${fmtDmg(same.total)}!` : fmtDmg(same.total));
      if (crit) same.t.setFontSize(16);
      else if (skill > same.skill) {
        same.skill = skill;
        same.t.setFontSize(skill >= 3 ? 15 : 13);
        if (skill >= 3) {
          if (same.t instanceof Phaser.GameObjects.BitmapText) same.t.setTint(parseInt(ULTIMATE_COLOR.slice(1), 16));
          else same.t.setColor(ULTIMATE_COLOR);
        }
      }
      return;
    }
    if (this.floats.length >= (enemy !== undefined ? AUG_FLOATS : MAX_FLOATS)) return;
    let yy = y;
    for (let k = 0; k < 4 && this.floats.some((f) => Math.abs(f.t.x - x) < 30 && Math.abs(f.t.y - yy) < 13); k++) yy -= 13;
    // a bitmap font number (src/game/dmgfont.ts: no canvas redraw / texture upload per number); a canvas text only for
    // a char the font lacks
    const label = crit ? `${fmtDmg(amount)}!` : fmtDmg(amount);
    const size = crit ? 16 : skill >= 3 ? 15 : skill ? 13 : amount >= 100_000 ? 14 : 12;
    const col = crit ? '#ffd54f' : skill >= 3 ? ULTIMATE_COLOR : color;
    const t = (
      dmgFontHas(label)
        ? dmgText(this, x + (Math.random() - 0.5) * 6, yy, label, size, col)
        : this.add.text(x + (Math.random() - 0.5) * 6, yy, label, { fontSize: `${size}px`, color: col, fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5)
    ).setDepth(34);
    const f = { t, x, y, born: now, total: amount, crit, skill, enemy };
    this.floats.push(f);
    this.tweens.add({
      targets: t,
      y: yy - 22,
      alpha: 0,
      duration: enemy !== undefined ? 420 : 650,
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

  /**
   * The generals' name labels: the web's size at the map's scale, never under NAME_MIN_PX on the screen, the short
   * form of a long name (src/game/names.ts). 겹치면 숨김: in priority order, a label that would overlap one already
   * placed is hidden; the selected / hovered one gets a dark plate and is never hidden.
   */
  private placeNames(labels: { u: Unit; x: number; y: number; tier: number; pri: number }[], k: number, selId: number | undefined, hovId: number | undefined) {
    const placed: [number, number, number, number][] = [];
    const gap = 2 / k; // (2 screen px between labels)
    labels.sort((a, b) => a.pri - b.pri || a.u.id - b.u.id);
    for (const l of labels) {
      const def = getDef(l.u.def);
      let t = this.nameText.get(l.u.id);
      if (!t) {
        t = this.add.text(0, 0, '', { fontSize: `${NAME_FONT}px`, fontStyle: 'bold', stroke: '#000', strokeThickness: 4, resolution: textRes() }).setOrigin(0.5, 1);
        this.nameText.set(l.u.id, t);
      }
      // a merge keeps the unit (its id) but changes who it is: the label follows the current general
      const name = shortName(def.name);
      if (t.text !== name) t.setText(name);
      const nc = l.tier === 6 ? rainbowCss(this.time.now, (l.u.id % 7) / 7) : NAME_COLOR[l.tier];
      if (t.style.color !== nc) t.setColor(nc);
      // the selected one: a dark plate (the info card is about it); the hovered one only comes to the front, never
      // darker (a black plate under a dark-robed general read as the unit turning black). Styles change only when
      // they differ: every set* re-renders the label's texture
      const plate = l.u.id === selId;
      const front = plate || l.u.id === hovId;
      const look = plate ? 2 : front ? 1 : 0;
      if (t.getData('look') !== look) {
        t.setData('look', look);
        if (plate) t.setBackgroundColor('#000000b0').setPadding(3, 1, 3, 1);
        else t.setBackgroundColor('').setPadding(0);
        t.setDepth(front ? 40 : 11.5); // (over the corner marks)
      }
      if (PHONE_CAM) {
        // phones: 9-11 css px by the sprite's on-screen height, and never wider than ~1.2x the sprite (down to 8 px)
        const spr = PHONE_FILL * T * k;
        let fs = Math.max(PHONE_NAME_MIN, Math.min(PHONE_NAME_MAX, spr * 0.3));
        const wide = (t.width / NAME_FONT) * fs; // (css px at that size)
        const maxW = spr * 0.75 * 1.2;
        if (wide > maxW) fs = Math.max(8, (fs * maxW) / wide);
        t.setScale(fs / (NAME_FONT * k)).setPosition(l.x, l.y);
      } else t.setScale(Math.max(NAME_MIN_PX, NAME_WORLD_PX * k) / (NAME_FONT * k)).setPosition(l.x, l.y);
      const w = t.displayWidth;
      const h = t.displayHeight;
      const r: [number, number, number, number] = [l.x - w / 2 - gap, l.y - h - gap, l.x + w / 2 + gap, l.y + gap];
      const hit = prefs.nameMode === 'auto' && !front && placed.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1]);
      t.setVisible(!hit);
      if (!hit) placed.push(r);
    }
  }

  /** ★ / ★★ / ★★★ for soldier tiers, centered at x, from y down (the cell's top strip). */
  private starMark(id: number, x: number, y: number, tier: number, color: number) {
    let t = this.starText.get(id);
    if (!t) {
      t = this.add.text(0, 0, '', { fontSize: '7px', stroke: '#000', strokeThickness: 2, resolution: textRes() }).setOrigin(0.5, 0).setDepth(12);
      this.starText.set(id, t);
    }
    // (setColor redraws the text and uploads its texture even when the color is the same: only on a change)
    const col = hex(color);
    if (t.style.color !== col) t.setColor(col);
    t.setText('★'.repeat(tier + 1)).setPosition(x, y).setVisible(true);
  }

  private ovals(id: number, key = PX_OVAL, alpha = 0.8): [Phaser.GameObjects.Image, Phaser.GameObjects.Image] {
    let o = this.unitOvals.get(id);
    if (!o) {
      o = [
        this.add.image(0, 0, key).setTint(0x000000).setAlpha(0.35),
        this.add.image(0, 0, key).setAlpha(alpha),
      ];
      this.unitOvals.set(id, o);
    }
    return o;
  }

  /** A smooth white ellipse (the maps without the pixel oval, e.g. 4인): unit bases drawn as images, as the Graphics
   *  ellipses were (2026-12-11: two of those per unit, re-tessellated every frame, were a big part of a late 4인 frame). */
  private smoothOval(): string {
    const k = 'smoothoval';
    if (this.textures.exists(k)) return k;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 40;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(64, 20, 64, 20, 0, 0, Math.PI * 2);
    g.fill();
    this.textures.addCanvas(k, c)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
    return k;
  }

  /** Coins: all kills of a team within 0.5 s become one "+N" that fades fast. */
  private floatCoins(team: number, x0: number, y0: number, coins: number) {
    if (coins <= 0) return; // split rewards: most small enemies give 0, the clump's coins pop once
    const now = this.time.now;
    const cur = this.coinFloat[team];
    if (cur && cur.t.active && now - cur.born < 500) {
      cur.sum += coins;
      cur.t.setText(`+${cur.sum}`);
      return;
    }
    const { x, y } = this.clampToMap(x0, y0);
    const t = this.add
      .text(x, y, `+${coins}`, { fontSize: '11px', color: '#ffd54f', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(34);
    this.coinFloat[team] = { t, sum: coins, born: now };
    this.tweens.add({ targets: t, y: y - 14, alpha: 0, delay: 350, duration: 400, onComplete: () => t.destroy() });
  }

  /** Center units: team letter, and the lock countdown while they cannot leave. */
  private centerBadge(u: Unit, x: number, y: number) {
    const s = this.client.sim;
    const left = isLocked(s, u) ? Math.ceil(((u.lockUntil ?? 0) - s.tick) / BALANCE.ticksPerSecond) : 0;
    const label = `${MODE4 ? TEAM_NAMES[u.team].slice(0, 1) : u.team === 0 ? 'A' : 'B'}${left ? ` ${left}s` : ''}`;
    let t = this.badgeText.get(u.id);
    if (!t) {
      t = this.add.text(0, 0, '', { fontSize: '9px', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 0).setDepth(12);
      this.badgeText.set(u.id, t);
    }
    const col = left ? '#ffcc80' : MODE4 ? TEAM4[u.team].css : u.team === 0 ? '#ffe082' : '#81d4fa';
    if (t.style.color !== col) t.setColor(col); // (only on a change: setColor redraws the text)
    t.setText(label).setPosition(x, y);
    this.badgeSeen.add(u.id);
  }

  // ------------------------------------------------------------ frame

  /** Screen position and def of a unit (for effects). */
  /**
   * Where an enemy will be in `ms` (tiles), for aiming a projectile so it lands on it (fast 몽고군 would otherwise
   * be a tile past the arrow); undefined when it is gone or not moving.
   */
  private leadAt(id: number, ms: number) {
    const e = this.client.sim.enemies.find((o) => o.id === id);
    if (!e || e.stunTicks || this.client.paused) return undefined;
    const speed = Math.max(1, this.client.net ? this.client.net.speed : this.client.speed);
    let spd = enemySpeed(e);
    if (e.slowTicks > 0) spd *= 1 - e.slow;
    return enemyAhead(e, (spd * ms * speed) / (1000 / BALANCE.ticksPerSecond));
  }

  private unitFx(id: number) {
    const u = this.client.sim.units.find((o) => o.id === id);
    if (!u || u.cell < 0) return undefined;
    const p = this.unitScreenPos(u);
    const feet = p.y + T / 2 - FEET_UP; // (the sprite's baseline, as drawn)
    return { x: p.x, y: p.y, feet, body: feet - ((PHONE_CAM ? PHONE_FILL : UNIT_FILL) * T) / 2, def: getDef(u.def), left: this.facing.get(id)?.left ?? false };
  }

  /** 4-player map: the camera on my zone (its board, barracks and exit road), or the whole map (전체 보기). */
  private camView = '';
  private barLabels: Phaser.GameObjects.Text[] = [];
  private zoneKey = '';
  private zoneFrom = -1e9;
  private zoneTag?: Phaser.GameObjects.Text;

  /**
   * My zone: no lasting outline. At a game's start, a seat change and after a late join's catch-up, a soft glow over
   * my loop with a small "내 진영" label for ~3 s (fading); my barracks label always reads "… 병영 (나)".
   */
  private myZone(g: Phaser.GameObjects.Graphics, now: number) {
    const c = this.client;
    const mine = c.spectating ? -1 : c.team;
    const key = `${c.seed}|${mine}|${c.catchingUp ? 'catch' : 'live'}`;
    if (key !== this.zoneKey) {
      this.zoneKey = key;
      if (mine >= 0 && !c.catchingUp) this.zoneFrom = now;
      this.barLabels.forEach((lb, i) => lb.setText(tt`${TEAM_NAMES[ZONES[i]]} 병영${ZONES[i] === mine ? t(' (나)') : ''}`));
    }
    const k = (now - this.zoneFrom) / 3000;
    const a = k < 0 || k >= 1 || mine < 0 ? 0 : k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1;
    this.zoneTag?.setVisible(a > 0);
    if (!a) return;
    const box = MODEHEX ? this.camps()[0] : null;
    const x = box ? box.x : px(G.zoneOffsetX[mine]);
    const y = box ? box.y : py(G.zoneOffsetY?.[mine] ?? 0);
    const w = box ? box.w : (G.gridW + 2) * T;
    const h = box ? box.h : barY(mine) + T + 4 - y;
    const pulse = 0.85 + 0.15 * Math.sin(now / 160);
    for (let i = 0; i < 4; i++) {
      g.lineStyle(12 - i * 3, 0xffe28a, 0.16 * a * pulse * (i + 1));
      g.strokeRoundedRect(x - 6 + i * 2, y - 6 + i * 2, w + 12 - i * 4, h + 12 - i * 4, 14);
    }
    g.fillStyle(0xfff3c4, 0.16 * a);
    g.fillRoundedRect(x, y, w, h, 10);
    this.zoneTag ??= this.add
      .text(0, 0, t('내 진영'), { fontSize: '14px', fontStyle: 'bold', color: '#fff6d6', stroke: '#3a2205', strokeThickness: 4 })
      .setOrigin(0.5, 1)
      .setDepth(40);
    this.zoneTag.setPosition(Math.round(x + w / 2), Math.round(y + T * 0.75)).setAlpha(a); // on the top road, under the panels
  }
  private pan: { x: number; y: number; sx: number; sy: number; on: boolean } | null = null; // camera drag (4-player map)
  private heard = new WeakSet<Client>();
  private augFxGet() {
    if (!this.augFx) {
      this.augFx = new AugFx(this, px, py, T);
      this.augFx.castle = { x: px(G.castle.x), y: py(G.castle.y) };
    }
    this.augFx.bounds = MODESOLO && this.client.sim.ag ? this.myHalf() : undefined;
    return this.augFx;
  }
  private leakFlash = 0;
  private leakAt = 0; // 증강 개인: castle hits merge into one small number
  private leakSum = 0;
  private leakText?: Phaser.GameObjects.Text;
  private augFx?: AugFx; // 증강 개인 phase 1 shapes
  private genFx?: AugGenFx; // 증강 개인: the general's arrows (aug-genfx.ts)

  // ---- phones (onestore): the camera on my camp, edge to edge; one finger on empty ground looks anywhere on the map
  // (every direction, kept on the map; the view stays where it is left; 내 진영 brings it back)
  private pcam = { key: '', zoom: 1, uz: 1, cx: 0, cy: 0, tx: null as number | null, ty: 0, anchors: [] as { x: number; y: number }[], mine: 0 }; // uz: the player's zoom on top

  /** Each camp's frame (world px): its board with the roads around it and its barracks. */

  private flashN = 0; // white hit flashes drawn this frame
  private augCover?: Phaser.GameObjects.Graphics;
  private augCoverOn = false;
  /** 증강 개인 on a phone, playing alone: nothing of the other half is drawn (a cover above all effects, the whole right side
   *  far past the map's edge too). A PC shows the whole map as 개인 does (the other half dimmed: MapArtVs); with a
   *  partner the right half is their live game (drawPartner). */
  private augCoverDraw(on: boolean) {
    if (on === this.augCoverOn && this.augCover) return;
    this.augCoverOn = on;
    this.augCover ??= this.add.graphics().setDepth(980);
    this.augCover.clear();
    if (on) this.augCover.fillStyle(0x0a0604, 1).fillRect(this.soloRight(), -3000, 8000, 9000);
  }
  /** 증강 개인: my half of the map (world px): my block effects stay in it (the right half is the partner's / dimmed). */
  /** 증강 개인 together: the partner's game (null: alone, or not connected yet; never while watching someone). */
  private partner() {
    return MODESOLO && this.client.sim.ag && !this.client.spectating ? augPartner() : null;
  }
  private partnerE = new Map<number, Enemy>(); // the partner's enemies (copies, ids + PARTNER_ID)
  private partnerImg?: Phaser.GameObjects.Image;
  private partnerTag?: Phaser.GameObjects.Text;
  private partnerTagKey = '';
  /** 증강 개인 together: the partner's general and a line over their half (nick, round). Light: no arrows, hits, numbers
   *  or sounds of theirs - their enemies are drawn with mine (render), their castle bar with mine (update). */
  private drawPartner(pc: Client | undefined, now: number) {
    const ps = pc?.sim;
    const u = ps?.ag ? ps.units.find((o) => o.id === ps.ag!.unit) : undefined;
    if (!pc || !ps || !u) {
      this.partnerImg?.setVisible(false);
      this.partnerTag?.setVisible(false);
      return;
    }
    const key = spriteKey(getDef(u.def).key);
    if (this.textures.exists(key)) {
      if (!this.partnerImg || this.partnerImg.texture.key !== key) (this.partnerImg?.destroy(), (this.partnerImg = this.add.image(0, 0, key).setOrigin(0.5, 1)));
      const mt = this.metric.get(key) ?? this.oldBox(key);
      const k = ((PHONE_CAM ? PHONE_FILL : UNIT_FILL) * T) / mt.h;
      const q = unitPos(ps, u);
      const x = px(G.width - q.x);
      const y = py(q.y) + T / 2;
      // (mirrored: it faces left, toward its board)
      this.partnerImg.setVisible(true).setFlipX(true).setScale(k).setPosition(Math.round(x + mt.cx * k), Math.round(y)).setDepth(6 + y / 100000);
    }
    const nick = this.partner()?.nick ?? '';
    const tag = tt`${nick} · ${ps.round}라운드`;
    if (!this.partnerTag) this.partnerTag = this.add.text(0, 0, '', { fontSize: '15px', fontStyle: 'bold', color: '#cfe3ff', stroke: '#0b1420', strokeThickness: 4, resolution: textRes() }).setOrigin(0.5, 1).setDepth(44);
    if (tag !== this.partnerTagKey) (this.partnerTag.setText(tag), (this.partnerTagKey = tag));
    this.partnerTag.setVisible(true).setPosition(Math.round((this.soloRight() + px(G.width + 1.5)) / 2), Math.round(py(-0.2)));
    void now;
  }
  private myHalf() {
    return { x: -3000, y: -3000, w: 3000 + this.soloRight(), h: 9000 };
  }

  private camps(): { x: number; y: number; w: number; h: number }[] {
    const c = this.campsRaw();
    return c;
  }

  private campsRaw(): { x: number; y: number; w: number; h: number }[] {
    if (MODEHEX) {
      // 축성: the barracks block, the field from the flag down to the castle
      const x0 = px(G.hex!.slots[0].x) - 6;
      const y0 = py(G.hex!.flag.y - 0.2) - 86; // (the enemy camp's roofs over the flag: src/game/mapart-hex.ts)
      return [{ x: x0, y: y0, w: px(G.width + 0.3) - x0, h: py(G.castle.y) + CASTLE_HEX_BELOW - y0 }];
    }
    return ZONES.map((z) => {
      const ox = G.zoneOffsetX[z];
      if (MODE4) {
        const oy = G.zoneOffsetY?.[z] ?? 0;
        const left = ox < G.corridorX;
        const x0 = left ? ox - 1 : G.corridorX - 1;
        const x1 = left ? G.corridorX + 2 : ox + G.gridW + 3;
        const b4 = { x: px(x0), y: py(oy - 0.5), w: (x1 - x0) * T, h: barY(z) + T + 8 - py(oy - 0.5) };
        if (!PHONE_CAM || !G.castle) return b4;
        const cb4 = this.castleBox(0);
        // (phones: my zone's frame takes in the shared castle too)
        const cx0 = Math.min(b4.x, px(G.castle.x) - 1.9 * T);
        const cx1 = Math.max(b4.x + b4.w, px(G.castle.x) + 1.9 * T);
        const cy1 = Math.max(b4.y + b4.h, py(G.castle.y) + 1.3 * T);
        const cy0 = Math.min(b4.y, py(G.castle.y) - 2.2 * T);
        if (!cb4) return { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 };
        const u0 = Math.max(0, Math.min(cx0, cb4.x - 10)), v0 = Math.max(0, Math.min(cy0, cb4.y - 8));
        const u1 = Math.min(WORLD_W, Math.max(cx1, cb4.x + cb4.w + 10)), v1 = Math.min(WORLD_H, Math.max(cy1, cb4.y + cb4.h + 6));
        return { x: u0, y: v0, w: u1 - u0, h: v1 - v0 };
      }
      const y0 = MY - 12; // the top road, where the enemies come
      // (the ring: its left road at ox, the board ox+1 .. ox+gridW, its right road at ox+gridW+1 - both roads whole, a
      // little margin) - and on phones the zone's whole enemy road and its castle too (per map: 1인 / 2인 경쟁 on the
      // versus map, 2인 협동's shared castle), so nothing of mine is cut
      let x0 = px(ox) - 6;
      let x1 = x0 + (G.gridW + 2) * T + 12;
      let y1 = barY(z) + T + 16;
      let top = y0;
      if (PHONE_CAM) {
        // (portrait: tight - what must never be cut and nothing more, so the zoom crops only the forest / river margins:
        // the ring - both side roads, the board - and the barracks exactly, the lane, the castle's picture and HP bar)
        x0 = px(ox);
        x1 = x0 + (G.gridW + 2) * T;
        y1 = barY(z) + T + 4;
        // (1인 / 2인 경쟁: the zone's own road, spawn to castle; co-op roads run through shared ground - the castle only)
        const path = MODEVS || MODESOLO ? (G.paths[z] ?? G.paths[0]) : undefined;
        for (const q of path?.points ?? []) {
          x0 = Math.min(x0, px(q.x) - 0.5 * T);
          x1 = Math.max(x1, px(q.x) + 0.5 * T);
          top = Math.min(top, py(q.y) - 0.5 * T);
          y1 = Math.max(y1, py(q.y) + 0.5 * T);
        }
        const cb = this.castleBox(z);
        const cs = G.castles?.[z] ?? G.castle;
        if (cb) {
          x0 = Math.min(x0, cb.x - 2);
          x1 = Math.max(x1, cb.x + cb.w + 2);
          top = Math.min(top, cb.y - 2);
          y1 = Math.max(y1, cb.y + cb.h + 2);
        } else if (cs) {
          // (before the castle's art is drawn: its usual size)
          x0 = Math.min(x0, px(cs.x) - 1.9 * T);
          x1 = Math.max(x1, px(cs.x) + 1.9 * T);
          y1 = Math.max(y1, py(cs.y) + 1.3 * T);
        }
        x0 = Math.max(x0, 0);
        x1 = Math.min(x1, WORLD_W);
        top = Math.max(top, 0);
        y1 = Math.min(y1, WORLD_H);
      }
      return { x: x0, y: top, w: x1 - x0, h: y1 - top };
    });
  }

  /** A castle's picture together with its HP bar (world px), or null before the map art is drawn. */
  private castleBox(z: number): { x: number; y: number; w: number; h: number } | null {
    const vs = this.art instanceof MapArtVs;
    const i = vs ? (this.client.sim.castles ? z : 0) : 0;
    const cb = vs ? (this.art as MapArtVs).castleBounds(i) : this.art.castleBounds();
    if (!cb || cb.width < 2) return null;
    const barTop = (vs ? (this.art as MapArtVs).castleBarTop(i) : 'castleBarTop' in this.art ? this.art.castleBarTop() : null) ?? cb.top + 6;
    const x0 = Math.min(cb.left, cb.centerX - 67), x1 = Math.max(cb.right, cb.centerX + 67);
    const y0 = Math.min(cb.top, barTop - 6);
    return { x: x0, y: y0, w: x1 - x0, h: cb.bottom - y0 };
  }

  /**
   * The zoom by the screen's shape: my camp's height fills the screen (20:9, 19.5:9, 16:9: the top road, board and
   * barracks; tablets 4:3 - 16:10: down to the castle too), at least my camp's width fits, and the view never leaves
   * the map (no empty space). Each camp's view center (kept so the view stays on the map) is a snap point.
   */
  private boxDbg?: Phaser.GameObjects.Graphics;
  private framePhone(delta: number) {
    const c = this.client;
    const cam = this.cameras.main;
    // the camera covers the whole screen (the map full-bleed under the thin bar and the floating panel); my camp is
    // framed into the free area under the bar, inside the insets (src/game/res.ts PHONE_VIEW)
    const d = c.sim.duel;
    const duel = !d ? '' : d.phase === 'place' ? 'place' : 'fight';
    const sk = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--stage-k')) || this.stageScale || 1;
    const duelPad = duel ? Math.ceil(54 / sk) : 0; // (일기토: its banner sits under the top bar)
    // (portrait: the whole camp - both side roads - across the width with a small margin each side)
    const sw = STAGE_WIDTH - PHONE_VIEW.x - PHONE_VIEW.r - 2 * Math.ceil(2 / sk);
    const trayPad = duel === 'place' ? Math.ceil(84 / sk) : 0; // (placing: the tray of my generals over the bottom bar)
    const sh = CANVAS_H - PHONE_VIEW.y - duelPad - PHONE_VIEW.b - trayPad;
    const key = `${c.team}@${RES}@${STAGE_WIDTH}@${PHONE_VIEW.x},${PHONE_VIEW.y},${PHONE_VIEW.r},${PHONE_VIEW.b}@${MODE4}@${MODEVS}@${MODESOLO}@${MODEHEX}@${duel}@${!!this.castleBox(c.team)}`;
    if (key !== this.pcam.key) {
      this.pcam.key = key;
      // the viewport: right of the left column, under the top bar, to the screen's right edge (the map shows behind the
      // zoom buttons and a right notch); my camp is framed in the space left of them (sw, phoneOff)
      cam.setViewport(0, 0, Math.round(STAGE_WIDTH * RES), Math.round(CANVAS_H * RES));
      const camps = this.camps();
      const mine = Math.max(0, Math.min(camps.length - 1, c.team));
      // 일기토: placing - the arena and my camp (the generals are dragged from it); fighting - the arena
      // (portrait: 일기토 frames the arena alone - my generals come from the bottom sheet, step 5; back to my camp after)
      const box = duel ? this.duelBox(camps[mine], false) : camps[mine];
      const tablet = false; // (phones are portrait: my camp fills the width)
      const h = tablet ? WORLD_H - box.y : box.h;
      // portrait: my camp (or the arena) fills the width, the rest of the map a pan away
      let zoom = Math.min(sh / h, sw / box.w);
      // the whole viewport stays on the map (축성: the tall field whole, forest around it)
      if (!MODEHEX) zoom = Math.max(zoom, STAGE_WIDTH / WORLD_W); // (the map may end above the bottom: the land fill there)
      // units big enough to see: a cell at least MIN_TILE_CSS css px (the rest of the camp is a pan away)
      // (portrait: the whole camp across the width wins - ~37-47 css px a cell on 360-430 px wide phones; 축성 / 4인's
      // wider frames keep the minimum)
      if (MODEHEX) zoom = Math.max(zoom, MIN_TILE_CSS / (T * sk));
      this.pcam.zoom = zoom;
      const off = this.phoneOff(zoom, duelPad);
      // my camp in the middle of the free space, then the view kept on the map
      // (taller than the view at the minimum size: its bottom - the board and the barracks - stays whole, the top road
      // is a pan away)
      const vh = sh / zoom;
      // (portrait: my camp at the top of the free area - the upper part of the screen, the barracks under the board; a
      // camp taller than the view (축성's field): its top, the barracks block and the flag)
      const cy = (b: { y: number; h: number }) => (tablet ? b.y + (WORLD_H - b.y) / 2 : b.y + vh / 2);
      const cx = (b: { x: number; w: number }) => b.x + b.w / 2 + off.x; // (centred: nothing over the map at the sides)
      // (portrait: the camp's top just under the bar - and the duel banner -, whatever the screen's height)
      const top = (b: { y: number }) => b.y + CANVAS_H / zoom / 2 - (PHONE_VIEW.y + duelPad + 6) / zoom;
      // (a map shorter than the free area slides down until its bottom edge meets the bottom bar - its top forest is to
      // spare - so no empty band shows above the bar)
      // (portrait: my camp in the vertical middle of the free area between the bars - a map shorter than it has the
      // forest filler split above and below)
      // (the map's own middle; a camp taller than the view - never here, the zoom fits it - would keep its box)
      const mid = (b: { y: number; h: number }) => (b.h * zoom <= sh ? WORLD_H / 2 : b.y + b.h / 2) + off.y;
      this.pcam.anchors = camps.map((b) => this.phoneClamp(cx(b), MODEHEX ? cy(b) + off.y : mid(b), zoom));
      this.pcam.mine = mine;
      const a = duel ? this.phoneClamp(cx(box), top(box), zoom) : this.pcam.anchors[mine];
      this.pcam.cx = a.x;
      this.pcam.cy = a.y;
      this.pcam.tx = null;
      this.pcam.uz = 1; // (a new framing: the usual zoom)
    }
    // the snap after a drag: ease to the chosen camp
    if (this.pcam.tx !== null && !this.pan?.on) {
      const f = 1 - Math.exp(-delta / 90);
      this.pcam.cx += (this.pcam.tx - this.pcam.cx) * f;
      this.pcam.cy += (this.pcam.ty - this.pcam.cy) * f;
      if (Math.abs(this.pcam.tx - this.pcam.cx) < 0.5 && Math.abs(this.pcam.ty - this.pcam.cy) < 0.5) {
        this.pcam.cx = this.pcam.tx;
        this.pcam.cy = this.pcam.ty;
        this.pcam.tx = null;
      }
    }
    cam.setZoom(this.pcam.zoom * this.pcam.uz * RES);
    cam.centerOn(this.pcam.cx, this.pcam.cy);
    if (import.meta.env.DEV && (window as unknown as { __showBox?: boolean }).__showBox) {
      // dev: the frame the portrait camera fits (what is never cut)
      const bx = this.camps()[this.pcam.mine];
      this.boxDbg ??= this.add.graphics().setDepth(999);
      this.boxDbg.clear().lineStyle(2, 0xff00ff, 1).strokeRect(bx.x, bx.y, bx.w, bx.h);
    }
    this.showHomeBtn();
    // tests: where the phone camera looks (world px) and my camp's spot
    const ccb = this.castleBox(this.pcam.mine);
    const wv = cam.worldView;
    (window as unknown as { __castle: unknown }).__castle = ccb && { x0: ccb.x - wv.x, y0: ccb.y - wv.y, x1: ccb.x + ccb.w - wv.x, y1: ccb.y + ccb.h - wv.y, vw: wv.width, top: PHONE_VIEW.y / (this.pcam.zoom * this.pcam.uz), bottom: wv.height - PHONE_VIEW.b / (this.pcam.zoom * this.pcam.uz) };
    (window as unknown as { __cam: unknown }).__cam = { cx: Math.round(this.pcam.cx), cy: Math.round(this.pcam.cy), zoom: this.pcam.zoom, home: this.pcam.anchors[this.pcam.mine], world: [WORLD_W, WORLD_H], free: [Math.round(wv.y + PHONE_VIEW.y / (this.pcam.zoom * this.pcam.uz)), Math.round(wv.y + wv.height - PHONE_VIEW.b / (this.pcam.zoom * this.pcam.uz))], view: [Math.round(wv.x), Math.round(wv.width)] };
  }

  /** The camera center's offset (world px) from the target, so the target sits in the middle of the free area (under
   *  the top bar, inside the insets: PHONE_VIEW) rather than of the whole screen. */
  private phoneOff(z: number, topPad = 0) {
    return { x: (PHONE_VIEW.r - PHONE_VIEW.x) / 2 / z, y: (PHONE_VIEW.b - PHONE_VIEW.y - topPad) / 2 / z };
  }

  /** A camera center (world px) kept so the whole viewport stays on the map (wider than the map: its middle). */
  private phoneClamp(x: number, y: number, z: number) {
    const vw = STAGE_WIDTH / z;
    const vh = CANVAS_H / z;
    // 1인: the empty half is not part of the view (as far as the screen's width allows; a duel's arena is there)
    // (증강 개인 with a partner: their half is theirs to look at - a sideways drag on empty ground pans over to it)
    const ww = MODESOLO && !this.client.sim.duel && !this.partner() ? Math.min(WORLD_W, Math.max(vw, this.soloRight())) : WORLD_W;
    const padL = 0;
    // (portrait: a view taller than the map - the map's top never below the bar, nor scrolled all the way off)
    const topK = PHONE_CAM ? PHONE_VIEW.y / z : 0;
    // (portrait: the map centred between the bars is always allowed - its filler split above and below)
    const midY = WORLD_H / 2 + (PHONE_VIEW.b - PHONE_VIEW.y) / 2 / z;
    return {
      x: vw >= ww + padL ? (ww - padL) / 2 : Math.max(vw / 2 - padL, Math.min(ww - vw / 2, x)),
      y: vh >= WORLD_H ? (PHONE_CAM ? Math.max(Math.min(vh / 2 - topK, midY), Math.min(Math.max(WORLD_H + vh / 2 - topK - 4 * T, midY), y)) : WORLD_H / 2) : Math.max(vh / 2, Math.min(WORLD_H - vh / 2, y)),
    };
  }

  /** 1인: the right edge of my half (world px; the other half is empty, dimmed on phones). */
  private soloRight() {
    return px(G.zoneOffsetX[1] - 1.5);
  }

  /** 일기토 on a phone: the arena's frame (1인: the right half), with my camp too while placing (world px). */
  private duelBox(camp: { x: number; y: number; w: number; h: number }, place: boolean) {
    const d = this.client.sim.duel!;
    let a: { x: number; y: number; w: number; h: number };
    if (!d.a) a = this.camps()[1] ?? camp;
    else {
      const A = arenaFor(d.a);
      a = { x: px(A.x0) - T / 2, y: py(A.y0) - T / 2, w: (A.x1 - A.x0 + 1) * T, h: (A.y1 - A.y0 + 1) * T };
    }
    if (!place) return a;
    const x0 = Math.min(a.x, camp.x);
    const y0 = Math.min(a.y, camp.y);
    return { x: x0, y: y0, w: Math.max(a.x + a.w, camp.x + camp.w) - x0, h: Math.max(a.y + a.h, camp.y + camp.h) - y0 };
  }

  /** Look at (x, y) (the camera's center) during a drag or a pinch, the view kept on the map (zoomed out past the map's
   *  size: its middle on that axis). */
  private phoneLook(x: number, y: number) {
    const z = this.pcam.zoom * this.pcam.uz;
    const c = this.phoneClamp(x, y, z);
    this.pcam.cx = c.x;
    this.pcam.cy = c.y;
    this.cameras.main.centerOn(this.pcam.cx, this.pcam.cy);
  }

  /** The 내 진영 button: only while the view is away from my camp (more than ~half a tile). */
  private homeBtn?: HTMLButtonElement;
  private showHomeBtn() {
    const a = this.pcam.anchors[this.pcam.mine];
    // (portrait: the view panned away from my zone's fit - 내 진영 snaps back; phones never zoom)
    const away = PHONE_CAM && !!a && !this.client.sim.duel && this.pcam.tx === null && (Math.hypot(this.pcam.cx - a.x, this.pcam.cy - a.y) > T / 2 || Math.abs(this.pcam.uz - 1) > 0.01);
    if (!this.homeBtn) {
      if (!away) return;
      const b = document.createElement('button');
      b.className = 'wbtn homecam';
      b.textContent = t('내 진영');
      b.onclick = () => this.fitView();
      document.getElementById('hud')?.append(b);
      this.homeBtn = b;
      this.events.once('shutdown', () => ((this.homeBtn?.remove(), (this.homeBtn = undefined))));
    }
    const d = away ? '' : 'none';
    if (this.homeBtn.style.display !== d) this.homeBtn.style.display = d;
  }

  /** The castle was hit while it is off the screen (phones): the screen's edge flashes red. */
  private edgeEl?: HTMLDivElement;
  /** 증강 개인: the castle's hits within 0.6 s add up into one small number (and the castle flashes once per window). */
  private augLeak(x: number, y: number, dmg: number, now: number) {
    if (now - this.leakAt > 600 || !this.leakText?.active) {
      this.leakSum = 0;
      this.leakAt = now;
      this.leakText = this.add.text(x, y, '', { fontSize: '13px', color: '#ff8a7a', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(34);
      this.tweens.add({ targets: this.leakText, y: y - 18, alpha: 0, duration: 700, delay: 250, onComplete: () => this.leakText?.destroy() });
    }
    this.leakSum += dmg;
    this.leakText!.setText(`-${this.leakSum}`);
  }

  private castleHitOffscreen(x: number, y: number) {
    if (!PHONE_CAM || this.cameras.main.worldView.contains(x, y)) return;
    if (!this.edgeEl) {
      this.edgeEl = document.createElement('div');
      this.edgeEl.className = 'edgeflash';
      document.body.append(this.edgeEl);
      this.events.once('shutdown', () => ((this.edgeEl?.remove(), (this.edgeEl = undefined))));
    }
    const el = this.edgeEl;
    el.classList.remove('on');
    void el.offsetWidth; // (restart the animation)
    el.classList.add('on');
  }

  /** Past the map's edges (a zoomed-out view, a screen wider than the map): plain forest green, no play field (the
   *  4-player art has its own). */
  private outsideFill() {
    const cam = this.cameras.main;
    if (MODE4 || (MODEHEX && this.art.ready)) return void cam.setBackgroundColor('rgba(0,0,0,0)'); // (축성: its forest reaches past the map)
    // (the camera's own background - a clear, no geometry: a huge Rectangle shape here once showed up on a phone GPU as
    // an opaque square of this green over a barracks unit)
    cam.setBackgroundColor(0x1d3a18);
    // phones: under the map's bottom edge (a portrait view a little taller than the map) - forest
    if (!PHONE_CAM) return;
    const ground = this.children.list.find(
      (o): o is Phaser.GameObjects.Image => o instanceof Phaser.GameObjects.Image && o.x === 0 && o.y === 0 && o.originX === 0 && o.displayWidth >= WORLD_W * 0.9,
    );
    if (!ground) return;
    // (portrait: below the map's bottom edge - a strip when the map is shorter than the free area - forest: one
    // pre-rendered picture of patches cut from the map's own greenest forest, in staggered columns with random flips,
    // so no repeat shows)
    const src = ground.texture.getSourceImage() as CanvasImageSource;
    this.textures.remove('forestpatch'); // (per map: a new scene, maybe another map)
    const W0 = Math.ceil(WORLD_W), H0 = Math.ceil(WORLD_H);
    const map = document.createElement('canvas');
    map.width = W0;
    map.height = H0;
    const mc = map.getContext('2d', { willReadFrequently: true });
    if (!mc) return;
    mc.drawImage(src, 0, 0, W0, H0);
    const d = mc.getImageData(0, 0, W0, H0).data;
    // the candidate patches: 48 x 64 world px, green (no road, no water, no stone)
    const PW = 48, PH = 64;
    const cand: { x: number; y: number; s: number }[] = [];
    for (let y = 0; y + PH <= H0; y += 24)
      for (let x = 0; x + PW <= W0; x += 24) {
        let r = 0, g = 0, bl = 0, n = 0, bad = 0;
        for (let yy = y; yy < y + PH; yy += 4)
          for (let xx = x; xx < x + PW; xx += 4) {
            const i = (yy * W0 + xx) * 4;
            const R = d[i], G2 = d[i + 1], B = d[i + 2];
            r += R; g += G2; bl += B; n++;
            if (!(G2 > R + 4 && G2 > B + 4)) bad++; // (not green: a road, water, stone, a roof)
          }
        if (bad > n * 0.08) continue;
        cand.push({ x, y, s: (g - bl - Math.abs(r - g) * 0.5) / n });
      }
    cand.sort((p, q) => q.s - p.s);
    const pool: { x: number; y: number }[] = [];
    for (const c of cand) {
      if (pool.length >= 24) break;
      if (pool.every((q) => Math.abs(q.x - c.x) >= PW || Math.abs(q.y - c.y) >= PH)) pool.push(c);
    }
    if (!pool.length) return;
    const SW = W0 + 800, SH = 1200; // (world px: past the map's sides, deeper than any pan shows)
    const LAP = 20; // (world px: the forest starts this far over the map's bottom edge, faded in - no hard line)
    const ct = this.textures.createCanvas('forestpatch', SW, SH + LAP);
    if (!ct) return;
    const cx = ct.context;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    // (under it all: the patches' average green, so a gap between them never shows as a hole)
    let ar = 0, ag = 0, ab = 0, an = 0;
    for (const q of pool)
      for (let yy = q.y; yy < q.y + PH; yy += 4)
        for (let xx = q.x; xx < q.x + PW; xx += 4) {
          const i = (yy * W0 + xx) * 4;
          ar += d[i]; ag += d[i + 1]; ab += d[i + 2]; an++;
        }
    cx.fillStyle = `rgb(${Math.round(ar / an)},${Math.round(ag / an)},${Math.round(ab / an)})`;
    cx.fillRect(0, 0, SW, SH + LAP);
    // (then the patches edge to edge in staggered columns - their hard edges are all covered by the soft layer next)
    for (let x = -8; x < SW; x += PW - 8)
      for (let y = -Math.floor(rnd() * PH); y < SH + LAP; y += PH - 8) {
        const q = pool[Math.floor(rnd() * pool.length)];
        cx.save();
        if (rnd() < 0.5) (cx.translate(x + PW, y), cx.scale(-1, 1));
        else cx.translate(x, y);
        cx.drawImage(map, q.x, q.y, PW, PH, 0, 0, PW, PH);
        cx.restore();
      }
    // (only feathered patches, scattered thickly with random flips: their soft edges melt into each other - no grid, no
    // column edges, no repeat to see)
    const F = 14;
    const tmp = document.createElement('canvas');
    tmp.width = PW;
    tmp.height = PH;
    const tc = tmp.getContext('2d');
    if (!tc) return;
    const mask = tc.createImageData(PW, PH);
    for (let y = 0; y < PH; y++)
      for (let x = 0; x < PW; x++) {
        const e = Math.min(1, (x + 0.5) / F, (PW - x - 0.5) / F, (y + 0.5) / F, (PH - y - 0.5) / F);
        mask.data[(y * PW + x) * 4 + 3] = Math.round(255 * e * e * (3 - 2 * e)); // (smoothstep: no visible rim)
      }
    const mk = document.createElement('canvas');
    mk.width = PW;
    mk.height = PH;
    mk.getContext('2d')?.putImageData(mask, 0, 0);
    const n = Math.ceil(((SW * (SH + LAP)) / (PW * PH)) * 6);
    for (let i = 0; i < n; i++) {
      const q = pool[Math.floor(rnd() * pool.length)];
      tc.globalCompositeOperation = 'copy';
      tc.drawImage(map, q.x, q.y, PW, PH, 0, 0, PW, PH);
      tc.globalCompositeOperation = 'destination-in';
      tc.drawImage(mk, 0, 0);
      const x = Math.floor(rnd() * (SW + PW)) - PW, y = Math.floor(rnd() * (SH + LAP + PH)) - PH;
      cx.save();
      if (rnd() < 0.5) (cx.translate(x + PW, y), cx.scale(-1, 1));
      else cx.translate(x, y);
      cx.drawImage(tmp, 0, 0);
      cx.restore();
    }
    // (a little darker the deeper it goes - the map's bottom edge is shaded - and plain forest green at the end)
    cx.globalCompositeOperation = 'source-atop';
    const sh = cx.createLinearGradient(0, LAP, 0, SH + LAP);
    sh.addColorStop(0, 'rgba(0,0,0,0.12)');
    sh.addColorStop(0.5, 'rgba(0,0,0,0.3)');
    sh.addColorStop(1, 'rgba(29,58,24,1)');
    cx.fillStyle = sh;
    cx.fillRect(0, LAP, SW, SH);
    // (its top LAP px fade in over the map's own bottom edge)
    cx.globalCompositeOperation = 'destination-out'; // (destination-in would clear the rest of the canvas)
    const fade = cx.createLinearGradient(0, 0, 0, LAP);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = fade;
    cx.fillRect(0, 0, SW, LAP);
    cx.globalCompositeOperation = 'source-over';
    ct.refresh();
    this.add.image(-400, WORLD_H - LAP, 'forestpatch').setOrigin(0, 0).setDepth(ground.depth + 0.01);
    // (and above its top edge - the map centred between the bars: the same forest, flipped, faded into the top edge)
    this.add.image(-400, -SH, 'forestpatch').setOrigin(0, 0).setFlipY(true).setDepth(ground.depth + 0.01);
    // (deeper still: plain forest green - the camera's background)
  }

  frameCamera() {
    if (MODEHEX) {
      // 축성: the tall field and its barracks fill the room between the HUD's top bar and bottom panels
      if (this.pcam.key) ((this.pcam.key = ''), (this.camView = ''), this.cameras.main.setViewport(0, 0, this.scale.width, this.scale.height));
      const key = `hex@${RES}`;
      if (key === this.camView) return;
      this.camView = key;
      const cam = this.cameras.main;
      cam.removeBounds();
      const box = this.camps()[0];
      const room = { x: 150, y: 46, w: 900, h: 600 };
      const zoom = Math.min(room.w / box.w, room.h / box.h);
      cam.setZoom(zoom * RES);
      this.baseZoom = zoom * RES;
      cam.centerOn(box.x + box.w / 2 + (CANVAS_W / 2 - (room.x + room.w / 2)) / zoom, box.y + box.h / 2 + (CANVAS_H / 2 - (room.y + room.h / 2)) / zoom);
      return;
    }
    if (!MODE4) {
      // (back from the phone camera, e.g. a phone turned upright: the plain 2-player view)
      if (this.pcam.key) {
        this.pcam.key = '';
        this.cameras.main.setViewport(0, 0, this.scale.width, this.scale.height).setZoom(RES).centerOn(CANVAS_W / 2, CANVAS_H / 2);
      }
      this.baseZoom = RES;
      return;
    }
    if (this.pcam.key) ((this.pcam.key = ''), (this.camView = ''), this.cameras.main.setViewport(0, 0, this.scale.width, this.scale.height));
    const c = this.client;
    const all = c.view4All || !!c.sim.duel; // (일기토: the arena in the middle, everyone's generals)
    const key = `${all ? 'all' : c.team}@${RES}`;
    if (key === this.camView) return;
    this.camView = key;
    const cam = this.cameras.main;
    cam.removeBounds();
    let box: { x: number; y: number; w: number; h: number };
    // 전체 보기: the map itself (zones, gate houses at the lanes' ends, the castle), without the water around it
    if (all) box = { x: px(-2.6), y: py(-1.3), w: (G.width + 5.2) * T, h: (G.height + 2.9) * T };
    else {
      const z = c.team;
      const ox = G.zoneOffsetX[z];
      const oy = G.zoneOffsetY?.[z] ?? 0;
      const left = ox < G.corridorX;
      const x0 = left ? ox - 1 : G.corridorX - 1;
      const x1 = left ? G.corridorX + 2 : ox + G.gridW + 3;
      box = { x: px(x0), y: py(oy - 0.5), w: (x1 - x0) * T, h: barY(z) + T + 8 - py(oy - 0.5) };
    }
    // fit into the space the 2-player map uses on the canvas (the HUD panels sit around it); 전체 보기 takes all of
    // the free space: under the top bar, left of the right-hand panels (236 wide), above the bottom-left unit card
    const room = all ? { x: 8, y: 44, w: 940, h: 440 } : { x: MX, y: MY, w: GEO.width * T, h: BAR_Y + T - MY };
    const zoom = Math.min(room.w / box.w, room.h / box.h);
    cam.setZoom(zoom * RES);
    this.baseZoom = zoom * RES;
    cam.centerOn(box.x + box.w / 2 + (CANVAS_W / 2 - (room.x + room.w / 2)) / zoom, box.y + box.h / 2 + (CANVAS_H / 2 - (room.y + room.h / 2)) / zoom);
  }

  /** The soft dark ellipse under the enemies' feet (baked once). */
  private shadowTex(): string {
    if (this.textures.exists(SHADOW)) return SHADOW;
    const c = this.textures.createCanvas(SHADOW, 64, 24)!;
    const ctx = c.getContext();
    ctx.translate(32, 12);
    ctx.scale(1, 12 / 32);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.7)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    c.refresh();
    return SHADOW;
  }

  /** A footstep dust puff allowed now (at most DUST_PER_S a second over the whole field), and only when it exists. */
  private dust(now: number): boolean {
    if (prefs.reduceFx || !this.vfx.hasSheet('dust_step')) return false;
    this.dustBudget = Math.min(DUST_PER_S, this.dustBudget + ((now - this.dustAt) / 1000) * DUST_PER_S);
    this.dustAt = now;
    if (this.dustBudget < 1) return false;
    this.dustBudget--;
    return true;
  }

  /** The enemy frames that are loaded: the main atlas and, once in, the 백귀야행 one. */
  private enemyAtlas = {
    has: (f: string) => this.textures.get(ENEMY_ATLAS).has(f) || (this.textures.exists(YOKAI_ATLAS) && this.textures.get(YOKAI_ATLAS).has(f)),
  };
  private yokaiLoading = false;
  /** From round YOKAI_FROM on (also when joining a game there): the 백귀야행 atlas in the background, once. */
  private loadYokai() {
    if (this.yokaiLoading || this.client.sim.round < YOKAI_FROM || this.textures.exists(YOKAI_ATLAS)) return;
    const img = Object.entries(YOKAI_URLS).find(([p]) => p.endsWith('.webp'))?.[1];
    const json = Object.entries(YOKAI_URLS).find(([p]) => p.endsWith('.json'))?.[1];
    if (!img || !json) return;
    this.yokaiLoading = true;
    this.load.atlas(YOKAI_ATLAS, img, json);
    this.load.once('complete', () => (this.yokaiLoading = false));
    this.load.start();
  }

  update(_time: number, delta: number) {
    this.sweepTick();
    this.flushLater();
    this.flashN = 0;
    this.loadYokai();
    this.westLater();
    // auto quality, every mode (aug-quality.ts): a step change at a touch screen's resolution cap refits the stage
    if (augQualityFrame(delta)) window.dispatchEvent(new Event('resize'));
    if (this.client.sim.ag) this.augFxGet(); // (built when the mode starts: its sheets load before the first effect)
    this.augFx?.draw(this.time.now, this.client.sim.tick);
    // 증강 개인: allies and placed things (귀순 soldiers, the tamed boss, trap plates, planted arrows) where the sim has them
    const agz = this.client.sim.ag;
    if (agz && this.augFx) {
      const sk = spriteKey('s:sword:1');
      const lk = this.textures.exists(mythKey('lubu')) ? mythKey('lubu') : spriteKey('g:여포'); // (인중여포: his 신화 sprite)
      // ...and his dash trail: the same red-horse afterimages as his 개인전 charge, a few at a time (none: 이펙트 줄이기)
      const lz = agz.zn.find((z) => z.k === 'lubu');
      if (lz && !prefs.reduceFx && this.time.now >= this.lubuTrailAt) {
        this.lubuTrailAt = this.time.now + 130;
        this.vfx.fx('lubu', px(lz.x), py(lz.y) - 4, { dur: 360, s0: 0.42, s1: 0.5, a0: 0.45 });
      }
      this.augFx.allies(agz.zn, this.client.sim.tick, this.time.now, {
        lubu: this.textures.exists(lk) ? { key: lk, h: this.metric.get(lk)?.h ?? 104 } : undefined,
        soldier: this.textures.exists(sk) ? { key: sk, h: this.metric.get(sk)?.h ?? 104 } : undefined,
        tame: (x, y) => this.tameLook(x, y),
      });
    }
    // a game of the other mode started (a room's 4인용 / 2인용): switch the map and rebuild the scene
    if ((this.client.mode === 4) !== MODE4 || (this.client.mode === 'vs') !== MODEVS || (this.client.mode === 'solo') !== MODESOLO || (this.client.mode === 'hex') !== MODEHEX) {
      setMapMode(this.client.mode);
      this.scene.restart();
      return;
    }
    if (this.client.teamViewSeq !== this.teamSeq) {
      this.teamSeq = this.client.teamViewSeq;
      this.fitTeam();
    }
    // phones: no zoom buttons, only the small fit icon while the view is zoomed (pinch in / out)
    this.zoomCtl?.classList.toggle('zoomed', PHONE_CAM && Math.abs(this.pcam.uz - 1) > 0.01);
    if (PHONE_CAM) this.framePhone(delta);
    else this.frameCamera();
    this.alpha = this.client.alpha();
    this.art.update(this.time.now, this.client.sim.castleHp, this.client.sim.faction);
    if (this.art instanceof MapArtVs) {
      // 2인 경쟁: each player's castle and its HP bar
      const pt = this.partner();
      const hp = this.client.sim.castles ?? (MODESOLO ? (pt ? [this.client.sim.castleHp, pt.client.sim.castleHp] : [this.client.sim.castleHp]) : []);
      this.art.updateVs(this.time.now, hp);
      if (MODESOLO) (this.art.dimOther(!pt), this.castleBars[1]?.setVisible(!!pt)); // (증강 개인 together: the right half is live)
      hp.forEach((v, i) => {
        const bar = (this.castleBars[i] ??= new CastleBar(this, BALANCE.castle.hp));
        const cb = (this.art as MapArtVs).castleBounds(i);
        bar.update(this.time.now, delta, v, cb ? cb.centerX : px(G.castles?.[i]?.x ?? 0), (this.art as MapArtVs).castleBarTop(i) ?? (cb ? cb.top + 6 : 0));
      });
    } else {
    // castle HP bar over the gate (src/game/castlebar.ts)
    this.castleBar ??= new CastleBar(this, BALANCE.castle.hp);
    const cb = this.art.castleBounds();
    this.castleBar.update(this.time.now, delta, this.client.sim.castleHp, cb ? cb.centerX : px(G.castle.x), ('castleBarTop' in this.art ? this.art.castleBarTop() : null) ?? (cb ? cb.top + 6 : py(G.castle.y - 0.5) - 20));
    }
    this.render();
    this.sounds.update(document.body.classList.contains('in-lobby'));
    this.wukongFx(this.time.now);
    this.wfx.update(this.time.now);
    if (this.time.now >= this.hitStopUntil) this.vfx.update(this.time.now); // hit-stop: effects hold for a moment
    this.skillFx.ambient(this.time.now, this.client.sim, (id) => this.unitFx(id));
  }

  private stageScale = 1; // screen px per stage px (the whole stage is scaled to the window)
  private stageScaleAt = -1e9;
  private render() {
    const c = this.client;
    // (a layout read: twice a second, not every frame; it changes only when the window does)
    if (this.time.now - this.stageScaleAt > 500) {
      this.stageScaleAt = this.time.now;
      this.stageScale = this.game.canvas.getBoundingClientRect().width / STAGE_WIDTH || 1;
    }
    const s = c.sim;
    const g = this.g;
    const now = this.time.now;
    g.clear();
    this.over.clear();
    this.stG.begin();
    this.stM.begin();
    this.stO.begin();

    const sel = c.selected !== null ? s.units.find((u) => u.id === c.selected) : undefined;
    if (c.selected !== null && !sel) c.selected = null;
    const dragging = this.press?.dragging ? s.units.find((u) => u.id === this.press!.unit) : undefined;
    const focus = dragging ?? sel;

    // valid cells for the selected / dragged unit
    if (focus && focus.team === c.team) {
      const def = getDef(focus.def);
      for (let cell = 0; cell < G.cellCount; cell++) {
        const p = cellPos(G, focus.team, cell);
        // (축성: a wall, the flag's / castle's hex or an enemy there: not now; a unit there swaps)
        const ok = canStandOn(def, cell) && (!MODEHEX || !!unitAtCell(s, focus.team, cell) || !hexBusy(s, cell));
        g.fillStyle(ok ? 0x81c784 : 0xe57373, this.lastTouch ? 0.26 : 0.14); // (a phone: tap the general, then a lit tile)
        cellMark(g, px(p.x), py(p.y), 1);
      }
      // every barracks slot takes any general (a taken one swaps)
      for (let k = 0; k < BALANCE.team.barracksSlots; k++) {
        if (focus.slot === k) continue;
        g.fillStyle(0x81c784, this.lastTouch ? 0.26 : 0.14);
        g.fillRect(slotXY(focus.team, k).x + 1, slotXY(focus.team, k).y + 1, T - 2, T - 2);
      }
      const full = !MODE4 && !isCenterCell(focus.cell) && centerCount(s, focus.team) >= BALANCE.center.maxUnitsPerTeam;
      for (const p of G.centerCells) {
        g.fillStyle(full ? 0xe57373 : 0x81c784, this.lastTouch ? 0.26 : 0.14);
        g.fillRect(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, T - 2);
      }
    }
    this.myZone(g, now);
    if (MODEHEX) this.drawWalls(now);
    this.drawDuel(g, now);

    // the drop target under the pointer while dragging: a bright frame on that cell / barracks slot
    if (dragging) {
      const ptr = this.input.activePointer;
      const sp = this.spotNear(ptr.worldX, ptr.worldY - this.lift(), this.lastTouch);
      (window as unknown as { __dragSpot: unknown }).__dragSpot = sp; // tests: the highlighted drop tile
      if (sp && (sp.zone === c.team || sp.zone === CENTER_ZONE)) {
        const p = sp.zone === CENTER_ZONE ? G.centerCells[sp.cell] : sp.cell >= 0 ? cellPos(G, sp.zone, sp.cell) : null;
        const [x0, y0] = p ? [px(p.x - 0.5), py(p.y - 0.5)] : [slotXY(sp.zone, sp.slot).x, slotXY(sp.zone, sp.slot).y];
        const ok = sp.cell < 0 || sp.zone === CENTER_ZONE || (canStandOn(getDef(dragging.def), sp.cell) && (!MODEHEX || !!unitAtCell(s, c.team, sp.cell) || !hexBusy(s, sp.cell)));
        g.fillStyle(ok ? 0xfff176 : 0xe57373, 0.28);
        g.lineStyle(3, ok ? 0xfff176 : 0xe57373, 0.95);
        if (p) cellMark(g, x0 + T / 2, y0 + T / 2, 1, 3);
        else {
          g.fillRect(x0 + 1, y0 + 1, T - 2, T - 2);
          g.strokeRect(x0 + 2, y0 + 2, T - 4, T - 4);
        }
      }
    }

    // 합성 by box: the box being drawn
    if (this.box?.on) {
      const b = this.box;
      g.fillStyle(0x9ccc65, 0.12);
      g.lineStyle(2, 0x9ccc65, 0.95);
      g.fillRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
      g.strokeRect(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1), Math.abs(b.x1 - b.x0), Math.abs(b.y1 - b.y0));
    }

    // units: each one fits inside its own cell (sprite, tier base, marks, glow, particles)
    // valid merge partners of the selected unit (lossless ones = same tier, brighter)
    const partners = new Set(sel ? mergeCandidates(s, sel).map((o) => o.id) : []);
    const lossless = new Set(sel ? mergeTwins(s, sel).map((o) => o.id) : []);
    const pulse = 0.5 + 0.5 * Math.sin(now / 150);
    const slow = 0.5 + 0.5 * Math.sin(now / 420);
    const boss = bossAhead(s, 3); // my units that counter a boss within 3 rounds (or the live one) get a red-gold frame
    // 합성 by hand: the units that can be picked now, the picked ones (checkmark); the rest dim
    const mergeOn = !!c.mergePick;
    const pickable = mergeOn ? mergePickableNow(c) : new Set<number>();
    const picked = new Set(c.mergePick ?? []);
    // the name labels (placed after every unit) and the general under the pointer
    // screen (CSS) px per world px: the camera's zoom is in canvas px, which is RES times finer than the stage
    const screenK = this.cameras.main.zoom * this.stageScale * (STAGE_WIDTH / this.game.canvas.width);
    const labels: { u: Unit; x: number; y: number; tier: number; pri: number }[] = [];
    const fill = PHONE_CAM ? PHONE_FILL : UNIT_FILL;
    const feetUp = FEET_UP;
    const pointer = this.input.activePointer;
    const hoverSpot = !this.lastTouch && !dragging ? this.spotAt(pointer.worldX, pointer.worldY) : null;
    const hovered = hoverSpot ? this.unitAtSpot(hoverSpot)?.id : undefined;
    const seenU = new Set<number>();
    const marks = this.marks;
    marks.clear();
    // my commands on their way to the room (instant feedback, ~one round trip until they run): the unit dims (sell:
    // fades red), a move shows a pulsing placeholder on the target cell
    const waiting = new Map<number, 'move' | 'sell' | 'merge'>();
    for (const { cmd } of c.pendingCmds) {
      if (cmd.t === 'place' || cmd.t === 'store') waiting.set(cmd.unit, 'move');
      else if (cmd.t === 'sell') waiting.set(cmd.unit, 'sell');
      else if (cmd.t === 'merge') waiting.set(cmd.unit, 'merge');
      if (cmd.t === 'place') {
        const pos = cellPos(G, isCenterCell(cmd.cell) ? CENTER_ZONE : c.team, cmd.cell);
        const a = 0.45 + 0.4 * Math.sin(now / 90);
        marks.fillStyle(0xffe082, 0.18);
        marks.lineStyle(2, 0xffe082, a);
        cellMark(marks, px(pos.x), py(pos.y), 3, 2);
      }
    }
    for (const u of s.units) {
      const def = getDef(u.def);
      let { x, y } = this.unitScreenPos(u);
      const isDrag = u === dragging;
      if (isDrag) {
        const ptr = this.input.activePointer;
        x = ptr.worldX;
        // a finger: the general is drawn above it (not hidden under the finger); it lands where it is drawn (lift)
        y = ptr.worldY - this.lift();
      }
      if (u === sel && u.cell >= 0) {
        const r = (s.ag ? augRange(s) : unitRangeOf(c.sim, u, def)) * T; // (오호대장군: 마초 longer; 증강 개인: 황충's)
        g.lineStyle(1, 0xffffff, 0.5);
        g.fillStyle(0xffffff, 0.06);
        g.fillCircle(x, y, r);
        g.strokeCircle(x, y, r);
      }
      const tier = u.myth ? 6 : def.tier; // (신화: the view's own grade)
      // (2인 / 4인 일기토: a general not in it standing under the arena: faint, no label or flag; the arena reads)
      const ar = s.duel?.a && !duelFighter(s, u.id) && !placedAt(s, u.id) ? arenaFor(s.duel.a) : undefined;
      const under = !!ar && u.cell >= 0 && x > px(ar.x0) && x < px(ar.x1) && y > py(ar.y0) && y < py(ar.y1);
      const box = fill * T; // footprint, always inside the cell
      const pad = tier >= 2 ? GLOW_PAD : 0; // room for the glow inside the footprint
      const left = x - T / 2 + 1;
      const top = y - T / 2 + 1;
      const feet = y + box / 2 - feetUp; // common baseline for every unit (the ground oval)
      const tc = u.myth ? rainbowHex(now, (u.id % 7) / 7) : TIER_COLOR[tier];
      const gr = isDrag ? this.over : g;
      // tier base: hard-edged pixel oval under the feet, shadow offset to the bottom-right
      const ow = Math.round(box * 0.72);
      const oh = Math.max(5, Math.round(box * 0.2));
      if (this.textures.exists(PX_OVAL)) {
        const [shadow, base] = this.ovals(u.id);
        shadow.setPosition(Math.round(x) + 3, Math.round(feet) + 2).setDisplaySize(ow, oh).setDepth(isDrag ? 30 : 1);
        base.setPosition(Math.round(x), Math.round(feet)).setDisplaySize(ow, oh).setTint(tc).setDepth(isDrag ? 30 : 2);
      } else {
        // (the same look as the Graphics ellipses it replaces: shadow 1 px down-right at 0.35, the base at 0.7)
        const [shadow, base] = this.ovals(u.id, this.smoothOval(), 0.7);
        shadow.setPosition(x + 1, feet + 1).setDisplaySize(ow, oh).setDepth(isDrag ? 30 : 1);
        base.setPosition(x, feet).setDisplaySize(ow, oh).setTint(tc).setDepth(isDrag ? 30 : 2);
      }
      // highlights: merge-ready (3 identical) pulses softly, selection / same-kind outline
      if (!isDrag && u.team === c.team && mergeTwins(s, u).length >= BALANCE.merge.count) {
        this.frame(x, y, 2, 2, 6, 0xfff59d, 0.25 + 0.45 * slow);
      }
      if (!isDrag && boss && u.team === c.team) {
        const m = counterMultiplier(def.category, boss.category, true);
        if (m > 1) {
          this.frame(x, y, m >= 2 ? 3 : 2, m >= 2 ? 0 : 1, 7, 0xff7043, (m >= 2 ? 0.55 : 0.3) + 0.4 * slow);
        }
      }
      if (mergeOn && (picked.has(u.id) || pickable.has(u.id))) {
        const on = picked.has(u.id);
        this.frame(x, y, on ? 3 : 2, on ? 0 : 1, 6, on ? 0x69f0ae : 0xfff59d, on ? 1 : 0.35 + 0.4 * pulse);
        if (on) {
          // a checkmark badge in the category icon's corner (the icon and the weapon badge make way for it)
          const bx = left + T - 2 - 7;
          const by = top + 7;
          this.over.fillStyle(0x1b8a4b, 1).fillCircle(bx, by, 7);
          this.over.lineStyle(1.5, 0xffffff, 1).strokeCircle(bx, by, 7);
          this.over.lineStyle(2.2, 0xffffff, 1).beginPath().moveTo(bx - 3.5, by).lineTo(bx - 0.8, by + 2.8).lineTo(bx + 4, by - 2.8).strokePath();
        }
      }
      if (u === sel || partners.has(u.id)) {
        const strong = u === sel || lossless.has(u.id);
        this.frame(x, y, 2, 1, 6, strong ? 0xffffff : 0xffcc80, u === sel ? 1 : (strong ? 0.45 : 0.25) + 0.45 * pulse);
      } else if (u.id === hovered && !mergeOn) {
        // hover (a mouse): a light outline only. Never darker (dimming is the 합성 select mode's alone)
        this.frame(x, y, 2, 1, 6, 0xfff3c4, 0.75);
      }
      if (isCenterCell(u.cell)) {
        this.centerBadge(u, x, y + T / 2 - 12);
        // 4-player map: a unit on a shared cell shows its owner's color around the cell
        if (MODE4) {
          marks.lineStyle(2, TEAM4[u.team].hex, 0.95);
          marks.strokeRect(x - T / 2 + 2, y - T / 2 + 2, T - 4, T - 4);
        }
      }
      seenU.add(u.id);
      // 일기토 item (placeholder look): a small diamond in its grade's color at the cell's top-right
      if (u.item && ITEM_BY_ID[u.item]) {
        const gx = x + T / 2 - 9;
        const gy = y - T / 2 + 9;
        marks.fillStyle(ITEM_GRADE_HEX[ITEM_BY_ID[u.item].grade], 1).lineStyle(1.5, 0x2a1a08, 1);
        marks.beginPath().moveTo(gx, gy - 6).lineTo(gx + 5, gy).lineTo(gx, gy + 6).lineTo(gx - 5, gy).closePath().fillPath().strokePath();
      }
      const sprite = this.hasSprite.has(def.key) && this.textures.exists(spriteKey(def.key)); // (a sprite still loading: the token)
      if (sprite) {
        let img = this.unitSprite.get(u.id);
        const mk = u.myth && def.skill && this.textures.exists(mythKey(def.skill)) ? mythKey(def.skill) : spriteKey(def.key);
        // 증강 개인: the general's shooting frames (its field sprite between volleys)
        const anim = s.ag?.unit === u.id && GENERAL_INFO[def.name] ? this.augShoot.frame(GENERAL_INFO[def.name].id, now) : undefined;
        if (anim && !this.metric.has(anim)) this.metric.set(anim, this.metric.get(mk));
        // (no FX support - a canvas renderer - no glow: the tier's ground oval says the grade. Phones: the camera covers
        // the whole screen, so the glow draws; under an offset viewport its FX pass drew these sprites invisible)
        const glowCol = u.myth ? 0xfff4d0 : tc;
        const glow = (im: Phaser.GameObjects.Image) => GLOW_STRENGTH[tier] && augQ.level < 2 && im.preFX && im.preFX.addGlow(glowCol, GLOW_STRENGTH[tier], 0, false, 0.1, GLOW_PAD);
        // the field sprite's glow baked into its own texture once (2026-12-11: a live glow is an extra render pass per
        // sprite - ~150 of them late in a 4인 game cost a third of the frame); the shooting frames keep the live one
        const noGlow = augQ.level >= 2; // (a slow device / 저사양 모드: no glow - the tier's ground oval still says the grade)
        const fk = GLOW_STRENGTH[tier] && !noGlow && this.renderer.type === Phaser.WEBGL ? this.glowBaked(mk, glowCol, GLOW_STRENGTH[tier]) : mk;
        // (field sprite <-> shooting frames: the glow laid again on each)
        const swap = (key: string) => (img!.setTexture(key), img!.preFX?.clear(), key === fk ? this.glowOrigin(img!, fk) : (img!.setOrigin(0.5, 1), glow(img!)));
        if (img && anim && img.texture.key !== anim) swap(anim);
        else if (img && img.texture.key.startsWith('shoot_') && s.ag?.unit === u.id) swap(fk);
        if (!img || (!anim && img.texture.key !== fk)) {
          img?.destroy();
          img = this.add.image(0, 0, fk);
          this.glowOrigin(img, fk);
          if (fk === mk) glow(img);
          this.unitSprite.set(u.id, img);
        }
        // 신화: its aura (sa-fx my_aura, a soft prismatic ring and rising light) every so often at its feet
        if (u.myth && !prefs.reduceFx && this.vfx.hasSheet('my_aura') && now >= (this.mythAura.get(u.id) ?? 0)) {
          this.mythAura.set(u.id, now + 1400);
          this.vfx.sheet('my_aura', Math.round(x), Math.round(feet), { depth: 5, scale: 0.9 });
        }
        // every character (head -> feet; riders: rider + horse) is `fill` of the cell high, one scale in x and y;
        // weapons, capes and tails may stick out of the cell rather than the figure shrinking (SPRITE_METRICS.h)
        const mt = this.metric.get(img.texture.key) ?? this.oldBox(img.texture.key);
        const k = (fill * T) / mt.h; // mt.h: the character's height in sprite px (art/units/build_gpt_sprites.py)
        const p = anim ? 1 : this.pulse(u.id, now); // (the shooting frames are the attack: no pulse)
        // anchor: the feet (sprite bottom, the pulse grows from there) under the old box's center
        // facing: a flipped sprite mirrors the drawing, so the anchor offset flips with it (ring, marks, name stay)
        const left = this.facing.get(u.id)?.left ?? false;
        const ox = mt.cx * k * (left ? -1 : 1);
        // lower rows in front: hats and blades of the row below overlap the row above
        // 증강 개인: the general breathes between volleys (eased into / out of its shooting frames)
        const br = s.ag?.unit === u.id && !isDrag ? this.augShoot.breath(now, !!anim) : undefined;
        img.setFlipX(left).setScale(k * p, k * p * (br?.sy ?? 1)).setPosition(Math.round(x - ox * p), Math.round(y + T / 2 - feetUp) + (br?.dy ?? 0)).setDepth(isDrag ? 31 : 6 + y / 100000);
        if (u.sealTicks) {
          // 여의봉: cannot attack: three little stars circling over the head
          const hy = y + T / 2 - feetUp - fill * T - 2;
          this.over.lineStyle(1.5, 0x5a3a10, 0.9).strokeEllipse(x, hy, 18, 6);
          for (let i = 0; i < 3; i++) {
            const a = now / 220 + (i * Math.PI * 2) / 3;
            this.over.fillStyle(0xffe066, 1).fillCircle(x + Math.cos(a) * 9, hy + Math.sin(a) * 3, 2.2);
          }
        }
        const wait = waiting.get(u.id);
        img.setAlpha(under ? 0.12 : wait ? 0.45 + 0.2 * Math.sin(now / 90) : mergeOn && !pickable.has(u.id) && !picked.has(u.id) ? 0.3 : 1);
        if (wait === 'sell') img.setTint(0xff8a80);
        else if (wait === 'merge') img.setTint(0xfff59d);
        else img.clearTint();
        this.unitText.get(u.id)?.destroy();
        this.unitText.delete(u.id);
      } else {
        // generals without art yet: a small token in the footprint
        this.unitSprite.get(u.id)?.destroy();
        this.unitSprite.delete(u.id);
        const rad = (box - 2 * pad) * 0.34;
        const cy = feet - rad - 1;
        if (tier >= 2) {
          for (let i = 3; i >= 1; i--) {
            gr.fillStyle(tc, 0.08 * i);
            gr.fillCircle(x, cy, rad + i * 1.2);
          }
        }
        gr.fillStyle(0x1f2a30, 1);
        gr.fillCircle(x, cy, rad);
        gr.lineStyle(2, tc, 1);
        gr.strokeCircle(x, cy, rad);
        let t = this.unitText.get(u.id);
        if (!t) {
          t = this.add.text(0, 0, '', { fontSize: '12px', color: '#fff', fontStyle: 'bold', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5);
          this.unitText.set(u.id, t);
        }
        const fs = `${def.short.length > 1 ? 10 : 13}px`;
        if (t.style.fontSize !== fs) t.setFontSize(fs);
        t.setText(def.short).setPosition(x, cy).setDepth(isDrag ? 32 : 10);
      }
      if (isDrag) {
        this.starText.get(u.id)?.setVisible(false);
        this.nameText.get(u.id)?.setVisible(false);
        this.kingdomText.get(u.id)?.setVisible(false);
        continue;
      }
      // generals: a name label at the cell's bottom (placed after every unit: overlaps are settled then); a center
      // cell's above its team badge. The selected / hovered one first, then the higher tiers.
      // (phones: a barracks slot is narrower than a name - only the selected one's shows there)
      if ((tier >= 3 || (PHONE_CAM && u === sel)) && !under && (prefs.nameMode !== 'select' || u === sel) && !(PHONE_CAM && u.slot >= 0 && u !== sel)) {
        const pri = u === sel ? 0 : u.id === hovered ? 1 : 2 + (6 - tier) * 2 + (u.team === c.team ? 0 : 1);
        labels.push({ u, x: Math.round(x), y: Math.round(top + T - (isCenterCell(u.cell) ? 13 : 1)), tier, pri });
      } else this.nameText.get(u.id)?.setVisible(false);
      // generals: their kingdom as a small flag in the top-left corner (진영 시너지 counts them; src/game/kingdoms.ts;
      // never a team marker); 조선 (이순신) a circle
      if (tier >= 3 && def.faction && !under) {
        const kx = Math.round(left + 6);
        const ky = Math.round(top + 5);
        const look = KINGDOM[def.faction];
        const cloth = parseInt(kingdomColor(def.faction).slice(1), 16);
        const flag = bake(this, `flag:${def.faction}`, 7, (f) => {
          if (look) {
            f.fillStyle(0x000000, 0.55).fillPoints([{ x: -6, y: -5 }, { x: 6, y: -5 }, { x: 3, y: 0 }, { x: 6, y: 5 }, { x: -6, y: 5 }], true);
            f.fillStyle(cloth, 1).fillPoints([{ x: -5.5, y: -4.5 }, { x: 5, y: -4.5 }, { x: 2.5, y: 0 }, { x: 5, y: 4.5 }, { x: -5.5, y: 4.5 }], true);
          } else {
            f.fillStyle(0x000000, 0.6).fillCircle(0, 0, 5.5);
            f.fillStyle(cloth, 1).fillCircle(0, 0, 4.8);
            f.lineStyle(1, 0xffffff, 0.9).strokeCircle(0, 0, 4.8);
          }
        });
        this.stM.put(flag, kx, ky);
        let t = this.kingdomText.get(u.id);
        if (!t) {
          t = this.add.text(0, 0, '', { fontSize: '8px', fontFamily: "'KingdomHanja', 'Noto Sans KR', 'Malgun Gothic', sans-serif", fontStyle: '900', color: '#fffaf0', stroke: '#140c05', strokeThickness: 1.5, resolution: textRes() }).setOrigin(0.5).setDepth(12);
          this.kingdomText.set(u.id, t);
        }
        const label = look ? (GLOBAL && lang !== 'ko' ? [...look.han][0] : look.ko) : def.faction.slice(0, 1); // 위 촉 오 군; 조선 -> 조 (global edition in another language: 魏 蜀 吳 群 朝 日)
        if (t.text !== label) t.setText(label);
        t.setVisible(true).setPosition(look ? kx - 1 : kx, ky);
      } else this.kingdomText.get(u.id)?.setVisible(false);
      // legend / ancient: a few floating light particles, kept inside the cell
      if (tier >= 4) {
        const n = tier === 6 ? 8 : tier === 5 ? 6 : 3;
        for (let i = 0; i < n; i++) {
          const t = (now / (tier >= 5 ? 900 : 1300) + i / n) % 1;
          const pxx = x + Math.sin(now / 600 + i * 2.3) * (box / 2 - 5);
          const pyy = feet - 2 - t * (box - 10);
          marks.fillStyle(tier === 6 ? rainbowHex(now, i / n, 0.72) : tier === 5 ? 0xff7a6a : 0xfff2a8, (tier >= 5 ? 0.9 : 0.7) * Math.sin(t * Math.PI));
          marks.fillRect(pxx - 1, pyy - 1, tier >= 5 ? 3 : 2, tier >= 5 ? 3 : 2);
        }
      }
      // tier mark (top middle, above the head): stars for soldiers; generals none (their ground oval and glow say it)
      if (tier < 3) this.starMark(u.id, x, top - 1, tier, tc);
      else this.starText.get(u.id)?.setVisible(false);
      // the bottom corner marks
      const markY = top + T - 2 - 7;
      if (u.keep) this.stM.put(bake(this, 'mk:lock', 7, (f) => padlock(f, -4.5, -5)), left + 3 + 4.5, markY - 5 + 5);
      // 무기 각성: a soft gold glow (pulsing, rising sparks: never green like the buffs) and the weapon badge
      if (tier >= 3 && def.skill && !this.primed.has(def.skill)) {
        this.primed.add(def.skill);
        const pw = weaponOf(def.skill);
        if (pw) (primeWeapon(pw.id), this.wfx.keys(pw.id)); // (the big art and the icon / badge, loaded before any awakening)
      }
      const woke = tier >= 3 && awakeOn(c.sim, u, def) && !this.badgeHold.has(`${u.team}:${def.name}`) ? weaponOf(def.skill) : undefined;
      if (woke) {
        // a subtle aura in the general's signature color: low alpha, small, at the feet (효과 줄이기: the ring only)
        const sc = FX_COLOR[def.skill!] ?? 0xffd76a;
        this.stG.put(bake(this, 'aura:ring', box * 0.35 + 2, (f) => f.lineStyle(2, 0xffffff, 1).strokeEllipse(0, 0, box * 0.7, box * 0.22)), x, feet, sc, 0.25 + 0.2 * slow);
        if (!prefs.reduceFx) {
          this.stG.put(bake(this, 'aura:fill', box * 0.35 + 1, (f) => f.fillStyle(0xffffff, 1).fillEllipse(0, 0, box * 0.7, box * 0.6)), x, feet - box * 0.28, sc, 0.07 + 0.05 * slow);
          for (let i = 0; i < 2; i++) {
            const t = (now / 1300 + i / 2) % 1;
            marks.fillStyle(sc, 0.6 * Math.sin(t * Math.PI)).fillRect(x + Math.sin(now / 600 + i * 2.6) * (box / 2 - 10) - 1, feet - 4 - t * box * 0.6, 2, 2);
          }
        }
        let b = this.wBadge.get(u.id);
        const key = this.wfx.keys(woke.id).badge;
        if (!b || b.texture.key !== key) {
          b?.destroy();
          b = this.add.image(0, 0, key).setDepth(13);
          this.wBadge.set(u.id, b);
        }
        // right under the class icon (top right), stacked with it, the same size (at most BADGE_MAX px on screen),
        // hugging the right edge: the general's sprite, the crown / flag (top left) and the bottom row stay clear. An
        // image: clicks go through to the tile.
        const bs = Math.min(BADGE, BADGE_MAX / this.stageScale);
        b.setDisplaySize(bs, bs).setPosition(left + T - 2 - 7, top + 7 + 6.5 + 1 + bs / 2).setVisible(!picked.has(u.id));
      } else this.wBadge.get(u.id)?.setVisible(false);
      // (baked at full strength; the slow breath is the image's alpha)
      const breath = 0.8 + 0.2 * Math.sin(now / 350);
      const buff = (name: string, mark: (g: Phaser.GameObjects.Graphics, x: number, y: number, now: number) => void, bx: number) =>
        this.stM.put(bake(this, `mk:${name}`, 7.5, (f) => mark(f, 0, 0, (350 * Math.PI) / 2)), bx, markY, 0xffffff, breath);
      if (oathOn(c.sim, u)) buff('oath', blossom, left + T - 2 - 7); // 도원결의 (bottom-right)
      if (guardOn(c.sim, u)) buff('guard', guardMark, left + T - 2 - 7); // 악래와 호치 (the same spot: never both)
      if (tigerOn(c.sim, u)) buff('tiger', tigerMark, left + T - 2 - 7); // 강동의 호랑이 (the same spot)
      if (fiveOn(c.sim, u)) buff('five', fiveMark, left + T - 2 - 7 - (oathOn(c.sim, u) ? 14 : 0)); // 오호대장군 (beside 도원결의)
      // category icon (top-right; a merge pick's checkmark takes its place)
      if (!picked.has(u.id)) this.stM.put(bake(this, `ico:${def.category}`, 7.5, (f) => categoryIcon(f, def.category, 0, 0, LOOK.categoryColor[def.category])), left + T - 2 - 7, top + 7);
    }
    this.placeNames(labels, screenK, sel?.id, hovered);
    for (const [id, t] of this.unitText) if (!seenU.has(id)) (t.destroy(), this.unitText.delete(id));
    for (const [id, t] of this.starText) if (!seenU.has(id)) (t.destroy(), this.starText.delete(id));
    for (const [id, t] of this.nameText) if (!seenU.has(id)) (t.destroy(), this.nameText.delete(id));
    for (const [id, t] of this.kingdomText) if (!seenU.has(id)) (t.destroy(), this.kingdomText.delete(id));
    this.hoverTip(dragging);
    for (const [id, t] of this.badgeText) if (!seenU.has(id) || !this.badgeSeen.has(id)) (t.destroy(), this.badgeText.delete(id));
    this.badgeSeen.clear();
    for (const [id, t] of this.unitSprite) if (!seenU.has(id)) (t.destroy(), this.unitSprite.delete(id));
    for (const [id, t] of this.wBadge) if (!seenU.has(id)) (t.destroy(), this.wBadge.delete(id));
    for (const id of this.facing.keys()) if (!seenU.has(id)) this.facing.delete(id);
    for (const [id, o] of this.unitOvals) if (!seenU.has(id)) (o.forEach((i) => i.destroy()), this.unitOvals.delete(id));

    // drop target while dragging
    if (dragging) {
      const ptr = this.input.activePointer;
      const sp = this.spotAt(ptr.worldX, ptr.worldY);
      if (sp && (sp.zone === c.team || sp.zone === CENTER_ZONE)) {
        const ok =
          sp.zone === CENTER_ZONE
            ? isCenterCell(dragging.cell) || centerCount(s, dragging.team) < BALANCE.center.maxUnitsPerTeam
            : sp.cell >= 0
              ? canStandOn(getDef(dragging.def), sp.cell) && !(isCenterCell(dragging.cell) && isLocked(s, dragging))
              : !isLocked(s, dragging);
        const pos = sp.cell >= 0 ? cellPos(G, sp.zone, sp.cell) : null;
        const rx = pos ? px(pos.x - 0.5) : slotXY(sp.zone, sp.slot).x;
        const ry = pos ? py(pos.y - 0.5) : slotXY(sp.zone, sp.slot).y;
        this.over.lineStyle(3, ok ? 0x81c784 : 0xe57373, 1);
        if (pos && MODEHEX) {
          hexShape(this.over, rx + T / 2, ry + T / 2, HEX_R * T - 2);
          this.over.strokePath();
        } else this.over.strokeRect(rx + 2, ry + 2, T - 4, T - 4);
      }
    }

    // shots
    this.shots = this.shots.filter((sh) => sh.until > now);
    for (const sh of this.shots) {
      g.lineStyle(2, sh.color, 0.8);
      g.lineBetween(sh.x0, sh.y0, sh.x1, sh.y1);
    }

    // 일기토: a downed general tilts and fades; a hit one flashes white
    if (s.duel && s.duel.phase !== 'place')
      for (const f of s.duel.side) {
        const img = this.unitSprite.get(f.u);
        if (!img) continue;
        const ko = this.duelKo.get(f.u);
        if (ko !== undefined) {
          // down: tips over (away from where it faced) and fades over 0.4 s
          const k = Math.min(1, (now - ko) / 400);
          img.setAlpha(1 - 0.65 * k).setRotation((img.flipX ? -1 : 1) * 1.25 * k);
        } else {
          // walking: a +-3 degree waddle and a little squash at each landing (the same step as the bounce)
          const w = this.duelWalk.get(f.u)?.w ?? 0;
          const ph = Math.sin((w / 14) * Math.PI);
          const land = (1 - Math.abs(ph)) ** 6;
          img.setAlpha(1).setRotation(((3 * Math.PI) / 180) * ph).setScale(img.scaleX * (1 + land * 0.05), img.scaleY * (1 - land * 0.05));
        }
        if ((this.duelFlash.get(f.u) ?? 0) > now) img.setTintFill(0xffffff);
        else img.clearTint();
      }
    // enemies (interpolated along the path), drawn above the unit sprites
    const eg = this.over;
    const seenE = new Set<number>();
    // enemies gone from the sim this frame whose killing hit is still in the air: a walking copy until it lands
    if (this.lastEnemies.size) {
      let alive: Set<number> | undefined; // (only when something is still in the air: the set is built then)
      for (const [id, e] of this.lastEnemies) {
        const until = this.lateHit.get(id) ?? 0;
        if (until <= now || this.ghosts.has(id)) continue;
        alive ??= new Set(s.enemies.map((e2) => e2.id));
        if (!alive.has(id)) this.ghosts.set(id, { e: { ...e, hp: Math.max(e.hp, 1) }, at: now, until });
      }
    }
    this.lastEnemies.clear();
    for (const e of s.enemies) this.lastEnemies.set(e.id, e);
    for (const [id, t] of this.lateHit) if (t <= now) this.lateHit.delete(id);
    for (const [id, g] of this.ghosts) {
      if (g.until + 60 <= now || this.lastEnemies.has(id)) {
        this.ghosts.delete(id);
        continue;
      }
      if (!this.textures.exists(ENEMY_ATLAS)) continue;
      const p = this.ghostPos(g, now);
      seenE.add(id);
      this.drawEnemy(g.e, px(p.x), py(p.y), now);
    }
    const arena = s.duel?.a ? arenaFor(s.duel.a) : undefined; // (2인 / 4인 일기토: the world's enemies under the arena hidden)
    const atlasOk = this.textures.exists(ENEMY_ATLAS);
    for (const e of s.enemies) {
      if (arena && e.x > arena.x0 && e.x < arena.x1 && e.y > arena.y0 && e.y < arena.y1) continue;
      let spd = enemySpeed(e);
      if (e.slowTicks > 0) spd *= 1 - e.slow;
      if (e.stunTicks) spd = 0;
      const p = c.paused ? enemyPos(e) : enemyAhead(e, spd * this.alpha);
      const x = px(p.x);
      const y = py(p.y);
      seenE.add(e.id);
      if (atlasOk) {
        this.drawEnemy(e, x, y, now);
        continue;
      }
      const half = e.tier === 'boss' ? T * 0.42 : e.tier === 'normal' ? T * 0.22 : T * 0.28;
      eg.fillStyle((this.hitFlash.get(e.id) ?? 0) > now ? 0xffffff : LOOK.factionColor[e.faction % LOOK.factionColor.length], 1);
      eg.fillRect(x - half, y - half, half * 2, half * 2);
      eg.fillStyle(0x000000, 0.7);
      eg.fillRect(x - half, y - half - 6, half * 2, 4);
      eg.fillStyle(0xef5350, 1);
      eg.fillRect(x - half, y - half - 6, half * 2 * Math.max(0, e.hp / e.maxHp), 4);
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
    // 증강 개인 together: the partner's enemies on the right half (their game mirrored onto it: x -> the map's width - x)
    const pc = atlasOk && !s.duel ? this.partner()?.client : undefined;
    if (pc) {
      const pa = pc.paused ? 0 : pc.alpha();
      for (const e of pc.sim.enemies) {
        let spd = enemySpeed(e);
        if (e.slowTicks > 0) spd *= 1 - e.slow;
        if (e.stunTicks) spd = 0;
        const p = enemyAhead(e, spd * pa);
        const id = e.id + PARTNER_ID;
        let q = this.partnerE.get(id);
        if (!q) this.partnerE.set(id, (q = { ...e }));
        else Object.assign(q, e);
        q.id = id; // (its own id space: my enemies' sprites and marks are keyed by id)
        seenE.add(id);
        this.drawEnemy(q, px(G.width - p.x), py(p.y), now);
      }
    }
    if (this.partnerE.size) for (const id of this.partnerE.keys()) if (!seenE.has(id)) this.partnerE.delete(id);
    this.drawPartner(pc, now);
    // 일기토: the enemy side (the duel's own sim), drawn like any enemy (step bounce, shadow, hit flash, HP bar)
    if (s.duel && this.textures.exists(ENEMY_ATLAS))
      for (const e of s.duel.sub.enemies) {
        const p = this.duelAt(`e${e.id}`, e.x, e.y);
        const foe = s.duel.foes.find((f) => f.id === e.id);
        if (foe?.cid && this.textures.exists(CHAMP_ATLAS) && this.drawChampion(e, foe, foe.cid, px(p.x), py(p.y), now)) continue;
        seenE.add(e.id);
        const tgt = foe && foe.tgt >= 0 ? s.duel.side[foe.tgt] : undefined;
        this.drawEnemy(e, px(p.x), py(p.y), now, tgt && !tgt.ko ? px(tgt.x) : undefined);
      }
    for (const [id, c] of this.champs)
      if (!s.duel?.sub.enemies.some((e) => e.id === id)) {
        c.img.destroy();
        c.shadow.destroy();
        c.name?.destroy();
        this.champs.delete(id);
      }
    for (const [id, o] of this.enemyImg) {
      if (seenE.has(id)) continue;
      o.name?.destroy();
      o.img.setVisible(false);
      o.base.setVisible(false);
      o.shadow.setVisible(false);
      this.enemyPool.push({ img: o.img, base: o.base, shadow: o.shadow });
      this.enemyImg.delete(id);
    }
    for (const [id, t] of this.enemyText) if (!seenE.has(id)) (t.destroy(), this.enemyText.delete(id));
    this.stG.end();
    this.stM.end();
    this.stO.end();
  }

  /** A selection / highlight frame around the unit at x, y (the cell inset by d), as a baked image (stamps.ts). */
  /** 일기토: the champion's own art (base / strike frames): its walk bounces, it faces its target, the wind-up leans it
   *  back and squashes it, the cast shows the strike frame through the recover, a hit flashes it white. */
  private drawChampion(e: Enemy, foe: { st?: number; stT?: number; tgt: number }, id: string, x: number, y: number, now: number): boolean {
    const base = `${id}_base`;
    if (!this.textures.get(CHAMP_ATLAS).has(base)) return false;
    let c = this.champs.get(e.id);
    if (!c) {
      c = { img: this.add.image(x, y, CHAMP_ATLAS, base).setOrigin(0.5, 1).setDepth(20.5), shadow: this.add.image(x, y, this.shadowTex()).setDepth(18.9), walk: 0, x, y };
      this.champs.set(e.id, c);
    }
    const dx = x - c.x;
    const len = Math.hypot(dx, y - c.y);
    if (len < 40) c.walk += len;
    ((c.x = x), (c.y = y));
    const tgt = foe.tgt >= 0 ? this.client.sim.duel?.side[foe.tgt] : undefined;
    // it faces the general it goes for (a knockback or a push never turns it round); no target: where it walks
    const flip = tgt && !tgt.ko ? px(tgt.x) < x : Math.abs(dx) > 0.4 ? dx < 0 : (c.img.flipX ?? true);
    const W = BALANCE.ticksPerSecond;
    const wind = foe.st === 1 ? 1 - (foe.stT ?? 0) / (DUEL.champ.windup * W) : 0;
    const strike = foe.st === 2;
    const ph = Math.sin((c.walk / 18) * Math.PI);
    const k = CHAMP_SCALE;
    const sq = wind * 0.08;
    c.img
      .setFrame(strike ? `${id}_strike` : base)
      .setVisible(true)
      .setPosition(Math.round(x), Math.round(y + 6 - Math.abs(ph) * 3))
      .setFlipX(flip)
      .setScale(k * (1 + sq), k * (1 - sq))
      .setRotation((flip ? 1 : -1) * wind * 0.14 + ((3 * Math.PI) / 180) * ph);
    if ((this.hitFlash.get(e.id) ?? 0) > now) c.img.setTintFill(0xffffff);
    else c.img.clearTint();
    c.shadow.setVisible(true).setPosition(Math.round(x), Math.round(y + 6)).setDisplaySize(T * 1.1, T * 0.32);
    // its HP bar over the head (the frame's figure is ~3/4 of the frame's height)
    const top = y + 6 - c.img.displayHeight * 0.8;
    this.over.fillStyle(0x000000, 0.7).fillRect(x - T * 0.6, top - 8, T * 1.2, 6);
    this.over.fillStyle(0xef5350, 1).fillRect(x - T * 0.6 + 1, top - 7, (T * 1.2 - 2) * Math.max(0, e.hp / e.maxHp), 4);
    // its name over the HP bar (one label; phones: sized like the generals' names)
    const cd = championById(id);
    if (cd && PHONE_CAM) {
      c.name ??= this.add.text(0, 0, td(cd.name), { fontSize: `${NAME_FONT}px`, fontStyle: 'bold', color: '#ffd54f', stroke: '#1a0a00', strokeThickness: 4, resolution: textRes() }).setOrigin(0.5, 1).setDepth(34);
      const sk = this.cameras.main.zoom * this.stageScale * (STAGE_WIDTH / this.game.canvas.width);
      const fs = Math.max(PHONE_NAME_MIN, Math.min(PHONE_NAME_MAX, c.img.displayHeight * 0.8 * sk * 0.3));
      c.name.setScale(fs / (NAME_FONT * sk)).setPosition(Math.round(x), Math.round(top - 10));
    }
    return true;
  }

  /** 일기토: a duel unit's position between the last two input-clock steps (tiles). */
  private duelAt(key: string, x: number, y: number): { x: number; y: number } {
    const a = this.duelSnap.prev.get(key);
    const b = this.duelSnap.cur.get(key);
    if (!a || !b) return { x, y };
    const k = Math.max(0, Math.min(1, this.alpha));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  /** 일기토 (placeholder looks): the duel cells while placing (front column orange) and a line from each placed general
   *  to its cell; a champion's wind-up shapes; the duel generals' HP bars. Plus the panel over the map. */
  private drawDuel(g: Phaser.GameObjects.Graphics, now: number) {
    const s = this.client.sim;
    const d = s.duel;
    if (d || this.duelPanel) (this.duelPanel ??= new DuelPanel(this.client)).update();
    if (s.mr) (this.mythUi ??= new MythUi(this.client)).update(); // 신화: 제갈량's 3
    if (s.mr && !s.m2) this.drawLand(g, now); // 신화 광개토대왕's land (older rules)
    if (s.m2) this.drawSteles(g, now); // 광개토대왕릉비
    if (!d) {
      this.duelFloor.draw(null, now, true);
      this.duelWarns.length = 0;
      // phones, 1인: the empty half dimmed (the camera keeps off it as far as the screen allows)
      const partner = this.partner();
      if (PHONE_CAM && MODESOLO && !partner) this.over.fillStyle(0x0a0604, 0.62).fillRect(this.soloRight(), 0, WORLD_W - this.soloRight(), WORLD_H);
      // 증강 개인: a phone alone - nothing of the other half; a partner - their game there
      if (MODESOLO && this.client.sim.ag) this.augCoverDraw(PHONE_CAM && !partner);
      return;
    }
    // the positions of this input-clock step (the frames in between draw between the last two)
    const clk = s.tick + (s.duelT ?? 0);
    if (clk !== this.duelSnap.clk) {
      const snap = this.duelSnap;
      snap.clk = clk;
      [snap.prev, snap.cur] = [snap.cur, snap.prev];
      snap.cur.clear();
      for (const f of d.side) snap.cur.set(`u${f.u}`, { x: f.x, y: f.y });
      for (const e of d.sub.enemies) snap.cur.set(`e${e.id}`, { x: e.x, y: e.y });
    }
    const A = arenaFor(d.a);
    const ax = px(A.x0), ay = py(A.y0), aw = (A.x1 - A.x0) * T, ah = (A.y1 - A.y0) * T;
    // the painted duel ground over the arena box (every mode; until it has loaded: 2인 / 4인 the plain earth below)
    const painted = this.duelFloor.draw({ x: ax, y: ay, w: aw, h: ah }, now, prefs.reduceFx);
    if (!d.a) {
      // 1인: the world stands still: its half of the map dimmed (my board, its road and the castle)
      this.over.fillStyle(0x0a0604, 0.42).fillRect(0, 0, px(G.zoneOffsetX[1] - 1.5), WORLD_H);
    } else {
      // 2인 / 4인: the arena laid over the middle of the map (the world around it dimmed), a field of packed earth
      if (!painted) {
        g.fillStyle(0x3a2a18, 0.92).fillRect(ax, ay, aw, ah);
        g.fillStyle(0x5a4228, 0.5).fillRect(ax + 6, ay + 6, aw - 12, ah - 12);
        g.lineStyle(3, 0xd6a046, 0.9).strokeRect(ax, ay, aw, ah);
        g.lineStyle(1, 0xd6a046, 0.35).lineBetween(ax + aw / 2, ay + 8, ax + aw / 2, ay + ah - 8);
      }
      // the world around it dimmed (it stands still)
      const o = this.over.fillStyle(0x0a0604, 0.38);
      o.fillRect(0, 0, WORLD_W, ay).fillRect(0, ay + ah, WORLD_W, WORLD_H - ay - ah).fillRect(0, ay, ax, ah).fillRect(ax + aw, ay, WORLD_W - ax - aw, ah);
    }
    // the champion's name over its head; the win: a burst over the arena
    if (d.phase === 'exit' && d.won && d.t === 1) this.vfx.sheet('du_win', px((A.x0 + A.x1) / 2), py((A.y0 + A.y1) / 2), { scale: 2 });
    if (d.phase === 'place') {
      A.cells.forEach((p, i) => {
        const on = d.place[i] >= 0;
        g.fillStyle(isFrontCell(i, A) ? 0xffb74d : 0x81c784, on ? 0.3 : 0.18 + 0.08 * Math.sin(now / 300));
        cellMark(g, px(p.x), py(p.y), 2);
      });
    }
    this.duelWarns = this.duelWarns.filter((w) => w.until > now);
    for (const w of this.duelWarns) {
      const a = 0.25 + 0.2 * Math.sin(now / 60);
      g.fillStyle(0xff3b30, a).lineStyle(2, 0xff3b30, 0.9);
      if (w.shape === 'charge' && w.x1 !== undefined) {
        g.lineStyle(w.r * 2 * T, 0xff3b30, a).lineBetween(px(w.x), py(w.y), px(w.x1), py(w.y1!));
      } else if (w.shape === 'cleave' && w.x1 !== undefined) {
        // a cone toward the aim: 60 degrees each side (the sim's cos >= 0.5)
        const ang = Math.atan2(w.y1! - w.y, w.x1 - w.x);
        g.slice(px(w.x), py(w.y), w.r * T, ang - Math.PI / 3, ang + Math.PI / 3, false);
        g.fillPath();
        g.strokePath();
      } else if (w.shape === 'volley') {
        for (const f of d.side) if (!f.ko) g.fillCircle(px(f.x), py(f.y), w.r * T);
      } else {
        g.fillCircle(px(w.x), py(w.y), w.r * T);
        g.strokeCircle(px(w.x), py(w.y), w.r * T);
      }
    }
    if (d.phase !== 'place')
      for (const f of d.side) {
        if (f.ko) continue;
        const x = px(f.x) - T * 0.4;
        const y = py(f.y) - T * 1.05;
        this.over.fillStyle(0x000000, 0.7).fillRect(x, y, T * 0.8, 5);
        this.over.fillStyle(0x66bb6a, 1).fillRect(x + 1, y + 1, (T * 0.8 - 2) * (f.hp / f.max), 3);
      }
  }

  private frame(x: number, y: number, lw: number, d: number, rad: number, color: number, alpha: number) {
    const S = T - 2 - 2 * d;
    const key = bake(this, `rr:${lw}:${d}:${rad}`, S / 2 + lw, (g) => g.lineStyle(lw, 0xffffff, 1).strokeRoundedRect(-S / 2, -S / 2, S, S, rad));
    this.stG.put(key, x, y, color, alpha);
  }
}

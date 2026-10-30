// 무기 각성 art: each weapon's icon and its badge (bold outline, diagonal, in a gold frame) as canvases, shared by the
// Phaser scene (textures) and the HTML cards (data URLs). The user's GPT art (one file per general,
// art/ref/gpt-weapons/<장수명>.png, cut by art/weapons/cut_weapons.py into src/assets/weapons/<id>.png) is used when it
// exists; a general without one keeps a placeholder drawn in code by weapon type.
import { AWAKEN, type Awaken } from '../../config/weapons';

const ART = import.meta.glob('../assets/weapons/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const artUrl = (id: string) => Object.entries(ART).find(([p]) => p.endsWith(`/${id}.png`))?.[1];

export const ICON_PX = 128;
export const BADGE_PX = 48;
const BY_ID = new Map(AWAKEN.map((a) => [a.id, a]));
export const weaponOf = (id: string | undefined): Awaken | undefined => (id ? BY_ID.get(id) : undefined);

// the weapon's main color, from its look (trails, spirits' glow, the placeholder)
const COLORS: [RegExp, string][] = [
  [/검붉|붉|빨|주홍|적/, '#d84a3a'],
  [/주황/, '#f08c2e'],
  [/보랏/, '#9a52d6'],
  [/청록|녹|초록/, '#3fae7a'],
  [/푸른|푸르스름|남색|하늘|청동/, '#4a8fe0'],
  [/금|황금/, '#e8b830'],
  [/은빛|은 /, '#c8d2dc'],
  [/검은|흑|검푸른/, '#5a6270'],
  [/흰|백/, '#f0f0f0'],
];
export function weaponColor(a: Awaken): string {
  for (const [re, c] of COLORS) if (re.test(a.look)) return c;
  return '#e0c080';
}
export const weaponColorNum = (a: Awaken) => parseInt(weaponColor(a).slice(1), 16);

type Kind = 'sword' | 'blade' | 'glaive' | 'halberd' | 'spear' | 'bow' | 'crossbow' | 'fan' | 'axe' | 'mace' | 'rod' | 'knife' | 'scroll' | 'chain' | 'brush';
function kindOf(a: Awaken): Kind {
  const t = a.type;
  if (/쇠뇌/.test(t)) return 'crossbow';
  if (/활/.test(t)) return 'bow';
  if (/부채|선$/.test(t)) return 'fan';
  if (/언월도|참마도/.test(t)) return 'glaive';
  if (/극/.test(t)) return 'halberd';
  if (/창|사모/.test(t)) return 'spear';
  if (/도끼/.test(t)) return 'axe';
  if (/철퇴/.test(t)) return 'mace';
  if (/철편/.test(t)) return 'rod';
  if (/비도/.test(t)) return 'knife';
  if (/두루마리/.test(t)) return 'scroll';
  if (/사슬/.test(t)) return 'chain';
  if (/붓/.test(t)) return 'brush';
  if (/도$|대도/.test(t)) return 'blade';
  return 'sword';
}

/** A placeholder weapon, drawn diagonally (bottom-left handle to top-right tip) on a 128 px canvas. */
function drawPlaceholder(c: CanvasRenderingContext2D, a: Awaken) {
  const col = weaponColor(a);
  const dark = '#2a1d10';
  const metal = '#d8dee6';
  const wood = '#7a4a28';
  const gold = '#e8b830';
  c.save();
  c.translate(64, 64);
  c.rotate(-Math.PI / 4);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const shaft = (len: number, w: number, color = wood) => {
    c.fillStyle = color;
    c.fillRect(-len / 2, -w / 2, len, w);
  };
  const poly = (pts: number[], fill: string) => {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  const tassel = (x: number) => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x - 6, 12);
    c.lineTo(x + 6, 12);
    c.closePath();
    c.fill();
  };
  switch (kindOf(a)) {
    case 'sword':
      shaft(22, 7, dark);
      c.fillStyle = gold;
      c.fillRect(-16, -9, 5, 18); // guard
      poly([-11, -5, 42, -4, 52, 0, 42, 4, -11, 5], metal);
      c.fillStyle = col;
      c.fillRect(-10, -1.5, 44, 3); // the blade's inlay
      tassel(-34);
      break;
    case 'blade':
      shaft(26, 8, dark);
      c.fillStyle = gold;
      c.fillRect(-14, -8, 5, 16);
      poly([-9, -6, 30, -9, 50, -2, 46, 6, -9, 6], metal);
      c.fillStyle = col;
      c.fillRect(-8, 2, 40, 3);
      tassel(-36);
      break;
    case 'glaive':
      shaft(92, 6, col);
      poly([20, -4, 30, -18, 50, -16, 56, -4, 50, 6, 20, 5], metal);
      c.fillStyle = gold;
      c.fillRect(16, -6, 6, 12);
      break;
    case 'halberd':
      shaft(96, 5, dark);
      poly([30, -3, 56, 0, 30, 3], metal);
      poly([26, -3, 22, -18, 34, -14, 34, -3], metal);
      poly([26, 3, 22, 18, 34, 14, 34, 3], metal);
      tassel(22);
      break;
    case 'spear':
      shaft(96, 5, a.look.includes('흰') ? '#e8e8e8' : dark);
      poly([36, -5, 58, 0, 36, 5], metal);
      c.fillStyle = col;
      c.fillRect(30, -4, 6, 8);
      tassel(30);
      break;
    case 'bow':
      c.strokeStyle = col;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(-30, 0, 56, -0.95, 0.95);
      c.stroke();
      c.strokeStyle = '#f0e6c8';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(-30 + 56 * Math.cos(-0.95), 56 * Math.sin(-0.95));
      c.lineTo(-30 + 56 * Math.cos(0.95), 56 * Math.sin(0.95));
      c.stroke();
      shaft(70, 3, wood);
      poly([30, -5, 42, 0, 30, 5], metal);
      break;
    case 'crossbow':
      shaft(70, 10, dark);
      c.strokeStyle = col;
      c.lineWidth = 6;
      c.beginPath();
      c.arc(46, 0, 34, Math.PI * 0.62, Math.PI * 1.38);
      c.stroke();
      break;
    case 'fan': {
      shaft(30, 6, '#c9a46a');
      c.translate(-6, 0);
      const look = a.look;
      c.fillStyle = col === '#5a6270' ? '#2a2a32' : col;
      c.beginPath();
      if (/둥근|보름달/.test(look)) c.arc(30, 0, 26, 0, Math.PI * 2);
      else if (/반원/.test(look)) c.arc(10, 0, 40, -Math.PI / 2, Math.PI / 2);
      else if (/네모/.test(look)) c.rect(10, -24, 44, 48);
      else if (/버들잎|길쭉/.test(look)) c.ellipse(36, 0, 32, 14, 0, 0, Math.PI * 2);
      else if (/들쭉날쭉|삐죽/.test(look)) {
        c.moveTo(10, 0);
        for (let i = 0; i <= 8; i++) {
          const ang = -1.1 + (2.2 * i) / 8;
          const r = i % 2 ? 30 : 48;
          c.lineTo(10 + r * Math.cos(ang), r * Math.sin(ang));
        }
      } else c.ellipse(32, 0, 28, 20, 0, 0, Math.PI * 2);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 1.5;
      for (let i = -2; i <= 2; i++) {
        c.beginPath();
        c.moveTo(10, 0);
        c.lineTo(10 + 40 * Math.cos(i * 0.35), 40 * Math.sin(i * 0.35));
        c.stroke();
      }
      break;
    }
    case 'axe':
      shaft(90, 6, wood);
      c.fillStyle = metal;
      c.beginPath();
      c.arc(34, 0, 22, -Math.PI / 2, Math.PI / 2);
      c.closePath();
      c.fill();
      break;
    case 'mace':
      shaft(56, 5, dark);
      c.fillStyle = metal;
      c.beginPath();
      c.arc(36, 0, 16, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = col;
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        poly([36 + 14 * Math.cos(ang - 0.25), 14 * Math.sin(ang - 0.25), 36 + 24 * Math.cos(ang), 24 * Math.sin(ang), 36 + 14 * Math.cos(ang + 0.25), 14 * Math.sin(ang + 0.25)], col);
      }
      break;
    case 'rod':
      for (let i = 0; i < 6; i++) {
        c.fillStyle = i === 5 ? col : '#8a8f96';
        c.fillRect(-40 + i * 15, -5, 13, 10);
      }
      shaft(20, 7, dark);
      break;
    case 'knife':
      for (const dy of [-12, 12]) {
        c.save();
        c.translate(0, dy);
        poly([-6, -4, 34, 0, -6, 4], metal);
        c.fillStyle = '#3a6a3a';
        c.fillRect(-26, -3, 20, 6);
        c.fillStyle = col;
        c.fillRect(0, -1, 26, 2);
        c.restore();
      }
      break;
    case 'scroll':
      c.fillStyle = '#efe2c0';
      c.fillRect(-30, -18, 60, 36);
      c.fillStyle = gold;
      c.fillRect(-36, -22, 8, 44);
      c.fillRect(28, -22, 8, 44);
      c.fillStyle = col;
      c.fillRect(-2, -18, 4, 36);
      break;
    case 'chain':
      c.strokeStyle = '#a8b0b8';
      c.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.ellipse(-40 + i * 14, 0, 8, 5, 0, 0, Math.PI * 2);
        c.stroke();
      }
      poly([44, -2, 56, -12, 50, 4], metal);
      break;
    case 'brush':
      shaft(70, 6, col);
      poly([34, -7, 58, 0, 34, 7], '#1a1a1a');
      break;
  }
  c.restore();
}

const icons = new Map<string, HTMLCanvasElement>();
const badges = new Map<string, HTMLCanvasElement>();
const urls = new Map<string, string>();
const listeners: (() => void)[] = [];
/** Called again when a real weapon image has loaded (textures and cards redraw). */
export function onWeaponArt(fn: () => void) {
  listeners.push(fn);
}

/** The weapon's icon (128 px, transparent), the real art when it exists. */
export function weaponIcon(id: string): HTMLCanvasElement {
  let cv = icons.get(id);
  if (cv) return cv;
  const a = BY_ID.get(id)!;
  cv = document.createElement('canvas');
  cv.width = cv.height = ICON_PX;
  icons.set(id, cv);
  const url = artUrl(id);
  if (!url) drawPlaceholder(cv.getContext('2d')!, a); // (the real art: blank for the moment it takes to load)
  else {
    const im = new Image();
    im.onload = () => {
      const c = cv!.getContext('2d')!;
      c.clearRect(0, 0, ICON_PX, ICON_PX);
      const k = Math.min(ICON_PX / im.width, ICON_PX / im.height);
      c.drawImage(im, (ICON_PX - im.width * k) / 2, (ICON_PX - im.height * k) / 2, im.width * k, im.height * k);
      const b = badges.get(id);
      if (b) drawBadge(id, b); // (the same canvas: textures made from it refresh)
      urls.delete(id);
      for (const fn of listeners) fn();
    };
    im.src = url;
  }
  return cv;
}

const HEAD_CROP = 0.58; // the top-right share of a thin weapon's icon that its badge shows

/** A long thin weapon (less than THIN of its opaque bounding box filled): which end is its head ('tr' top right /
 *  'bl' bottom left: the corner with more of the weapon); null for a compact one. */
const THIN = 0.3;
function thinWeapon(icon: HTMLCanvasElement): 'tr' | 'bl' | null {
  const d = icon.getContext('2d')!.getImageData(0, 0, ICON_PX, ICON_PX).data;
  const c = ICON_PX * HEAD_CROP;
  let tr = 0;
  let bl = 0;
  let n = 0;
  let x0 = ICON_PX, y0 = ICON_PX, x1 = -1, y1 = -1;
  for (let y = 0; y < ICON_PX; y++)
    for (let x = 0; x < ICON_PX; x++)
      if (d[(y * ICON_PX + x) * 4 + 3] > 40) {
        n++;
        if (x >= ICON_PX - c && y < c) tr++;
        if (x < c && y >= ICON_PX - c) bl++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0 || n / ((x1 - x0 + 1) * (y1 - y0 + 1)) >= THIN) return null;
  return bl > tr * 1.15 ? 'bl' : 'tr';
}

/** The badge: the icon (diagonal: the GPT art is drawn so, the placeholder too) with a bold dark outline, in a round gold
 *  frame (48 px). */
export function weaponBadge(id: string): HTMLCanvasElement {
  let cv = badges.get(id);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = BADGE_PX;
  badges.set(id, cv);
  drawBadge(id, cv);
  return cv;
}

function drawBadge(id: string, cv: HTMLCanvasElement) {
  const icon = weaponIcon(id);
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, BADGE_PX, BADGE_PX);
  const m = BADGE_PX / 2;
  // gold frame
  c.fillStyle = '#3a2408';
  c.beginPath();
  c.arc(m, m, m - 1, 0, Math.PI * 2);
  c.fill();
  const g = c.createRadialGradient(m - 6, m - 6, 4, m, m, m);
  g.addColorStop(0, '#fff2b0');
  g.addColorStop(0.6, '#e8b830');
  g.addColorStop(1, '#9a6a10');
  c.fillStyle = g;
  c.beginPath();
  c.arc(m, m, m - 2.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#2a1a06'; // (a 6 px gold ring at 48 px: ~3 px on screen)
  c.beginPath();
  c.arc(m, m, m - 8.5, 0, Math.PI * 2);
  c.fill();
  const size = BADGE_PX * 0.92;
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = BADGE_PX;
  const t = tmp.getContext('2d')!;
  t.translate(m, m);
  // a long thin weapon (polearm, sword, bow: little of its box is filled) would be a hairline at badge size: the badge
  // shows its head end (the art runs diagonally; the head: the heavier of the top-right and bottom-left corners);
  // compact ones (fans, mace, scroll) whole
  const end = thinWeapon(icon);
  const head = end ? HEAD_CROP : 1;
  const sx = end === 'bl' ? 0 : ICON_PX * (1 - head);
  const sy = end === 'bl' ? ICON_PX * (1 - head) : 0;
  t.drawImage(icon, sx, sy, ICON_PX * head, ICON_PX * head, -size / 2, -size / 2, size, size);
  // bold outline: the silhouette in dark, drawn around in 8 directions, then the icon on top
  const sil = document.createElement('canvas');
  sil.width = sil.height = BADGE_PX;
  const s = sil.getContext('2d')!;
  s.drawImage(tmp, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#120a02';
  s.fillRect(0, 0, BADGE_PX, BADGE_PX);
  c.save();
  c.beginPath();
  c.arc(m, m, m - 7, 0, Math.PI * 2);
  c.clip();
  for (let i = 0; i < 8; i++) c.drawImage(sil, Math.round(Math.cos((i * Math.PI) / 4) * 2), Math.round(Math.sin((i * Math.PI) / 4) * 2));
  c.drawImage(tmp, 0, 0);
  c.restore();
}

/** Data URL of the icon (HTML cards). */
export function weaponIconUrl(id: string): string {
  let u = urls.get(id);
  if (!u) urls.set(id, (u = weaponIcon(id).toDataURL()));
  return u;
}

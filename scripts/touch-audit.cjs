// Touch audit: every visible control on the phone screens, in the game's orientation (landscape), with touch emulation.
// Lists controls that are too small (< 44 px), off screen, or covered by something else at their centre.
//   node scripts/touch-audit.cjs [url=http://localhost:5190] [label=web]   -> shots/touch-audit/<label>/*.png + report
// Needs the dev server (npm run dev / dev:one / dev:global) and the room server (npm run dev:room). shots/ is not committed.
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5190';
const LABEL = process.argv[3] ?? 'web';
const OUT = path.join(__dirname, '..', 'shots', 'touch-audit', LABEL);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN = 44;
// the phones (portrait sizes, held sideways) and the same with the browser's bars (about 60 px of the height)
const SIZES = [
  [800, 360], [844, 390], [915, 412],
  [800, 300], [844, 330], [915, 350],
];
const found = new Map(); // "problem | control" -> sizes

async function check(p, size, screen, scope = 'body') {
  await p.screenshot({ path: path.join(OUT, `${size}-${screen}.png`) }).catch(() => {});
  const bad = await p.evaluate(([MIN, scope]) => {
    const out = [];
    const W = innerWidth;
    const H = innerHeight;
    const els = [...document.querySelector(scope).querySelectorAll('button, a[href], select, input:not([type=hidden]), [role=button], label:has(> input[type=radio])')];
    for (const e of els) {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none' || e.disabled) continue;
      if (e.closest('[hidden], [aria-hidden=true]')) continue;
      if (e.matches('input[type=radio], input[type=checkbox]') && cs.opacity === '0') continue; // (hidden radios inside a label)
      // ignore what a scroller clips away entirely (scrolled out of its box): reachable by scrolling that box
      let clipped = false;
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (/(auto|scroll)/.test(s.overflowY + s.overflowX)) {
          const b = a.getBoundingClientRect();
          if (r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right) clipped = true;
          break;
        }
      }
      if (clipped) continue;
      const name = `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${[...e.classList].slice(0, 3).join('.')} "${(e.getAttribute('aria-label') || e.textContent || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 18)}"`;
      const probs = [];
      if (Math.min(r.width, r.height) < MIN - 0.5) probs.push(`small ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1) probs.push(`off-screen (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)})`);
      const cx = Math.min(W - 1, Math.max(0, r.left + r.width / 2));
      const cy = Math.min(H - 1, Math.max(0, r.top + r.height / 2));
      const hit = document.elementFromPoint(cx, cy);
      if (hit && !e.contains(hit) && !hit.contains(e) && !(e.tagName === 'LABEL' && e.control === hit)) {
        const h = `${hit.tagName.toLowerCase()}${hit.id ? '#' + hit.id : ''}.${[...hit.classList].slice(0, 2).join('.')}`;
        probs.push(`covered by ${h}`);
      }
      for (const q of probs) out.push(`${q.split(' ')[0] === 'covered' ? q : q.split(' ')[0]} | ${name}${q.startsWith('covered') ? '' : ' ' + q.split(' ').slice(1).join(' ')}`);
    }
    return out;
  }, [MIN, scope]);
  for (const b of bad) {
    const key = `${screen}: ${b.replace(/ \d+x\d+$| \(.*\)$/, '')}`;
    const detail = b.match(/ (\d+x\d+|\(.*\))$/)?.[1] ?? '';
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(`${size}${detail ? ' ' + detail : ''}`);
  }
}

async function run(b, w, h) {
  const size = `${w}x${h}`;
  const dev = devices['Pixel 7 landscape'] ?? devices['Galaxy S9+ landscape'];
  const ctx = await b.newContext({ ...dev, viewport: { width: w, height: h }, screen: { width: w, height: h }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const tap = async (sel) => {
    const l = p.locator(sel).first();
    if (!(await l.isVisible().catch(() => false))) return false;
    await l.tap({ timeout: 3000 }).catch(() => l.click({ timeout: 3000, force: true }));
    return true;
  };
  try {
    await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.waitForSelector('#title', { timeout: 20000 });
    await sleep(1500);
    await check(p, size, 'title', '#title'); // (the lobby waits under it)
    await tap('#tgo');
    await sleep(3000);
    await check(p, size, 'lobby');
    if (await tap('#lmore')) {
      await sleep(400);
      await check(p, size, 'lobby-more', '.modal:last-of-type');
      await p.keyboard.press('Escape');
      await p.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
    }
    if (await tap('#mkroom')) {
      await sleep(400);
      await check(p, size, 'lobby-mkroom');
      await tap('#mkpick [data-mode="0"]');
    }
    // in game: 혼자 연습
    await tap('#solo');
    await p.waitForFunction(() => window.td && window.td.sim && document.querySelector('#game canvas'), null, { timeout: 20000 });
    await sleep(1500);
    await p.evaluate(() => {
      const td = window.td;
      td.sim.teams[td.team].gold = 300;
      for (let i = 0; i < 9; i++) td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(800);
    await check(p, size, 'hud');
    await p.evaluate(() => {
      const td = window.td;
      const u = td.sim.units.find((x) => x.team === td.team);
      if (u) td.selected = u.id;
    });
    await sleep(500);
    await check(p, size, 'hud-unitcard');
    await p.evaluate(() => (window.td.selected = null));
    if (await tap('#hud .uptoggle')) {
      await sleep(300);
      await check(p, size, 'hud-upgrades');
      await tap('#hud .uptoggle');
    }
    if (await tap('#hud .menubtn')) {
      await sleep(300);
      await check(p, size, 'hud-menu', '#hud .hmenu'); // (it lies over the zoom buttons while open)
    }
  } catch (e) {
    found.set(`! ${size} ${String(e.message).split('\n')[0]}`, []);
  }
  await ctx.close().catch(() => {});
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [w, h] of SIZES) await run(b, w, h);
  await b.close();
  const lines = [...found].map(([k, v]) => `${k}  [${v.join(', ')}]`).sort();
  fs.writeFileSync(path.join(OUT, 'report.txt'), lines.join('\n') + '\n');
  console.log(`${LABEL}: ${lines.length} problems (${OUT})`);
  for (const l of lines) console.log('  ' + l);
})();

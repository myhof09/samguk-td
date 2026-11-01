// Promo capture (global edition, English UI): needs `npm run dev:global` on :5197; Playwright from D:/ai-game/_tools/pw. rec.cjs records the clips into store/videos/_raw, edit.py (ffmpeg from the TRELLIS venv) cuts trailer / shorts / reddit; shots.cjs = itch screenshots. Music: only our own ACE-Step tracks (no attribution).
// node rec.cjs <scenario|all>  -> raw/<name>.webm (1920x1080, English UI, global build) + raw/<name>.json (usable segments, seconds)
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('fs'), path = require('path');
const RAW = 'D:/ai-game/samguk-td/store/videos/_raw/';
fs.mkdirSync(RAW, { recursive: true });
const BASE = 'http://localhost:5197/';
const want = process.argv[2] || 'all';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function scene(name, url, fn) {
  if (want !== 'all' && want !== name) return;
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const dir = RAW + name + '_tmp';
  fs.rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'en-US', recordVideo: { dir, size: { width: 1920, height: 1080 } } });
  await ctx.addInitScript(() => { try { localStorage.setItem('samguk-lang', 'en'); const p = JSON.parse(localStorage.getItem('samguk-prefs') || '{}'); Object.assign(p, { music: 0, sfx: 0, reveal: true, reduceFlash: true, infoOpen: false, meterOpen: true }); localStorage.setItem('samguk-prefs', JSON.stringify(p)); } catch {} });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const segs = [];
  const api = {
    page,
    now: () => (Date.now() - t0) / 1000,
    seg: async (fn2) => { const a = api.now(); await fn2(); segs.push([+a.toFixed(2), +api.now().toFixed(2)]); },
    put: (key, cell) => page.evaluate(([k, c]) => { document.querySelector('#sbdef').value = k; document.querySelector('#sbcell').value = String(c); document.querySelector('#sbput').click(); }, [key, cell]),
    spawn: (what, n = 1) => page.evaluate(([w, k]) => { for (let i = 0; i < k; i++) document.querySelector(`[data-spawn="${w}"]`).click(); }, [what, n]),
    client: (code) => page.evaluate(`(async () => { const sc = window.__game.scene.getScene('game'); const c = sc.client; ${code} })()`),
    click: async (re, sel = '#hud button, .modal button') => { for (const e of await page.$$(sel)) { const t = ((await e.textContent()) || '').trim(); if (re.test(t)) { try { await e.click({ force: true, timeout: 800 }); return true; } catch {} } } return false; },
  };
  await page.goto(url, { waitUntil: 'networkidle' });
  await sleep(1800);
  await page.addStyleTag({ content: '#sandbox{display:none!important}' });
  await page.evaluate(() => { document.body.classList.remove('dev'); for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'New game') { const r = b.parentElement; if (r) r.style.display = 'none'; } window.dispatchEvent(new Event('resize')); });
  await sleep(700);
  try { await fn(api); } catch (e) { console.log(name, 'ERROR', String(e).slice(0, 200)); }
  await sleep(300);
  const v = page.video();
  await ctx.close();
  const out = RAW + name + '.webm';
  fs.copyFileSync(await v.path(), out);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.writeFileSync(RAW + name + '.json', JSON.stringify({ segs }));
  await browser.close();
  console.log(name, 'done', segs.map((s) => s.join('-')).join(' '), (fs.statSync(out).size / 1048576).toFixed(1) + ' MB');
}

const R2 = ['g:제갈량', 'g:주유', 'g:조조', 'g:여포', 'g:손권', 'g:하후돈', 'g:위연', 'g:감녕', 'g:태사자', 'g:손견', 'g:사마의', 'g:장료'];
const GENS = ['g:관우', 'g:조운', 'g:황충', 'g:제갈량', 'g:주유', 'g:조조', 'g:여포', 'g:마초', 'g:장비', 'g:유비', 'g:손권', 'g:하후돈'];

(async () => {
  // 1 summon: draws one by one, then a Legend reveal (found off-camera)
  await scene('summon', BASE + '?sandbox=1', async (a) => {
    await a.seg(async () => { for (let i = 0; i < 9; i++) { await a.page.keyboard.press('d'); await sleep(520); } await sleep(500); });
    await a.client("c.sim.units = [];");
    await sleep(600);
    // find a legend draw: with the clock stopped on screen? no: loop quickly, cut later
    const found = await a.page.evaluate(async () => {
      const c = window.__game.scene.getScene('game').client;
      for (let i = 0; i < 6000; i++) { c.sim.units = []; c.send({ t: 'draw', seat: 1 }); for (let k = 0; k < 3; k++) c.update(50); await new Promise((r) => setTimeout(r, 6)); if (document.querySelector('.announce .ann-legend, .announce .ann-ancient')) return i; }
      return -1;
    });
    console.log('legend after', found);
    await a.seg(async () => { await sleep(4200); });
  });

  // 2 merge selection: fill the barracks, press Merge, pick three, confirm
  await scene('merge', BASE + '?sandbox=1', async (a) => {
    await a.client("c.sim.units = [];");
    for (let i = 0; i < 9; i++) { await a.page.keyboard.press('d'); await sleep(110); }
    await sleep(1200);
    await a.seg(async () => {
      await a.click(/^Merge/); await sleep(900);
      const cells = [[160, 0], [208, 0], [256, 0], [304, 0], [352, 0], [400, 0], [448, 0], [496, 0], [544, 0]];
      // barracks row (1920x1080 stage = 1800x1080, 1.5x): cell i centre
      for (let i = 0; i < 9; i++) {
        const x = 120 + 90 * 0 + (160 + 48 * i - 0) * 1.5 + 0; const y = 467 * 1.5;
        await a.page.mouse.click(x - 120 + 120 - 0, y); await sleep(450);
        const txt = await a.page.evaluate(() => document.body.innerText);
        if (/Press OK to merge/.test(txt)) break;
      }
      await sleep(900); await a.click(/^OK$/); await sleep(1800);
    });
  });

  // 3 combo: Oath of the Peach Garden
  await scene('combo', BASE + '?sandbox=1', async (a) => {
    await a.put('g:조조', 6); await a.put('g:손견', 10); await a.put('g:관우', 14); await sleep(800);
    await a.seg(async () => { await a.put('g:장비', 20); await sleep(500); await a.put('g:유비', 25); await sleep(5200); });
  });

  // 4 weapon awakening
  await scene('awaken', BASE + '?sandbox=1', async (a) => {
    for (let i = 0; i < 8; i++) await a.put(GENS[i], 3 + i * 5);
    await a.spawn('normal:10'); await sleep(2500);
    await a.seg(async () => { await a.client("sc.awakenShow(0, '관우');"); await sleep(5500); });
  });

  // 5 mini-boss (round 50: Meng Huo)
  await scene('miniboss', BASE + '?sandbox=1', async (a) => {
    for (let i = 0; i < 10; i++) await a.put(R2[i], 2 + i * 4);
    await a.client("c.sim.round = 50;");
    await sleep(500);
    await a.seg(async () => { await a.spawn('boss:1'); await a.spawn('normal:10'); await sleep(9000); });
  });

  // 6 Chiyou (round 100)
  await scene('chiyou', BASE + '?sandbox=1', async (a) => {
    for (let i = 0; i < 12; i++) await a.put(R2[i], 2 + i * 3);
    await a.client("c.sim.round = 100;");
    await sleep(500);
    await a.seg(async () => { await a.spawn('boss:1'); await sleep(12000); });
  });

  // 7 end summary through the real lobby: draw, drag onto the field, play a few waves, surrender
  await scene('summary', BASE, async (a) => {
    const p = a.page;
    await p.click('#tgo', { force: true }); await sleep(1500); await p.click('#solo1', { force: true }); await sleep(2500);
    for (let i = 0; i < 12; i++) { await p.keyboard.press('d'); await sleep(80); }
    const spots = [[205, 165], [205, 213], [205, 261], [205, 309], [205, 357], [253, 357], [301, 357], [349, 357], [397, 357]];
    const k = 1.5, ox = 60; // stage offset in the 1920 viewport
    for (let i = 0; i < 9; i++) { const [tx, ty] = spots[i]; await p.mouse.move(ox + (160 + 48 * i) * k - 60 + 60, 467 * k); await p.mouse.down(); await p.mouse.move(ox + tx * k, ty * k, { steps: 8 }); await p.mouse.up(); await sleep(150); }
    for (let r = 0; r < 9; r++) { await a.click(/^Next wave/); await sleep(2600); }
    await a.click(/☰/); await sleep(300); await a.click(/Surrender/); await sleep(500); await a.click(/^Surrender$/);
    for (let i = 0; i < 20 && !(await p.$('.sgrid')); i++) await sleep(500);
    await a.seg(async () => { await sleep(5000); });
  });
})();

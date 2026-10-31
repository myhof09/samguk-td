// No HUD control covers another on phones (onestore): the bounding boxes of every visible button, the gold box, the
// top info bar, the name bar and the wave card, pairwise, at each phone size (and a tablet) - in a solo game and in
// a real 2-player co-op match (빠른 매칭: the chat tab, the name bar, the 공동 강화 tags appear there). Also: nothing
// sticks out of the screen. Screenshots: shots/phone/hud-<w>x<h>-<solo|coop>.png
//   node scripts/hudoverlap.cjs [url=http://localhost:5196]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'shots', 'phone');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [
  [915, 412, devices['Pixel 7 landscape']],
  [844, 390, devices['iPhone 13 landscape']],
  [932, 430, devices['iPhone 13 landscape']],
  [740, 360, devices['Pixel 7 landscape']],
  [640, 360, devices['Pixel 7 landscape']],
  [1024, 768, devices['Pixel 7 landscape']],
];
const results = [];

const overlaps = () => {
  const sel = '#hud button, #hud .phcol .col:not(.ups), #hud .topbar, #hud .namebar, #hud .infocard:not(.unitmode), .iostip';
  const els = [...document.querySelectorAll(sel)].filter((e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let x = e; x; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  });
  const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').filter(Boolean).slice(0, 2).join('.')}"${(e.textContent || '').trim().slice(0, 10)}"`;
  const bad = [];
  for (let i = 0; i < els.length; i++) {
    const a = els[i];
    const ra = a.getBoundingClientRect();
    if (ra.left < -1 || ra.top < -1 || ra.right > innerWidth + 1 || ra.bottom > innerHeight + 1) bad.push(`${name(a)} off the screen`);
    for (let j = i + 1; j < els.length; j++) {
      const b = els[j];
      if (a.contains(b) || b.contains(a)) continue;
      const rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 2 && h > 2) bad.push(`${name(a)} x ${name(b)} (${Math.round(w)}x${Math.round(h)})`);
    }
  }
  return { n: els.length, bad };
};

(async () => {
  const b = await chromium.launch();
  for (const [w, h, dev] of SIZES) {
    const mk = async (nick) => {
      const ctx = await b.newContext({ ...dev, defaultBrowserType: undefined, viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.goto(URL);
      await p.evaluate((n) => localStorage.setItem('samguk-nick', n), nick);
      await p.reload();
      await p.waitForSelector('#tgo', { timeout: 20000 });
      await p.tap('#tgo');
      await p.waitForSelector('#ohquick');
      return { ctx, p };
    };
    // solo
    const S = await mk('솔로');
    await S.p.tap('#ohsolo');
    await S.p.waitForFunction(() => window.td && window.td.sim && typeof window.__playRects === 'function', null, { timeout: 30000 });
    await S.p.evaluate(() => {
      window.td.sim.teams[window.td.team].gold = 300;
      for (let i = 0; i < 4; i++) window.td.send({ t: 'draw', seat: window.td.seat });
    });
    await sleep(2500);
    const rs = await S.p.evaluate(overlaps);
    results.push(!rs.bad.length);
    console.log(`${rs.bad.length ? 'FAIL' : 'PASS'} [${w}x${h} solo] ${rs.n} HUD boxes, overlaps: ${rs.bad.length ? rs.bad.join(' | ') : 'none'}`);
    await S.p.screenshot({ path: path.join(OUT, `hud-${w}x${h}-solo.png`) });
    await S.ctx.close();
    // a real co-op match
    const A = await mk(`가${w}`);
    const B = await mk(`나${w}`);
    await A.p.tap('#ohquick');
    await sleep(300);
    await B.p.tap('#ohquick');
    await A.p.waitForFunction(() => window.td && window.td.netStarted && typeof window.__playRects === 'function', null, { timeout: 30000 });
    await sleep(3000);
    const rc = await A.p.evaluate(overlaps);
    results.push(!rc.bad.length);
    console.log(`${rc.bad.length ? 'FAIL' : 'PASS'} [${w}x${h} 2인 협동] ${rc.n} HUD boxes, overlaps: ${rc.bad.length ? rc.bad.join(' | ') : 'none'}`);
    await A.p.screenshot({ path: path.join(OUT, `hud-${w}x${h}-coop.png`) });
    await A.ctx.close();
    await B.ctx.close();
  }
  const pass = results.filter(Boolean).length;
  console.log(JSON.stringify({ passed: pass, of: results.length }));
  await b.close();
  process.exit(pass === results.length ? 0 : 1);
})();

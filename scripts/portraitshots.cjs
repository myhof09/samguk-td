// Portrait phone screenshots of the title, the lobby and a solo practice game at three phone sizes (global edition, en),
// with a fake status bar / gesture bar inset (window.__insets, as an edge-to-edge browser would report).
//   node scripts/portraitshots.cjs <label> [url=http://localhost:5197] [lang=en]  -> shots/portrait/<label>-<screen>-<w>x<h>.png
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const LABEL = process.argv[2] ?? 'now';
const URL = process.argv[3] ?? 'http://localhost:5197';
const LANG = process.argv[4] ?? 'en';
const OUT = path.join(__dirname, '..', 'shots', 'portrait');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [
  [360, 640],
  [360, 800],
  [412, 915],
];
const INSETS = process.env.NOINSETS ? null : { l: 0, r: 0, t: 24, b: 16 };

(async () => {
  const b = await chromium.launch();
  for (const [w, h] of SIZES) {
    const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await ctx.addInitScript(([ins, lang]) => {
      if (ins) window.__insets = ins;
      if (window.location.search.includes('box')) window.__showBox = true;
      try {
        localStorage.setItem('samguk-lang', lang);
      } catch {}
    }, [INSETS, LANG]);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 30000 });
    await sleep(1500);
    await p.screenshot({ path: path.join(OUT, `${LABEL}-title-${w}x${h}.png`) });
    await p.tap('#tgo');
    await sleep(3000);
    // sample rooms (dev server: src/game/lobby.ts __lobbyRooms) so the room rows show
    await p.evaluate(() => window.__lobbyRooms?.([
      { room: 2, round: 66, playing: true, seated: 1, freeSeats: 0, spectators: 0, names: ['A'], mode: 'solo' },
      { room: 5, round: 0, playing: false, seated: 1, freeSeats: 1, spectators: 0, names: ['B', ''] },
      { room: 7, round: 23, playing: true, seated: 3, freeSeats: 1, spectators: 0, names: ['a', 'b', 'c', ''], mode: 4, easy: true },
      { room: 8, round: 41, playing: true, seated: 2, freeSeats: 0, spectators: 2, names: ['x', 'y'], mode: 'vs' },
    ]));
    await sleep(400);
    await p.screenshot({ path: path.join(OUT, `${LABEL}-lobby-${w}x${h}.png`) });
    const solo = await p.$('#solo');
    if (solo) await solo.tap();
    await p.waitForFunction(() => window.td && window.td.sim && document.querySelector('#game canvas'), null, { timeout: 30000 });
    await sleep(800);
    await p.evaluate(() => {
      const td = window.td;
      td.holdUntil = performance.now() + 600000;
      td.sim.teams[td.team].gold = 200;
      for (let i = 0; i < 6; i++) td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(2500);
    await p.screenshot({ path: path.join(OUT, `${LABEL}-game-${w}x${h}.png`) });
    const cam = await p.evaluate(() => window.__cam);
    const [f0, f1] = cam.free, H = cam.world[1], fh = f1 - f0;
    const above = Math.max(0, -f0), below = Math.max(0, f1 - H);
    console.log(`${w}x${h} zoom ${cam.zoom.toFixed(3)} filler above ${((above / fh) * 100).toFixed(0)}% below ${((below / fh) * 100).toFixed(0)}% (of the free height) view x ${cam.view}`);
    await ctx.close();
  }
  await b.close();
})();

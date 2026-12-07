// 증강 개인 on a phone (iPhone 13 emulation): tap-select + tap-move and a drag both move the general (reads the sim's unit cell; dev server on :5241).
//   node scripts/aug-touch.cjs
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => { const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'] }); const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto('http://localhost:5241/?aug', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('.augtile'); await p.click('.augtile'); await p.click('.augpick .hero'); await sleep(3500);
await p.click('.augslot.mid .augcard').catch(() => {}); await sleep(2500);
const gen = async () => (await p.evaluate(() => window.__augUnits())).filter((u) => u.def.startsWith('g:'));
console.log('start', JSON.stringify(await gen()));
const lp = async () => p.evaluate(() => JSON.stringify(window.__lastPress));
// tap select, then tap a cell
await p.touchscreen.tap(120, 325); await sleep(300); console.log('after tap1', await lp());
await p.touchscreen.tap(250, 325); await sleep(500); console.log('after tap2', await lp(), JSON.stringify(await gen()));
// drag back
const cdp = await ctx.newCDPSession(p);
const drag = async (x0, y0, x1, y1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }] }); await sleep(40); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
await drag(250, 325, 120, 325); await sleep(500); console.log('after drag', await lp(), JSON.stringify(await gen()));
await p.screenshot({ path: 'drafts/touch-end.png' });
await b.close(); })();

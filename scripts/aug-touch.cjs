// 증강 개인 on a phone (iPhone 13 emulation, safe-area insets, a visible height): the offer panel fits the visible area, a tap on a
// side card centres it (the next tap on the centred card picks), then tap-select + tap-move and a drag move the general (the sim's
// unit cell is read). Dev server on :5241.   node scripts/aug-touch.cjs [width height insetTop insetBottom]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [W, H, IT, IB] = [393, 660, 47, 34].map((d, i) => Number(process.argv[2 + i] ?? d));
let bad = 0;
const ok = (c, m) => (console.log(c ? 'ok  ' : 'FAIL', m), c || bad++);
(async () => { const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: W, height: H } }); const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: IT, bottom: IB, left: 0, right: 0 } }).catch(() => {});
if (process.env.THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE) }); // (a slow phone: the auto quality steps down by itself)
await p.goto('http://localhost:5241/?aug' + (process.env.TOUCHDEBUG ? '&touchdebug' : ''), { waitUntil: 'domcontentloaded' });
await p.waitForSelector('.augtile'); await p.click('.augtile'); await p.click('.augpick .hero'); await sleep(3500);
await p.screenshot({ path: `drafts/touch-${W}x${H}-offer.png` });
if (process.env.THROTTLE) { await sleep(Number(process.env.WAIT ?? 12000)); console.log('quality', await p.evaluate(() => JSON.stringify(window.__augQ))); }
const panel = await p.evaluate(() => { const r = document.querySelector('.augcards').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, vv: visualViewport.height }; });
console.log(JSON.stringify(panel));
ok(panel.top >= 0 && panel.bottom <= panel.vv - IB + 6 && panel.left >= -1 && panel.right <= W + 1, `offer panel inside the visible area (${Math.round(panel.top)}..${Math.round(panel.bottom)} of ${Math.round(panel.vv - IB)})`);
const parts = await p.evaluate(() => ['.augtimer', '.augrr', '.augslot.mid .augcard'].map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [s, Math.round(r.top), Math.round(r.bottom)]; }));
ok(parts.every((x) => x && x[2] <= panel.vv - IB + 6), 'timer / reroll / centred card all above the home bar ' + JSON.stringify(parts));
// a side card: the first tap centres it, it does not pick
const side = await p.evaluate(() => { const s = [...document.querySelectorAll('.augslot')].find((e) => !e.classList.contains('mid')); const r = s.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
await p.touchscreen.tap(Math.max(8, Math.min(W - 8, side[0])), side[1]); await sleep(900);
const mids = await p.evaluate(() => ({ off: !!document.querySelector('.augcards') && getComputedStyle(document.querySelector('.augcards')).display !== 'none', mid: (() => { const m = document.querySelector('.augslot.mid').getBoundingClientRect(); const r = document.querySelector('.augrow').getBoundingClientRect(); return Math.round(m.left + m.width / 2 - (r.left + r.width / 2)); })() }));
ok(mids.off && Math.abs(mids.mid) <= 3, `a tap on a side card centred it, not picked (offset ${mids.mid}px)`);
await p.touchscreen.tap(W / 2, await p.evaluate(() => { const r = document.querySelector('.augslot.mid .augcard').getBoundingClientRect(); return r.y + r.height / 2; })); await sleep(2500);
const picked = await p.evaluate(() => getComputedStyle(document.querySelector('.augcards')).display === 'none');
ok(picked, 'a tap on the centred card picks it');
const gen = async () => (await p.evaluate(() => window.__augUnits())).find((u) => u.def.startsWith('g:'));
const lp = async () => JSON.parse(await p.evaluate(() => JSON.stringify(window.__lastPress)));
let at = null;
for (let y = 120; y < H - 60 && !at; y += 20) for (let x = 20; x < W - 20 && !at; x += 20) { await p.touchscreen.tap(x, y); await sleep(45); const l = await lp(); if (l && l.unit === 1 && l.exact) at = [x, y]; }
ok(!!at, 'the general is hit-testable at ' + JSON.stringify(at));
const c0 = (await gen()).cell;
await p.touchscreen.tap(at[0], at[1]); await sleep(200); await p.touchscreen.tap(Math.min(W - 30, at[0] + 100), at[1]); await sleep(400);
const c1 = (await gen()).cell; ok(c1 !== c0, `tap-select + tap-move: cell ${c0} -> ${c1}`);
// the hit test and the drawn general agree: the cell under the tap is the one the general ends on
const tapped = (await lp()).exact; ok(tapped && tapped.cell === c1, `the tapped cell (${tapped && tapped.cell}) is where the general stands (${c1})`);
const pos = await p.evaluate(() => 0);
const mv = async (x0, y0, x1, y1) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / 8, y: y0 + ((y1 - y0) * i) / 8 }] }); await sleep(40); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
await mv(Math.min(W - 30, at[0] + 100), at[1], at[0], at[1]); await sleep(500);
const c2 = (await gen()).cell; ok(c2 !== c1, `drag: cell ${c1} -> ${c2}`);
await p.screenshot({ path: `drafts/touch-${W}x${H}-after.png` });
await b.close(); console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0); })();

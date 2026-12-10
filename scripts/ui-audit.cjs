// UI audit: opens every screen and popup of a dev build, clicks each toggle / tab, saves a screenshot after each step
// and lists every visible control that is not one of the shared UI components (docs/ui-kit.md).
//   node scripts/ui-audit.cjs [url=http://localhost:5190] [label=web]   -> shots/ui-audit/<label>/*.png + report.json
// Needs the dev server (npm run dev / dev:one / dev:global) and, for spectating, the room server (npm run dev:room).
// shots/ is not committed.
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5190';
const LABEL = process.argv[3] ?? 'web';
const OUT = path.join(__dirname, '..', 'shots', 'ui-audit', LABEL);
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { url: URL, steps: [], offKit: {}, errors: [], sizeErr: {} };

// the shared components (docs/ui-kit.md): a control is "in the kit" when it has one of these classes
const KIT = ['wbtn', 'icon', 'linkbtn', 'tgl', 'uisel', 'uirange', 'tile', 'hero', 'ssort']; // (ssort: the hidden radios of a segmented pair)

let n = 0;
async function shot(p, name) {
  const file = `${String(++n).padStart(3, '0')}-${name}.png`;
  await p.screenshot({ path: path.join(OUT, file) }).catch((e) => report.errors.push(`${name}: ${e.message}`));
  // every visible control that bypasses the kit
  const off = await p
    .evaluate((KIT) => {
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
      };
      const els = [...document.querySelectorAll('button, select, input[type=checkbox], input[type=radio], input[type=range]')].filter(vis);
      return els
        .filter((e) => !KIT.some((k) => e.classList.contains(k)))
        .map((e) => `${e.tagName.toLowerCase()}${e.type && e.tagName === 'INPUT' ? `[${e.type}]` : ''}.${[...e.classList].join('.') || '(none)'} "${(e.textContent || e.value || '').trim().slice(0, 16)}"`);
    }, KIT)
    .catch(() => []);
  for (const o of off) (report.offKit[o] ??= []).push(file);
  report.steps.push(file);
  // phones in a game: every visible button is L, M or S high (docs/ui-kit.md "Sizes", the --btn-* variables)
  const bad = await p
    .evaluate(() => {
      const root = document.documentElement;
      if (!root.classList.contains('phonecam') || document.body.classList.contains('in-lobby') || document.body.classList.contains('on-title')) return [];
      const cs = getComputedStyle(root);
      const sizes = ['--btn-l', '--btn-m', '--btn-s'].map((v) => parseFloat(cs.getPropertyValue(v)));
      if (sizes.some((v) => !(v > 0))) return ['(no --btn-* sizes)'];
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        const st = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none' && r.bottom > 0 && r.top < innerHeight;
      };
      return [...document.querySelectorAll('#hud button, #game button, .duel-panel button, body > .resultmodal button')]
        .filter((e) => vis(e) && !e.closest('.devstrip'))
        .map((e) => [e, e.getBoundingClientRect()])
        // L or M high, or S: square (a text button never passes as S)
        .filter(([, r]) => !(Math.abs(sizes[0] - r.height) <= 1 || Math.abs(sizes[1] - r.height) <= 1 || (Math.abs(sizes[2] - r.height) <= 1 && Math.abs(r.width - r.height) <= 1)))
        .map(([e, r]) => `${e.className} "${e.textContent.trim().slice(0, 12)}" ${r.width.toFixed(0)}x${r.height.toFixed(1)}px`);
    })
    .catch(() => []);
  for (const b of bad) (report.sizeErr[b] ??= []).push(file);
}
async function step(p, name, f) {
  try {
    await f();
    await sleep(350);
    await shot(p, name);
  } catch (e) {
    // (the first line, and why Playwright waited: "... intercepts pointer events", "element is not stable", "not attached")
    const why = String(e.message).split('\n').filter((l) => /intercepts|not stable|not attached|not visible|detached/.test(l)).pop()?.trim().slice(0, 160);
    report.errors.push(`${name}: ${String(e.message).split('\n')[0]}${why ? ` (${why})` : ''}`);
  }
}
/** Click every button matching `sel` inside `scope` one by one (tabs, toggles, chips), a screenshot after each. */
async function clickEach(p, scope, sel, name, max = 12) {
  const items = p.locator(`${scope} ${sel}`);
  const k = Math.min(max, await items.count().catch(() => 0));
  for (let i = 0; i < k; i++) {
    const b = items.nth(i);
    if (!(await b.isVisible().catch(() => false)) || (await b.isDisabled().catch(() => true))) continue;
    await step(p, `${name}-${i}`, () => b.click({ timeout: 6000 })); // (2 s was too tight: a click waits for two still frames, slow under software rendering - random steps timed out)
  }
}
const closeModals = (p) => p.evaluate(() => document.querySelectorAll('.modal').forEach((m) => (m.style.display = 'none')));
const removeModals = (p) => p.evaluate(() => document.querySelectorAll('.modal:not(#hud *)').forEach((m) => m.remove()));

async function title(p, tag) {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForSelector('#tgo', { timeout: 20000 });
  await sleep(1500);
  await shot(p, `${tag}title`);
  const dock = async (label, name, inner) => {
    const b = p.locator('.tdockbtn', { hasText: label }).first();
    if (!(await b.count())) return;
    await step(p, `${tag}${name}`, () => b.click());
    if (inner) await inner();
    await removeModals(p);
  };
  await dock('설정', 'settings', () => clickEach(p, '.modal', '.tgl', `${tag}settings-tgl`));
  await dock('크레딧', 'credits');
  await dock('패치', 'patchnotes');
  await dock('게임 방법', 'manual', () => clickEach(p, '.modal', '.mtabs .wbtn', `${tag}manual-tab`, 8));
  await dock('도감', 'codex', async () => {
    await clickEach(p, '.modal', '.cxtabs .wbtn', `${tag}codex-tab`);
    await clickEach(p, '.modal', '.cxf', `${tag}codex-filter`, 6);
  });
  await dock('업적', 'achievements');
  await dock('랭킹', 'ranking', () => records(p, `${tag}ranking`));
}

async function records(p, tag) {
  await sleep(800);
  await clickEach(p, '.recwin', '.rectabs .wbtn', `${tag}-tab`);
  await clickEach(p, '.recwin', '.rectabs .wbtn', `${tag}-tab0`, 1);
  await clickEach(p, '.recwin', '.recbar .wbtn', `${tag}-bar`);
  // game details: the first listed game (needs the room server's records)
  const li = p.locator('.recwin li[data-at], .recwin [data-at]').first();
  if (await li.count()) await step(p, `${tag}-gamedetail`, () => li.click());
}

async function lobby(p, tag) {
  await enter(p);
  // OneStore: the home menu first
  if (await p.locator('.ohbtn, .ohmode').first().count()) {
    await shot(p, `${tag}onehome`);
  }
  await shot(p, `${tag}lobby`);
  await clickEach(p, '#lobby', '.lmusic button', `${tag}music`, 4);
  const mk = p.locator('#mkroom');
  if (await mk.count()) {
    await step(p, `${tag}mkroom`, () => mk.click());
    await clickEach(p, '#lobby', '#mkpick .diffchips .wbtn, #mkpick .ldiff .wbtn', `${tag}mkroom-diff`, 4);
    // (close it: the phone sheet's ✕, or 취소)
    await p.evaluate(() => { const x = document.querySelector('#mkpick .mkx') || [...document.querySelectorAll('#mkpick button')].find((b) => b.textContent.trim() === '취소'); x?.click(); });
  }
  const daily = p.locator('#dailygo');
  if (await daily.count()) {
    await step(p, `${tag}daily`, () => daily.click());
    await removeModals(p);
  }
  for (const id of ['#myrec', '#hof']) {
    const b = p.locator(id);
    if (await b.count()) {
      await step(p, `${tag}${id.slice(1)}`, () => b.click());
      await records(p, `${tag}${id.slice(1)}`);
      await removeModals(p);
    }
  }
}

async function enter(p) {
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForSelector('#tgo', { timeout: 20000 });
  await sleep(1200);
  await p.click('#tgo');
  await sleep(2500);
}

async function game(p, tag) {
  await enter(p);
  const solo = p.locator('#solo, #ohsolo').first();
  await solo.click();
  await p.waitForFunction(() => window.td && window.td.sim && document.querySelector('#game canvas'), null, { timeout: 20000 });
  await sleep(1200);
  await p.evaluate(() => {
    const td = window.td;
    td.sim.teams[td.team].gold = 300;
    for (let i = 0; i < 9; i++) td.send({ t: 'draw', seat: td.seat });
  });
  await sleep(800);
  await shot(p, `${tag}hud`);
  const x2 = p.locator('.x2btn');
  if (await x2.isVisible().catch(() => false)) {
    await step(p, `${tag}x2-on`, () => x2.click());
    await step(p, `${tag}x2-off`, () => x2.click());
  }
  await clickEach(p, '#hud', '.hudtabs .wbtn', `${tag}hudtab`, 6);
  await clickEach(p, '#hud', '.meter .mtabs > *', `${tag}meter-tab`, 4);
  const merge = p.locator('.mergebtn');
  if (await merge.isEnabled().catch(() => false)) {
    await step(p, `${tag}merge-on`, () => merge.click());
    await step(p, `${tag}merge-off`, () => merge.click());
  }
  // phones: the 강화 pop-up beside the left column
  const upT = p.locator('#hud .uptoggle');
  if (await upT.isVisible().catch(() => false)) {
    await step(p, `${tag}ups`, () => upT.click());
    await upT.click().catch(() => {});
  }
  // a unit's card
  await step(p, `${tag}unitcard`, () => p.evaluate(() => {
    const td = window.td;
    const u = td.sim.units.find((x) => x.team === td.team);
    if (u) td.selected = u.id;
  }));
  await p.evaluate(() => (window.td.selected = null));
  const menu = p.locator('#hud .menubtn');
  if (await menu.count()) {
    await step(p, `${tag}menu`, () => menu.click());
    const gear = p.locator('#hud .hmenu .wbtn', { hasText: '설정' }).first();
    if (await gear.count()) {
      await step(p, `${tag}ingame-settings`, () => gear.click());
      await clickEach(p, '.modal', '.tgl, .setrow .wbtn:not(.act)', `${tag}ingame-settings-btn`, 10);
      await closeModals(p);
    }
    if (await p.locator('#hud .hmenu').isVisible().catch(() => false)) await menu.click();
  }
  const team = p.locator('.teamviewbtn');
  if (await team.isVisible().catch(() => false)) {
    await step(p, `${tag}teamview`, () => team.click());
    await team.click();
  }
  // the end: the castle falls -> the summary
  await p.evaluate(() => {
    window.td.paused = false; // (the settings step may have pressed 일시정지)
    const s = window.td.sim;
    s.castleHp = 0;
    if (s.castles) s.castles = s.castles.map(() => 0);
  });
  await p.waitForSelector('.resultmodal', { timeout: 15000 }).catch(() => {});
  await sleep(800);
  await shot(p, `${tag}summary`);
  await clickEach(p, '.resultmodal', '.ssortbtns label', `${tag}summary-sort`, 4);
  await clickEach(p, '.resultmodal', '.wbtn:not(.primary)', `${tag}summary-btn`, 3);
}

/** 일기토: the dev test (?solo&duel) opens one at round 35 - the prompt with its 시작 / 거절. */
async function duel(p, tag) {
  const u = new globalThis.URL(URL);
  u.search = '?solo&duel=mix&round=35';
  await p.goto(u.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => { const e = document.querySelector('.duel-panel'); return e && !e.hidden; }, null, { timeout: 30000 });
  await sleep(1500);
  await shot(p, `${tag}duel`);
}

async function spectate(b) {
  // a 1인 room on the room server played by page A, watched by page B
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const a = await ctx.newPage();
  try {
    await a.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await a.waitForSelector('#tgo');
    await a.click('#tgo');
    await sleep(2500);
    await a.click('#mkroom');
    await sleep(400);
    await a.locator('#mkpick [data-mode="solo"]').first().click();
    await sleep(800);
    const mk = a.locator('.lmkgo');
    if (await mk.count()) await mk.click();
    await a.waitForSelector('#go:not([disabled])', { timeout: 15000 });
    await a.click('#go');
    await sleep(4000);
    const v = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await v.goto(URL, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await v.waitForSelector('#tgo');
    await v.click('#tgo');
    await sleep(3000);
    const live = v.locator('.roomcard.playing .rgo:not([disabled])').first();
    await ((await live.count()) ? live : v.locator('.rgo:not([disabled])').first()).click();
    await sleep(6000);
    await shot(v, 'spectate');
    const team = v.locator('.teamviewbtn');
    if (await team.isVisible().catch(() => false)) await step(v, 'spectate-teamview', () => team.click());
  } catch (e) {
    report.errors.push(`spectate: ${String(e.message).split('\n')[0]}`);
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // each section on a fresh page (a section may leave a game running): desktop, then phone landscape
  // PHONE_ONLY=1 runs the phone presets below (PHONE_W / PHONE_H: one size); DESK_ONLY=1 the desktop pass only.
  const android = devices['Galaxy S9+'] ?? devices['Pixel 7'];
  const iphone = devices['iPhone 15'] ?? devices['iPhone 13'];
  // phones are portrait only (2026-11-20): portrait presets, safe areas simulated (the island / notch on top, the
  // home indicator at the bottom; src/game/stage.ts reads window.__insets in tests)
  const PRESETS = [
    { w: 360, h: 740, dev: android, ins: { l: 0, r: 0, t: 24, b: 0 } },
    { w: 393, h: 852, dev: iphone, ins: { l: 0, r: 0, t: 59, b: 34 } },
    { w: 430, h: 932, dev: iphone, ins: { l: 0, r: 0, t: 59, b: 34 } },
  ];
  let preset = process.env.PHONE_W ? { w: Number(process.env.PHONE_W), h: Number(process.env.PHONE_H ?? 360), dev: android } : PRESETS[0];
  const page = async (phone) => {
    const ctx = await b.newContext(phone ? { ...preset.dev, viewport: { width: preset.w, height: preset.h }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    if (phone && preset.ins) await ctx.addInitScript((ins) => (window.__insets = ins), preset.ins);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => report.errors.push(`pageerror: ${e.message}`));
    return p;
  };
  // one section at a time, its page closed after (a game left running in a page slows every later one)
  const safe = async (name, f, phone) => {
    const p = phone === undefined ? null : await page(phone);
    try {
      await f(p);
    } catch (e) {
      report.errors.push(`${name}: ${String(e.message).split('\n')[0]}`);
    }
    await p?.context().close().catch(() => {});
  };
  const runs = process.env.DESK_ONLY ? [{ phone: false }] : process.env.PHONE_ONLY ? (process.env.PHONE_W ? [preset] : PRESETS).map((p) => ({ phone: true, p })) : [{ phone: false }, { phone: true, p: preset }];
  for (const { phone, p: pr } of runs) {
    if (pr) preset = pr;
    const tag = phone ? `phone${pr.w}-` : '';
    await safe(`${tag}title`, (p) => title(p, tag), phone);
    await safe(`${tag}lobby`, (p) => lobby(p, tag), phone);
    await safe(`${tag}game`, (p) => game(p, tag), phone);
    await safe(`${tag}duel`, (p) => duel(p, tag), phone);
  }
  if (!process.env.PHONE_ONLY && !process.env.DESK_ONLY) await safe('spectate', () => spectate(b));
  await b.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  console.log(`${report.steps.length} screenshots in ${OUT}`);
  console.log(`errors: ${report.errors.length}`);
  for (const e of report.errors) console.log('  !', e);
  // controls outside the kit, by class (the text of one example)
  const by = {};
  for (const [k, v] of Object.entries(report.offKit)) {
    const c = k.split(' "')[0];
    by[c] ??= { n: new Set(), ex: k };
    v.forEach((x) => by[c].n.add(x));
  }
  const sizeErr = Object.entries(report.sizeErr);
  console.log(`in-game buttons outside the L / M / S sizes: ${sizeErr.length}`);
  for (const [b, f] of sizeErr) console.log(`  ! ${b}  (${f[0]}${f.length > 1 ? ` +${f.length - 1}` : ''})`);
  if (sizeErr.length) process.exitCode = 1;
  console.log('controls outside the kit:');
  for (const [c, o] of Object.entries(by).sort((x, y) => y[1].n.size - x[1].n.size)) console.log(`  ${String(o.n.size).padStart(3)} screens  ${c}  e.g. ${o.ex.split(' "')[1]?.replace(/"$/, '') ?? ''}`);
})();

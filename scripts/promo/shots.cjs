const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const OUT = 'D:/ai-game/samguk-td/store/itch/';
const which = process.argv[2] || 'all';
(async () => {
  const browser = await chromium.launch();
  const mk = async (url) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
    await ctx.addInitScript(() => { try { localStorage.setItem('samguk-lang', 'en'); const p = JSON.parse(localStorage.getItem('samguk-prefs') || '{}'); p.music = 0; p.sfx = 0; p.reveal = true; p.reduceFlash = true; localStorage.setItem('samguk-prefs', JSON.stringify(p)); } catch {} });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle' }); await page.waitForTimeout(2000);
    await page.addStyleTag({ content: '#sandbox{display:none!important}' });
    await page.evaluate(() => { document.body.classList.remove('dev'); for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === 'New game') { const r = b.parentElement; if (r) r.style.display = 'none'; } window.dispatchEvent(new Event('resize')); });
    await page.waitForTimeout(600);
    return page;
  };
  const put = (page, key, cell) => page.evaluate(([k, c]) => { document.querySelector('#sbdef').value = k; document.querySelector('#sbcell').value = String(c); document.querySelector('#sbput').click(); }, [key, cell]);
  const spawn = (page, what, n = 1) => page.evaluate(([w, k]) => { for (let i = 0; i < k; i++) document.querySelector(`[data-spawn="${w}"]`).click(); }, [what, n]);
  const shot = (page, name) => page.screenshot({ path: OUT + name });

  if (which === 'all' || which === '1') { // battle
    const p = await mk('http://localhost:5197/?sandbox=1');
    const gens = ['g:관우', 'g:조운', 'g:황충', 'g:제갈량', 'g:주유', 'g:조조', 'g:여포', 'g:마초', 'g:장비', 'g:유비', 'g:손권', 'g:하후돈'];
    gens.forEach(() => 0);
    for (let i = 0; i < gens.length; i++) await put(p, gens[i], 3 + i * 4 + (i % 2));
    await spawn(p, 'normal:10'); await spawn(p, 'elite:4'); await spawn(p, 'legend:2');
    await p.waitForTimeout(3300); await shot(p, '1-battle.png');
  }
  if (which === 'all' || which === '2') { // gacha reveal
    const p = await mk('http://localhost:5197/?sandbox=1');
    const found = await p.evaluate(async () => {
      const c = window.__game.scene.getScene('game').client;
      const seen = () => document.querySelector('.announce .ann-legend, .announce .ann-ancient');
      for (let i = 0; i < 6000; i++) {
        c.sim.units = [];
        c.send({ t: 'draw', seat: 1 });
        for (let k = 0; k < 3; k++) c.update(50);
        await new Promise((r) => setTimeout(r, 6));
        if (seen()) return i;
      }
      return -1;
    });
    await p.waitForTimeout(1000); await shot(p, '2-gacha.png'); console.log('gacha reveal after draws:', found);
  }
  if (which === 'all' || which === '3') { // combo / oath
    const p = await mk('http://localhost:5197/?sandbox=1');
    for (let i = 0; i < 14; i++) { await p.keyboard.press('d'); await p.waitForTimeout(80); }
    await put(p, 'g:관우', 9); await put(p, 'g:장비', 13); await put(p, 'g:유비', 17);
    await p.waitForTimeout(900); await shot(p, '3-combo.png');
  }
  if (which === 'all' || which === '4') { // boss
    const p = await mk('http://localhost:5197/?sandbox=1');
    const gens = ['g:관우', 'g:조운', 'g:황충', 'g:제갈량', 'g:주유', 'g:조조', 'g:여포', 'g:마초'];
    for (let i = 0; i < gens.length; i++) await put(p, gens[i], 4 + i * 5);
    await p.evaluate(() => { const sc = window.__game.scene.getScene('game'); sc.client.sim.round = 90; });
    await p.waitForTimeout(400); await spawn(p, 'boss:1'); await spawn(p, 'normal:10');
    await p.waitForTimeout(8500); await shot(p, '4-boss.png');
  }
  if (which === 'all' || which === '5') { // end summary
    const p = await mk('http://localhost:5197/');
    await p.click('#tgo', { force: true }); await p.waitForTimeout(1500); await p.click('#solo1', { force: true }); await p.waitForTimeout(2500);
    const click = async (re) => { const els = await p.$$('#hud button, .modal button'); for (const e of els) { const t = ((await e.textContent()) || '').trim(); if (re.test(t)) { try { await e.click({ force: true, timeout: 800 }); return true; } catch {} } } return false; };
    for (let i = 0; i < 12; i++) { await p.keyboard.press('d'); await p.waitForTimeout(80); }
    const spots = [[205, 165], [205, 213], [205, 261], [205, 309], [205, 357], [253, 357], [301, 357], [349, 357], [397, 357]];
    for (let i = 0; i < 9; i++) { const [tx, ty] = spots[i]; await p.mouse.move(160 + 48 * i, 467); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); }
    for (let r = 0; r < 9; r++) { await click(/^Next wave/); await p.waitForTimeout(2600); }
    await click(/☰/); await p.waitForTimeout(300); await click(/Surrender/); await p.waitForTimeout(500); await click(/^Surrender$/); await p.waitForTimeout(1500);
    for (let i = 0; i < 20 && !(await p.$('.sgrid')); i++) await p.waitForTimeout(500);
    console.log('summary present', !!(await p.$('.sgrid'))); await p.waitForTimeout(1200); await shot(p, '5-summary.png');
  }
  await browser.close();
})();

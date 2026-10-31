// What the onestore edition sends, measured (for the privacy policy and ONE store's data-collection form): a whole
// session on a phone - title, 내 기록, 랭킹, 혼자 하기, then a real 빠른 매칭 match with a chat line - recording every host
// contacted, every WebSocket URL (its parameter names) and the kinds of messages the browser sends, and every HTTP
// request to the game's own server. Prints a summary; nothing is stored.
//   node scripts/privacyaudit.cjs [url=http://localhost:5196]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5196';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const phone = { ...devices['Pixel 7 landscape'], defaultBrowserType: undefined, viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true };
  const hosts = new Map();
  const http = new Set();
  const wsUrls = new Set();
  const sent = new Map(); // ws path -> message kinds -> example
  const watch = (p) => {
    p.on('request', (r) => {
      const u = new globalThis.URL(r.url());
      hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1);
      if (/\/api\/|:8789/.test(r.url()) && !/\.(js|css|png|webp|ogg|mp3|json|woff2?)$/.test(u.pathname)) http.add(`${r.method()} ${u.pathname}${u.search ? ' ?' + [...u.searchParams.keys()].join('&') : ''}${r.postData() ? ' body ' + Object.keys(JSON.parse(r.postData() || '{}')).join(',') : ''}`);
    });
    p.on('websocket', (ws) => {
      const u = new globalThis.URL(ws.url());
      wsUrls.add(`${u.host}${u.pathname} ?${[...u.searchParams.keys()].join('&')}`);
      ws.on('framesent', (f) => {
        try {
          const m = JSON.parse(String(f.payload));
          const k = `${u.pathname} ${m.t}`;
          if (!sent.has(k)) sent.set(k, Object.keys(m).join(','));
        } catch {
          /* binary */
        }
      });
    });
  };
  const open = async (nick) => {
    const ctx = await b.newContext(phone);
    const p = await ctx.newPage();
    watch(p);
    await p.goto(URL);
    await p.evaluate((n) => localStorage.setItem('samguk-nick', n), nick);
    await p.reload();
    await p.waitForSelector('#tgo', { timeout: 20000 });
    return { ctx, p };
  };
  const A = await open('감사가');
  const B = await open('감사나');
  // title windows: 랭킹, then home: 내 기록
  await A.p.tap('#trec').catch(() => {});
  await sleep(1500);
  await A.p.keyboard.press('Escape');
  await A.p.tap('#tgo');
  await A.p.waitForSelector('#ohquick');
  await A.p.tap('#ohrec').catch(() => {});
  await sleep(1500);
  await A.p.keyboard.press('Escape');
  await sleep(300);
  // a real match + a chat line
  await B.p.tap('#tgo');
  await B.p.waitForSelector('#ohquick');
  await A.p.tap('#ohquick');
  await sleep(300);
  await B.p.tap('#ohquick');
  await A.p.waitForFunction(() => window.td && window.td.netStarted, null, { timeout: 30000 });
  await sleep(1500);
  const chatOk = await A.p.evaluate(() => {
    const i = document.querySelector('#hud input[type=text], #hud .chatin input, #hud textarea, #hud input:not([type])');
    return !!i;
  });
  const sentChat = await A.p.evaluate(() => {
    const tab = [...document.querySelectorAll('#hud button')].find((b) => b.textContent.includes('채팅'));
    tab?.click();
    return !!tab;
  });
  await sleep(400);
  // (the chat panel may be folded on a phone: type into its box directly)
  await A.p.evaluate(() => {
    const i = document.querySelector('#hud input.chatin');
    if (!i) return;
    i.value = '안녕하세요';
    i.dispatchEvent(new Event('input', { bubbles: true }));
    i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await sleep(1500);
  const got = await B.p.evaluate(() => document.body.innerText.includes('안녕하세요'));
  console.log('chat present in rooms:', sentChat || chatOk, '| the partner received the line:', got);
  console.log('\nhosts contacted:', JSON.stringify([...hosts.entries()]));
  console.log('\nWebSocket URLs (parameter names):');
  for (const u of wsUrls) console.log(' ', u);
  console.log('\nmessages the browser sends (kind: fields):');
  for (const [k, v] of [...sent.entries()].sort()) console.log(' ', k, ':', v);
  console.log('\nHTTP requests to the game server:');
  for (const h of http) console.log(' ', h);
  await b.close();
})();

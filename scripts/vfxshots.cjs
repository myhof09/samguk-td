// Skill VFX before/after sheet from the local sandbox (?sandbox=1). Needs the dev server (default :5190).
//   node scripts/vfxshots.cjs capture <name>      -> <out>/<name>.json  (frames of 5 skills)
//   node scripts/vfxshots.cjs sheet <before> <after> <png>
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const URL = process.env.URL ?? 'http://localhost:5190/?sandbox=1';
const OUT = process.env.OUT ?? path.join(__dirname, '..', 'shots', 'vfx');
fs.mkdirSync(OUT, { recursive: true });
const SKILLS = [
  { n: '주유 (고대·불)', def: 'g:주유', o: { cells: [14], n: 6, d0: 0.3, gap: 0.45, crop: [90, 100, 200, 200], scale: 1.2 } },
  { n: '제갈량 (고대·먹)', def: 'g:제갈량', o: { cells: [14], n: 6, d0: 0.3, gap: 0.45, crop: [90, 100, 200, 200], scale: 1.2 } },
  { n: '이순신 (고대·대포)', def: 'g:이순신', o: { cells: [14], n: 6, d0: 0.3, gap: 0.45, crop: [90, 100, 200, 200], scale: 1.2 } },
  { n: '겐신 (고대·번개)', def: 'g:우에스기 겐신', o: { cells: [14], n: 6, d0: 0.3, gap: 0.45, crop: [90, 100, 200, 200], scale: 1.2 } },
  { n: '간스케 (전설·독안개)', def: 'g:야마모토 간스케', o: { cells: [14], n: 6, d0: 0.3, gap: 0.45, crop: [90, 100, 200, 200], scale: 1.2 } },
];
const PICK = [-4, 0, 4, 10]; // frames (50 ms apart) around the busiest frame, shown per skill
(async () => {
  const [mode, a, b, c] = process.argv.slice(2);
  const br = await chromium.launch();
  if (mode === 'capture') {
    const p = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    p.on('pageerror', (e) => console.log('pageerror', e.message));
    await p.goto(URL);
    await p.waitForFunction(() => window.__cap, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const res = [];
    for (const s of SKILLS) {
      const frames = await p.evaluate(([def, o]) => window.__cap(def, 60, o), [s.def, s.o]);
      const sz = frames.map((f, i) => (i < 4 ? 0 : f.length)); // the busiest frame = the biggest image (most detail)
      const at = sz.indexOf(Math.max(...sz));
      res.push({ n: s.n, frames: PICK.map((i) => frames[Math.max(0, Math.min(frames.length - 1, at + i))]) });
    }
    fs.writeFileSync(path.join(OUT, `${a}.json`), JSON.stringify(res));
  } else {
    const A = JSON.parse(fs.readFileSync(path.join(OUT, `${a}.json`), 'utf8'));
    const B = JSON.parse(fs.readFileSync(path.join(OUT, `${b}.json`), 'utf8'));
    const p = await (await br.newContext({ viewport: { width: 2000, height: 1200 } })).newPage();
    const html = `<body style="margin:0;background:#12161c;font:14px sans-serif;color:#fff"><div id=r></div>` +
      `<script>const A=${JSON.stringify(A)},B=${JSON.stringify(B)};const r=document.getElementById('r');` +
      `r.innerHTML='<div style="display:flex;padding:6px 120px 0;gap:6px"><b style="width:50%;text-align:center">BEFORE</b><b style="width:50%;text-align:center;color:#ffd54f">AFTER</b></div>';` +
      `A.forEach((s,i)=>{const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;padding:3px 6px';` +
      `row.innerHTML='<div style="width:108px;font-size:12px">'+s.n+'</div>'+s.frames.map(f=>'<img src="'+f+'" style="width:226px">').join('')+'<div style="width:10px"></div>'+B[i].frames.map(f=>'<img src="'+f+'" style="width:226px">').join('');r.append(row)});</script>`;
    await p.setContent(html);
    await p.waitForTimeout(800);
    await p.screenshot({ path: c, fullPage: true });
  }
  await br.close();
})();

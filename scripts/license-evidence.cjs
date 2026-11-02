// ONE store "지식재산권 사용 여부: 예" evidence: one Korean PDF listing every third-party item in the onestore edition.
// Built from the sources of truth (docs/credits.md tables, the client packages' own package.json, the shipped music
// files), so it can be rebuilt after any change:  node scripts/license-evidence.cjs
//   -> store/onestore/license-evidence.html (the source) and store/onestore/license-evidence.pdf
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'store', 'onestore');
const md = fs.readFileSync(path.join(ROOT, 'docs', 'credits.md'), 'utf8');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The markdown table under a heading (rows as objects keyed by the header cells). */
function table(heading) {
  const lines = md.split(/\r?\n/);
  let i = lines.findIndex((l) => l.trim() === heading);
  if (i < 0) throw new Error(`no section ${heading}`);
  while (i < lines.length && !lines[i].startsWith('|')) i++;
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const head = cells(lines[i]);
  const rows = [];
  for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
    const c = cells(lines[j]);
    rows.push(Object.fromEntries(head.map((h, k) => [h, c[k] ?? ''])));
  }
  return rows;
}

const LICENSE_URL = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC-BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'OFL 1.1': 'https://openfontlicense.org/',
  MIT: 'https://opensource.org/license/mit',
  'Apache-2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
};
const licName = (l) => (l === 'CC0' ? 'CC0 1.0' : l.replace('CC-BY', 'CC BY'));
/** The licenses' official texts, once per document. */
const legend = () => `<table class="legend"><tr><th>라이선스</th><th>공식 전문</th></tr>${[
  ['CC0 1.0 (퍼블릭 도메인 기증: 표시 의무 없음)', LICENSE_URL.CC0],
  ['CC BY 3.0 (저작자 표시)', LICENSE_URL['CC-BY 3.0']],
  ['CC BY 4.0 (저작자 표시)', LICENSE_URL['CC-BY 4.0']],
  ['SIL Open Font License 1.1', LICENSE_URL['OFL 1.1']],
  ['MIT', LICENSE_URL.MIT],
  ['Apache-2.0', LICENSE_URL['Apache-2.0']],
].map(([n, u]) => `<tr><td>${n}</td><td>${link(u)}</td></tr>`).join('')}</table>`;
const url = (s) => (s && !/^https?:/.test(s) ? `https://${s}` : s);
const link = (s) => `<span class="url">${esc(url(s))}</span>`;

// ---- (1) music
const music = table('## Music');
const kinds = music.reduce((m, r) => ((m[r.License] = (m[r.License] ?? 0) + 1), m), {});
const aceFiles = fs.readdirSync(path.join(ROOT, 'src', 'assets', 'music')).filter((f) => /_ace\d+\.ogg$/.test(f)).map((f) => f.replace('.ogg', ''));
const musicRows = music
  .map(
    (r, i) => `<tr><td>${i + 1}</td><td>${esc(r.Work)}</td><td>${esc(r.Author)}</td><td>${link(r.Source)}</td><td>${licName(r.License)}</td><td class="credit">${esc(r.Work)} — ${esc(r.Author)} · ${esc(licName(r.License))}<br>${esc(url(r.Source))}</td></tr>`,
  )
  .join('');

// ---- (2) SFX
const sfx = table('## Sound effects (CC0)');
const sfxRows = sfx.map((r, i) => `<tr><td>${i + 1}</td><td>${link(r['Source (official page)'])}</td><td>${esc(r.Author)}</td><td>${licName(r.License)}</td></tr>`).join('');

// ---- (3) fonts
const fonts = table('## Fonts (title screen)');
const fontFiles = {
  'KCC안중근체 (KCC-Ahnjunggeun)': 'title-ko.woff, quote-ko.woff',
  'Yuji Boku': 'title-hanja.woff, quote-hanja.woff',
  'Noto Sans KR (Black)': 'kingdom-hanja.woff',
};
const fontRows = fonts
  .map((r) => {
    const lic = r.License.startsWith('OFL (출처표시') ? 'SIL Open Font License (공유마당 이용조건: 출처표시)' : 'SIL Open Font License 1.1';
    return `<tr><td>${esc(r.Work)}</td><td>${esc(r.Author)}</td><td>${link(r.Source)}</td><td>${lic}<br>${link(LICENSE_URL['OFL 1.1'])}</td><td>${esc(fontFiles[r.Work] ?? '')} (사용하는 글자만 잘라 넣은 부분 글꼴)</td></tr>`;
  })
  .join('');

// ---- (4) code: what the onestore build ships to the browser
const pkg = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', n, 'package.json'), 'utf8'));
const libs = [
  ['phaser', '게임 엔진 (그래픽, 입력, 장면)'],
  ['eventemitter3', 'Phaser가 포함하는 이벤트 모듈'],
].map(([n, what]) => {
  const p = pkg(n);
  const author = typeof p.author === 'string' ? p.author : p.author?.name ?? '';
  return `<tr><td>${n} ${p.version}</td><td>${esc(what)}</td><td>${esc(author)}</td><td>${p.license}<br>${link(LICENSE_URL[p.license])}</td><td>${link(p.homepage || `https://www.npmjs.com/package/${n}`)}</td></tr>`;
});
const vite = pkg('vite');
libs.push(`<tr><td>vite ${vite.version} (빌드 도구)</td><td>빌드 때 게임 파일에 넣는 작은 모듈 로딩 보조 코드</td><td>${esc(typeof vite.author === 'string' ? vite.author : vite.author?.name ?? 'Vite contributors')}</td><td>${vite.license}<br>${link(LICENSE_URL[vite.license])}</td><td>${link('https://vite.dev')}</td></tr>`);
libs.push(`<tr><td>원스토어 H5 Game SDK v1.1.0</td><td>원스토어 앱과의 연결 (시작·일시정지·종료·뒤로 가기). 게임 파일에 넣지 않고 원스토어 주소에서 불러옴</td><td>원스토어 주식회사</td><td>원스토어 개발자 이용 조건</td><td>${link('https://onestore-dev.gitbook.io/dev/tools/web-sdk')}</td></tr>`);

// ---- (6) our GPT art
const ourGpt = [
  ['장수·병사 유닛 그림, 장수 초상', 'ChatGPT 이미지 생성 (운영자 직접 생성)', '잘라내기·크기 조정만 (art/sprites, src/assets/portraits)'],
  ['적·보스 그림 (손오공·요괴병 포함), 여의봉 효과', 'ChatGPT 이미지 생성 (운영자 직접 생성)', '알파로 잘라내기·크기 조정 (art/enemies_atlas)'],
  ['지도 (2인 협동·2인 경쟁·4인 협동)', 'ChatGPT 이미지 생성 (운영자 직접 생성)', '배율 조정만 (art/map/gpt2p·gptvs·gpt4p)'],
  ['이벤트 카드 15장 (도원결의·악래와 호치·강동의 호랑이·오호대장군·조합 11종)', 'ChatGPT 이미지 생성 (운영자 직접 생성, 우리가 쓴 프롬프트)', '잘라내기, 붉은 도장은 코드로 그림; 오호대장군의 깨진 작은 도장 5개만 FLUX.2 klein으로 지움'],
  ['스토어 아이콘', '위 타이틀 그림(아래 5번)의 배경·로고를 잘라 배치', '다시 그리지 않음'],
];
const ourGptRows = ourGpt.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('');
const tools = [
  ['ChatGPT 이미지 생성 (OpenAI)', '위 그림 전부', 'OpenAI 이용약관: 출력물(Output)의 소유권은 이용자에게 있으며 OpenAI는 출력물에 대한 권리를 이용자에게 양도함 (상업적 이용 포함)', 'https://openai.com/policies/terms-of-use/'],
  ['ACE-Step 1.5 (로컬 실행)', `배경음악 ${aceFiles.length}곡 (${aceFiles.join(', ')})`, 'MIT 라이선스. 모델 카드: "You can strictly use the generated music for commercial purposes." 출력물은 우리 것, 표기 의무 없음', 'https://huggingface.co/ACE-Step/Ace-Step1.5'],
  ['FLUX.2 [klein] 4B (Black Forest Labs, 로컬 실행)', '경기장 장식 그림(arena: 돌기둥·화로·깃발 등), 오호대장군 카드의 깨진 도장 지우기', 'Apache-2.0 (상업적 이용 가능한 공개 가중치. 비상업 전용인 9B판은 쓰지 않음)', 'https://huggingface.co/black-forest-labs/FLUX.2-klein-4B'],
  ['Stable Diffusion XL base 1.0 (Stability AI) + Pixel Art XL LoRA (nerijs), 로컬 실행', '한지·나무 판·등불 UI 질감, 스킬 효과 그림(vfx)', 'CreativeML Open RAIL++-M / Open RAIL-M: 출력물에 권리를 주장하지 않으며 상업적 이용 가능 (금지된 용도 제한만 있음)', 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md'],
  ...table('## Effect tools (code)').map((r) => [`${r.Tool.replace(/`/g, '')} — ${r.Author}`, '픽셀 효과 스프라이트 시트 (art/fx-pixelfx). 코드는 게임 파일에 넣지 않고 그림만 사용', 'MIT 라이선스 (저작권 표시와 허가 문구를 THIRD_PARTY_NOTICES.md에 둠). pixelfx 저장소의 Patch Pixel 글꼴은 MIT가 아니어서 받지도 쓰지도 않음', `https://${r.Source}`]),
];
const toolRows = tools.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td>${esc(r[2])}</td><td>${link(r[3])}</td></tr>`).join('');

const today = new Date().toISOString().slice(0, 10);
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>지식재산권 사용 내역 · 삼국지 랜덤 타워 디펜스</title>
<style>
  @page { size: A4; margin: 14mm 12mm 16mm; }
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; font-size: 9.5pt; color: #1d1a16; line-height: 1.45; }
  h1 { font-size: 17pt; margin: 0 0 4px; }
  h2 { font-size: 12.5pt; margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 2px solid #8a2b1f; break-after: avoid; }
  p { margin: 4px 0; }
  .meta td { border: none; padding: 1px 8px 1px 0; }
  .meta td:first-child { white-space: nowrap; font-weight: 700; width: 48px; }
  .legend { width: auto; font-size: 8.5pt; }
  table { table-layout: fixed; }
  .legend, .meta { table-layout: auto; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 4px; }
  th, td { border: 1px solid #b9ad99; padding: 3px 5px; vertical-align: top; text-align: left; }
  th { background: #efe6d4; font-weight: 700; }
  tr { break-inside: avoid; }
  .url { font-size: 7.6pt; color: #4b3f2f; word-break: break-all; }
  .credit { font-size: 8pt; word-break: break-all; }
  .note { font-size: 8.6pt; color: #4b3f2f; }
  .warn { border: 1.5px solid #b3261e; background: #fbeceb; padding: 6px 8px; margin: 6px 0; }
  .num { width: 22px; }
</style></head><body>
<h1>지식재산권 사용 내역 (라이선스 근거)</h1>
<table class="meta">
<tr><td>게임</td><td><b>삼국지 (三國志) 랜덤 타워 디펜스</b> · ONE store 판</td></tr>
<tr><td>주소</td><td>https://samguk-td-one.pages.dev</td></tr>
<tr><td>운영자</td><td>김동휘 (myhof09@naver.com)</td></tr>
<tr><td>작성일</td><td>${today}</td></tr>
<tr><td>범위</td><td>ONE store 판 빌드에 실제로 들어가는 파일 기준. 출처는 저장소의 docs/credits.md(게임 안 '크레딧' 창의 원본), 각 패키지의 package.json, 배포되는 음악 파일 목록</td></tr>
</table>
${legend()}
<p class="note">게임 안 표기: 시작 화면과 게임 메뉴의 <b>'크레딧'</b> 창에 저작자 표시가 필요한 작품(CC BY)을 모두 "작품 — 작가 · 라이선스 / 출처" 형식으로 보여 주고, CC0 작품도 감사 표시로 함께 적습니다. 다른 게임·만화의 그림, 캐릭터, 이름은 쓰지 않았으며, 장수 이름은 모두 역사 인물입니다.</p>

<h2>1. 배경음악 (외부 작품 ${music.length}건)</h2>
<p>라이선스: CC0 ${kinds.CC0 ?? 0}건, CC BY 3.0 ${kinds['CC-BY 3.0'] ?? 0}건, CC BY 4.0 ${kinds['CC-BY 4.0'] ?? 0}건. 모두 작가의 공식 페이지(OpenGameArt, incompetech.com, silvermansound.com)에서 받았고, 길이 맞춤·음량 정규화·인코딩만 했습니다. 이 밖에 ACE-Step으로 직접 만든 ${aceFiles.length}곡은 6번에 있습니다.</p>
<table class="music"><colgroup><col style="width:4%"><col style="width:21%"><col style="width:14%"><col style="width:25%"><col style="width:9%"><col style="width:27%"></colgroup><tr><th>#</th><th>제목</th><th>작가</th><th>출처</th><th>라이선스</th><th>게임 안 표기 (크레딧 창)</th></tr>${musicRows}</table>
<p class="note">작가가 요청한 표기 문구도 그대로 씁니다: "Big Mojo", "Tabuk", "Killers", "Magistar" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License · Imperial China Cinematic by Shane Ivers - https://www.silvermansound.com (CC BY 4.0).</p>

<h2>2. 효과음 (${sfx.length}개 출처, 모두 CC0)</h2>
<p>아래 공식 페이지의 파일을 잘라·겹쳐·음높이를 바꿔 효과음 묶음 하나(sfx.ogg / sfx.mp3)로 만들었습니다. CC0는 저작자 표시 의무가 없지만 크레딧 창에 함께 적습니다.</p>
<table><colgroup><col style="width:5%"><col style="width:60%"><col style="width:22%"><col style="width:13%"></colgroup><tr><th>#</th><th>출처 (공식 페이지)</th><th>작가</th><th>라이선스</th></tr>${sfxRows}</table>

<h2>3. 글꼴</h2>
<p>세 글꼴 모두 오픈 폰트 라이선스(OFL)로, 웹페이지에 넣기와 필요한 글자만 잘라 쓰기(부분 글꼴)가 허용됩니다. 글꼴 파일 자체를 판매하지 않습니다. 화면의 일반 글자는 기기에 설치된 글꼴(맑은 고딕 등)을 쓰며 게임에 넣지 않습니다.</p>
<table><tr><th>글꼴</th><th>저작권자</th><th>출처</th><th>라이선스</th><th>게임 파일</th></tr>${fontRows}</table>
<p class="note">KCC안중근체: 한국저작권위원회가 안중근 의사의 글씨로 만들어 공유마당에서 배포. 공식 페이지 이용조건: 자유 이용·상업적 이용·변경 허용, 글꼴 파일 판매 금지, 출처 표시(한국저작권위원회 공유마당).</p>

<h2>4. 코드 라이브러리 (브라우저로 전달되는 것)</h2>
<p>게임 코드는 직접 작성했으며, 함께 배포되는 외부 코드는 아래뿐입니다. (개발·테스트 도구 — TypeScript, Vitest, Wrangler 등 — 는 배포 파일에 들어가지 않습니다. 웹판의 로그인용 Firebase는 ONE store 판 빌드에서 빠집니다.)</p>
<table><tr><th>패키지</th><th>용도</th><th>저작권자</th><th>라이선스</th><th>홈페이지</th></tr>${libs.join('')}</table>

<h2>5. 기여자 매드라이프의 그림</h2>
<p>기여자 매드라이프(GitHub 계정 <b>junsuSDL</b>)가 만들어 GitHub 비공개 저장소 <b>myhof09/lc-madlife</b>(https://github.com/myhof09/lc-madlife)에 올린 그림입니다. 저장소의 커밋 기록:</p>
<table><colgroup><col style="width:32%"><col style="width:40%"><col style="width:28%"></colgroup>
<tr><th>그림</th><th>저장소 커밋 (기여자 junsuSDL, 시각은 UTC)</th><th>게임에서</th></tr>
<tr><td>장수 전용 무기 아이콘 53개 (results/)</td><td>fc69f2f · 2026-10-30 03:48 · "Add 53 transparent weapon icons from prompt batches"</td><td>잘라내기·가운데 맞춤만, 배지는 코드로 테두리 추가</td></tr>
<tr><td>타이틀 배경, 로고(삼국지 三國志 랜덤 타워 디펜스), 타이틀 아이콘 6개 (results/ui/)</td><td>13d6075 · 2026-10-30 03:57 · "Add title background, Korean logo, and six UI icons"</td><td>크기만 줄인 WebP</td></tr>
<tr><td>게임 화면 틀·카드 틀·초상 틀, 버튼 3종, HUD 아이콘 12개 (results/ui2/)</td><td>113dad2 · 2026-10-30 04:29 · "Add in-game HUD frames, button states, and twelve icons"</td><td>잘라내기·크기 조정만</td></tr>
</table>
<p class="note">같은 기여자의 메뉴 아이콘 2개(전체 화면, 나가기)는 저장소를 거치지 않고 따로 받아 게임 저장소 커밋 c24a111(2026-10-30 13:56 KST, "HUD kit: 전체 화면 / 나가기 menu icons (매드라이프's GPT art)")에 넣었습니다.</p>

<h2>6. 우리가 AI 도구로 직접 만든 것</h2>
<table><tr><th>그림</th><th>만든 방법</th><th>후처리</th></tr>${ourGptRows}</table>
<table><tr><th>도구</th><th>만든 것</th><th>상업적 이용 근거</th><th>약관·라이선스</th></tr>${toolRows}</table>
<p class="note">OpenAI 이용약관 '콘텐츠 소유권' 조항 원문(영문): "As between you and OpenAI, and to the extent permitted by applicable law, you (a) retain your ownership rights in Input and (b) own the Output. We hereby assign to you all our right, title, and interest, if any, in and to Output." — 2026-10-31에 공식 페이지를 자동으로 열 수 없었으므로(접근 차단), 제출 전에 위 주소의 현재 원문을 확인해 화면을 붙여 주세요.</p>
<p class="note">비상업 전용 모델(FLUX.1 [dev] 등)로 만든 그림은 게임에 없습니다(2026-10-31 확인: 이전 임시 그림은 모두 교체·제거).</p>
</body></html>`;

fs.writeFileSync(path.join(OUT, 'license-evidence.html'), html);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' });
  await p.pdf({
    path: path.join(OUT, 'license-evidence.pdf'),
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#666;font-family:Malgun Gothic">삼국지 랜덤 타워 디펜스 · 지식재산권 사용 내역 · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' },
  });
  await b.close();
  console.log('wrote', path.join(OUT, 'license-evidence.pdf'), `music ${music.length} (+${aceFiles.length} ACE-Step), sfx ${sfx.length}, fonts ${fonts.length}`);
})();

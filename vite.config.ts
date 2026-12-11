/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const ONESTORE = process.env.EDITION === 'onestore';
const ITCH = process.env.ITCH === '1'; // the global edition as an itch.io HTML5 upload (scripts/build-itch.mjs): relative paths, own outDir
const GLOBAL = process.env.EDITION === 'global'; // the web edition + the language menu (src/i18n), its own dist-global
// 앱인토스 (2026-12-11): the app bundle carries no music; the tracks are played from the web site (MUSIC_REMOTE)
// (TOSS=1, or `vite build --mode toss`: npm run build:toss - the mode is set in the config function below)
let TOSS = process.env.TOSS === '1';
const musicRemote = () => process.env.MUSIC_REMOTE ?? (TOSS ? 'https://samguk-td.pages.dev' : '');
/** The ONE store H5 Game SDK (onestore edition only): the version from its release notes,
 *  onestore-dev.gitbook.io/dev/tools/web-sdk/releasenote (v1.1.0, 2026-09-17, the latest on 2026-10-31). */
const ONESTORE_SDK = 'https://h5sdk.onestore.net/lib/v1.1.0/onestore-h5-sdk.min.js';

/**
 * onestore: the SDK as its own top-level module script BEFORE the game's module script (module scripts run in document
 * order, so window.ONEstoreH5 exists when the game starts; src/platform/onestore.ts). Added after Vite's own pass: an
 * inline module script seen earlier is bundled into the game as a static import, and a CDN failure would then stop the
 * whole game - as its own script, only it fails and the game runs as a plain web page. The web edition is unchanged.
 */
const onestoreSdk = (): Plugin => ({
  name: 'onestore-sdk',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      // global: no Google Fonts either (its privacy page names Cloudflare only), no SDK
      const noFonts = (h: string) => h.replace(/\s*<link rel="(preconnect|stylesheet)" href="https:\/\/fonts\.googleapis\.com[^>]*>/g, '');
      // global: also the PWA manifest in the page itself (PWABuilder / the Microsoft Store package read the HTML, not the JS)
      // (and the service worker registered from the page itself, at once: after the game's own load it came too late for
      // PWABuilder's check)
      if (GLOBAL) return noFonts(html).replace('</head>', `  <link rel="manifest" href="/manifest.webmanifest">\n  <script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});</script>\n  </head>`);
      if (!ONESTORE) return html;
      const at = html.indexOf('<script type="module"');
      if (at < 0) throw new Error('onestore-sdk: no module script in index.html');
      const tag = `<script type="module">import { createSDK } from "${ONESTORE_SDK}"; createSDK();</script>`;
      // (no Google Fonts: the page contacts no third party but ONE store's SDK, as public-one/privacy.html says; the
      // title's 三國志 has its own bundled font, Noto Serif KR was only a fallback)
      return `${html.slice(0, at)}${tag}\n  ${html.slice(at)}`.replace(/\s*<link rel="(preconnect|stylesheet)" href="https:\/\/fonts\.googleapis\.com[^>]*>/g, '');
    },
  },
});

/**
 * onestore / global: no 롤캐 login. Its client modules (src/game/lolcast-login.ts, the Firebase chunk lolcast-fb.ts)
 * resolve to the stub src/game/login-off.ts, and its patch-note lines go (the Korean line and the English line at the
 * same index), so nothing of it is in those bundles (scripts/check-bundles.mjs, run by the deploy).
 */
const noLolcast = (): Plugin => ({
  name: 'no-lolcast',
  enforce: 'pre',
  resolveId(source) {
    if (!ONESTORE && !GLOBAL) return null;
    return /(^|\/)lolcast-(login|fb)(\.ts)?$/.test(source) ? fileURLToPath(new URL('./src/game/login-off.ts', import.meta.url)) : null;
  },
  transform(code, id) {
    if (!ONESTORE && !GLOBAL) return null;
    const file = id.split('?')[0].replace(/\\/g, '/');
    if (!file.endsWith('/src/data/patchnotes.json') && !file.endsWith('/src/data/patchnotes.en.json')) return null;
    const ko = JSON.parse(readFileSync(new URL('./src/data/patchnotes.json', import.meta.url), 'utf8')) as { date: string; items: [string, string][] }[];
    const drop = new Map(ko.map((d) => [d.date, new Set(d.items.flatMap(([, x], i) => (x.includes('롤캐') ? [i] : [])))]));
    const data = JSON.parse(code) as unknown;
    const out = Array.isArray(data)
      ? (data as typeof ko).map((d) => ({ ...d, items: d.items.filter((_, i) => !drop.get(d.date)?.has(i)) }))
      : Object.fromEntries(Object.entries(data as Record<string, string[]>).map(([date, lines]) => [date, lines.filter((_, i) => !drop.get(date)?.has(i))]));
    return { code: JSON.stringify(out), map: null };
  },
});

/**
 * Music (2026-12-11): one mp3 per track (every browser plays it, iOS too), never inside the JS bundle: each is written as
 * `music/<id>.mp3` (a stable name; `?v=<content hash>` in its URL keeps the browser cache right) and fetched only when
 * it plays (src/game/music.ts: the next track shortly before it is needed). MUSIC_REMOTE / TOSS=1: no music files in
 * the build at all, the URLs point at that site (its public-web/_headers allow it: CORS + a long cache).
 * `virtual:music` exports MUSIC_URL {id: url}; the dev server serves /music/<id>.mp3 from src/assets/music.
 */
const musicFiles = (): Plugin => {
  const dir = fileURLToPath(new URL('./src/assets/music/', import.meta.url));
  const ids = readdirSync(dir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
  const hash = (id: string) => createHash('sha1').update(readFileSync(`${dir}${id}.mp3`)).digest('hex').slice(0, 8);
  let base = '/';
  return {
    name: 'music-files',
    configResolved: (c) => void (base = c.base),
    resolveId: (id) => (id === 'virtual:music' ? '\0virtual:music' : null),
    load(id) {
      if (id !== '\0virtual:music') return null;
      const remote = musicRemote();
      const root = remote ? `${remote.replace(/\/$/, '')}/` : base;
      return `export const MUSIC_URL = ${JSON.stringify(Object.fromEntries(ids.map((t) => [t, `${root}music/${t}.mp3?v=${hash(t)}`])))};`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/^\/music\/([\w-]+)\.mp3/);
        if (!m || !ids.includes(m[1])) return next();
        res.setHeader('Content-Type', 'audio/mpeg');
        res.end(readFileSync(`${dir}${m[1]}.mp3`));
      });
    },
    generateBundle() {
      if (musicRemote()) return;
      for (const t of ids) this.emitFile({ type: 'asset', fileName: `music/${t}.mp3`, source: readFileSync(`${dir}${t}.mp3`) });
    },
  };
};

/**
 * Pictures (2026-12-11): every bundled PNG is written as a LOSSLESS WebP when that is smaller (sharp, `exact`: every
 * pixel identical, the colour under fully transparent pixels too - pixel art stays pixel art; test/webp-lossless.test.ts
 * checks a sample). The references in the built JS / CSS / HTML follow the new name. WebP: every browser the game
 * supports (iOS 14+), so no PNG copy is kept. The sources stay PNG.
 */
export const webpLossless = async (png: Buffer): Promise<Buffer> => (await import('sharp')).default(png).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
const webpAssets = (): Plugin => ({
  name: 'webp-assets',
  apply: 'build',
  enforce: 'post',
  async generateBundle(_, bundle) {
    const renames = new Map<string, string>();
    const pngs = Object.values(bundle).filter((f) => f.type === 'asset' && f.fileName.endsWith('.png'));
    await Promise.all(
      pngs.map(async (f) => {
        if (f.type !== 'asset') return;
        const src = Buffer.from(f.source as Uint8Array);
        const out = await webpLossless(src);
        if (out.length >= src.length * 0.97) return; // (not worth it: stays PNG)
        const name = f.fileName.replace(/\.png$/, '.webp');
        delete bundle[f.fileName];
        this.emitFile({ type: 'asset', fileName: name, source: out });
        renames.set(f.fileName.split('/').pop()!, name.split('/').pop()!);
      }),
    );
    if (!renames.size) return;
    const swap = (text: string) => {
      for (const [from, to] of renames) if (text.includes(from)) text = text.split(from).join(to);
      return text;
    };
    for (const f of Object.values(bundle)) {
      if (f.type === 'chunk') f.code = swap(f.code);
      else if (typeof f.source === 'string') f.source = swap(f.source);
    }
  },
});

export default defineConfig(({ mode }) => {
  if (mode === 'toss') TOSS = true; // (npm run build:toss)
  return {
  plugins: [onestoreSdk(), noLolcast(), musicFiles(), webpAssets()],
  // (Phaser is ~1.2 MB; the onestore edition builds into dist-one)
  // the room refuses clients of another build (scripts/deploy-all.mjs sets BUILD_ID for Pages and the Worker)
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID ?? 'dev'), __EDITION__: JSON.stringify(process.env.EDITION ?? 'web'), __GLOBAL__: JSON.stringify(GLOBAL) },
  // onestore: its own static files (the privacy page, the iframe header rules in _headers); every edition: the
  // home-screen manifest and icons (src/game/fullscreen.ts installHomeScreenTags)
  publicDir: ONESTORE ? 'public-one' : GLOBAL ? 'public-global' : 'public-web', // (global: its English privacy page; each: the home-screen manifest + icons)
  base: ITCH ? './' : '/',
  build: { chunkSizeWarningLimit: 2000, outDir: ONESTORE ? 'dist-one' : ITCH ? 'dist-itch' : GLOBAL ? 'dist-global' : TOSS ? 'dist-toss' : 'dist' },
  // vendored tools (tools/claude-pxl, tools/pixelfx) bring their own node:test suites: not ours
  // (testTimeout: whole bot games run in some tests; 2인 / 4인 games have 일기토 since 2026-11-20 and take longer under a full run)
  test: { exclude: ['**/node_modules/**', 'tools/**'], testTimeout: 30_000 },
  };
});

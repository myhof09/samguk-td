import { defineConfig, type Plugin } from 'vite';

const ONESTORE = process.env.EDITION === 'onestore';
const ITCH = process.env.ITCH === '1'; // the global edition as an itch.io HTML5 upload (scripts/build-itch.mjs): relative paths, own outDir
const GLOBAL = process.env.EDITION === 'global'; // the web edition + the language menu (src/i18n), its own dist-global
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
      if (GLOBAL) return noFonts(html);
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

export default defineConfig({
  plugins: [onestoreSdk()],
  // (Phaser is ~1.2 MB; the onestore edition builds into dist-one)
  // the room refuses clients of another build (scripts/deploy-all.mjs sets BUILD_ID for Pages and the Worker)
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID ?? 'dev'), __EDITION__: JSON.stringify(process.env.EDITION ?? 'web'), __GLOBAL__: JSON.stringify(GLOBAL) },
  // onestore: its own static files (the privacy page, the iframe header rules in _headers); the web edition has none
  publicDir: ONESTORE ? 'public-one' : GLOBAL ? 'public-global' : false, // (global: its English privacy page)
  base: ITCH ? './' : '/',
  build: { chunkSizeWarningLimit: 2000, outDir: ONESTORE ? 'dist-one' : ITCH ? 'dist-itch' : GLOBAL ? 'dist-global' : 'dist' },
});

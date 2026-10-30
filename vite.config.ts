import { defineConfig } from 'vite';

export default defineConfig({
  // (Phaser is ~1.2 MB; the onestore edition builds into dist-one)
  // the room refuses clients of another build (scripts/deploy-all.mjs sets BUILD_ID for Pages and the Worker)
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID ?? 'dev'), __EDITION__: JSON.stringify(process.env.EDITION ?? 'web') },
  // onestore: its own static files (the privacy page); the web edition has none
  publicDir: process.env.EDITION === 'onestore' ? 'public-one' : false,
  build: { chunkSizeWarningLimit: 2000, outDir: process.env.EDITION === 'onestore' ? 'dist-one' : 'dist' },
});

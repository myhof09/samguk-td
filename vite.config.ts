import { defineConfig } from 'vite';

export default defineConfig({
  build: { chunkSizeWarningLimit: 2000 }, // Phaser is ~1.2 MB
  // the room refuses clients of another build (scripts/deploy-all.mjs sets BUILD_ID for Pages and the Worker)
  define: { __BUILD_ID__: JSON.stringify(process.env.BUILD_ID ?? 'dev') },
});

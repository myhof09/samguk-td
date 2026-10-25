import { defineConfig } from 'vite';

export default defineConfig({
  build: { chunkSizeWarningLimit: 2000 }, // Phaser is ~1.2 MB
});

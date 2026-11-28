import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // Phaser alone is ~1.3 MB minified, so raise the warning threshold.
    chunkSizeWarningLimit: 1500,
  },
});

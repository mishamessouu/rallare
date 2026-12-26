// The 3D Board. It builds one page, board.html, with its files in
// board-assets/, so it can sit next to the 2D pages on the same server
// without a name clash. The online server serves it at /board.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    assetsDir: 'board-assets',
    rollupOptions: { input: { board: 'board.html' } },
    // One chunk is fine: the whole Board is the first download, checked by test/size.mjs.
    chunkSizeWarningLimit: 1500,
  },
  server: { open: false },
});

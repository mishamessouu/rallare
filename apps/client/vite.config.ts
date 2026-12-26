// The game's one web page. The Room server (apps/server) serves the build and
// answers every page address with index.html. During development Vite serves
// the page and passes /rooms on to a Room server on port 8787.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
  server: { open: false, proxy: { '/rooms': { target: 'http://127.0.0.1:8787', ws: true } } },
});

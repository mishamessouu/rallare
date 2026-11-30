// Two builds. The default one builds the hot-seat page and, for the online
// stop-gap (issues #42, #58), its front page and its Room page.
// `vite build --ssr` builds the online server into dist/server/server.js. Delete the online parts when the
// Rooms server (apps/server) lands.
import { defineConfig } from 'vite';

export default defineConfig(({ isSsrBuild }) => (isSsrBuild
  ? {
    build: {
      ssr: 'online/server.ts',
      outDir: 'dist/server',
      emptyOutDir: false,
      target: 'node24',
      rollupOptions: { output: { entryFileNames: 'server.js' } },
    },
    ssr: { noExternal: ['@rallare/engine', '@rallare/maps'], external: ['ws'] },
  }
  : {
    base: './',
    build: { rollupOptions: { input: { index: 'index.html', online: 'online.html', play: 'play.html', tutorial: 'tutorial.html' } } },
  }));

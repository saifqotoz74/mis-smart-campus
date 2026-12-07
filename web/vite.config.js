import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  base: '/next/', plugins: [react()],
  build: { assetsInlineLimit: 1000000, outDir: '../public/next', emptyOutDir: true, assetsDir: 'a', rollupOptions: { output: { entryFileNames: 'a/app.js', chunkFileNames: 'a/[name].js', assetFileNames: 'a/[name][extname]' } } },
  server: { proxy: { '/api': 'http://localhost:3911' } },
  test: { environment: 'node' }
});

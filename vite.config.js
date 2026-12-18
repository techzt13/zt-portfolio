import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const isSingle = process.env.BUILD_SINGLE === '1';

export default defineConfig({
  base: isSingle ? './' : '/',
  plugins: isSingle ? [react(), viteSingleFile()] : [react()],
  build: {
    outDir: isSingle ? 'dist-single' : 'dist',
    emptyOutDir: true,
    assetsInlineLimit: isSingle ? 100 * 1024 * 1024 : 32 * 1024,
    chunkSizeWarningLimit: 2500,
    rollupOptions: isSingle
      ? undefined
      : {
          output: {
            manualChunks: undefined,
          },
        },
  },
});

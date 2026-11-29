import { defineConfig } from 'vite';

// base './' 让构建结果可以放在 GitHub Pages 的任意子路径下
export default defineConfig({
  base: './',
  server: { port: 5173, open: false },
  build: { target: 'es2020', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});

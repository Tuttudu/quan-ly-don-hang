import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [
    svelte({
      // Các màn hình được dựng lại mỗi khi đổi đường dẫn ({#key} trong App.svelte),
      // nên việc đọc params một lần lúc khởi tạo là có chủ đích.
      onwarn(warning, handler) {
        if (warning.code === 'state_referenced_locally' && warning.filename?.includes('/screens/')) return;
        handler(warning);
      },
    }),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.svg'],
      manifest: {
        name: 'Quản lý đơn hàng',
        short_name: 'Đơn hàng',
        description: 'Quản lý đơn hàng xách tay, gom đơn, xuất Excel SPX — chạy offline',
        lang: 'vi',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f4f1ea',
        theme_color: '#1f4d3a',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // gồm cả file mẫu SPX (.xlsx) để xuất Excel khi offline
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,xlsx}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
  },
});

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      manifest: {
        name: 'Spark',
        short_name: 'Spark',
        description: 'Find and host small, local Sparks near you.',
        theme_color: '#f59e0b',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      devOptions: { enabled: true, type: 'module' },
    }),
  ],
  // The service worker is only requested after page load in dev; pre-bundle its dep so Vite does not re-optimize and hard-reload mid-session.
  optimizeDeps: { include: ['workbox-precaching'] },
  server: {
    port: 5173,
    // Lets a Cloudflare quick tunnel (testing on a phone) reach the dev server. Other unknown hosts stay blocked.
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      // Share links (/s/<id>) are rendered by the API so chat apps can read their preview tags.
      // A regex key, so it never swallows Vite's own /src/... paths.
      // changeOrigin stays off so the page is built from the address people actually used, not localhost:3000.
      '^/s/[0-9a-fA-F-]{1,64}$': { target: 'http://localhost:3000', changeOrigin: false },
      '/api': {
        target: 'http://localhost:3000',
        // The dev-only OTP lookup (/api/dev/otp/:phone) returns sign-in codes, so it must never be reachable through a
        // public tunnel: answer 404 unless the request came in via localhost.
        bypass(req) {
          const host = (req.headers.host ?? '').replace(/:\d+$/, '');
          const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
          if (req.url?.startsWith('/api/dev/') && !local) return false;
        },
      },
    },
  },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/test-setup.ts'], globalSetup: ['./vitest.global-setup.ts'], exclude: ['e2e/**', 'node_modules/**'] },
});

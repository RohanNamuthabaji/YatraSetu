import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:4000';
  const appName = (env.VITE_APP_NAME || 'YatraSetu').trim();
  const appTagline = (env.VITE_APP_TAGLINE || 'Discover sacred India. Travel with confidence.').trim();
  return {
    envDir: '..',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'icons/*.png'],
        manifest: {
          name: `${appName} — pilgrimage companion`,
          short_name: appName.slice(0, 12),
          description: appTagline,
          theme_color: '#1B2340',
          background_color: '#F6F7FA',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api/, /^\/uploads/],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth') && !url.pathname.startsWith('/api/me'),
              handler: 'NetworkFirst',
              method: 'GET',
              options: { cacheName: 'pilgrimage-app-api', networkTimeoutSeconds: 6, expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 7 } },
            },
            {
              urlPattern: ({ url }) => url.hostname.endsWith('tile.openstreetmap.org'),
              handler: 'CacheFirst',
              options: { cacheName: 'map-tiles', expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 30 } },
            },
            {
              urlPattern: ({ url }) => url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com'),
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'fonts' },
            },
          ],
        },
      }),
    ],
    server: {
      port: 5173,
      proxy: { '/api': apiTarget, '/uploads': apiTarget },
    },
    preview: { port: 4173, proxy: { '/api': apiTarget, '/uploads': apiTarget } },
  };
});

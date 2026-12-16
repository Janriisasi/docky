import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // 'prompt': a new deployment waits until the person taps "Reload" (see src/pwa/register.js)
      registerType: 'prompt',
      injectRegister: false, // registered from src/pwa/register.js instead
      includeAssets: ['favicon.jpeg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'DocKy',
        short_name: 'DocKy',
        description: 'Scan, search and approve company documents. AI reads every page.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        lang: 'en',
        categories: ['business', 'productivity'],
        background_color: '#54b09c', // same teal as the icon, so the launch splash is seamless
        theme_color: '#111922',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Long-press the app icon on Android / right-click it on desktop
        shortcuts: [
          { name: 'Add document', url: '/documents/new', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Documents', url: '/documents', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Ask DocKy', url: '/assistant', icons: [{ src: 'pwa-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // The app's own files only. Opens instantly and shows the shell offline.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpeg,woff2}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // PRIVATE DATA IS NEVER CACHED: database, auth, storage (signed file links) and
          // Edge Functions all live on *.supabase.co and always go to the network.
          { urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co'), handler: 'NetworkOnly' },
          // The PDF reader (1.3 MB) is only needed on the document page: cached on first use.
          {
            urlPattern: /\/assets\/pdf\.worker.*\.mjs$/,
            handler: 'CacheFirst',
            options: { cacheName: 'pdf-worker', expiration: { maxEntries: 2 } },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.googleapis.com',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: ({ url }) => url.origin === 'https://fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          // Profile avatars (DiceBear): same seed, same picture, so cache them for a month.
          {
            urlPattern: ({ url }) => url.origin === 'https://api.dicebear.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'avatars',
              expiration: { maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});

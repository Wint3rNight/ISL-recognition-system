import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Kept for offline use along with the build's own files.
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Ishaara',
        short_name: 'Ishaara',
        description: 'Talk with Indian Sign Language: translate, learn and practise signs.',
        lang: 'en',
        theme_color: '#9AA9DA',
        background_color: '#9AA9DA',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        // The icons come from public/favicon.svg (web/scripts/icons.sh). The maskable one fills its square, for
        // Android's round and squircle masks.
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Pages are the app's own routes; the API and the admin are not, so they never get the app's index.html.
        navigateFallbackDenylist: [/^\/api\//, /^\/admin\//],
        // The Translate page's MediaPipe files (36 MB) aren't part of the install; they're cached the first time the
        // camera starts (below).
        globIgnores: ['mediapipe/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/mediapipe/'),
            handler: 'CacheFirst',
            options: { cacheName: 'mediapipe', expiration: { maxEntries: 20 } },
          },
          {
            // Catalog answers come from the cache at once and are refreshed in the background, so the dictionary
            // opens offline after one visit. The health check is left out: it must say how the server is right now.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/v1/') && url.pathname !== '/api/v1/health',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'catalog-api',
              expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // React and the router change rarely, so they get their own chunk that stays cached between releases.
        codeSplitting: {
          groups: [{ name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ }],
        },
      },
    },
  },
})

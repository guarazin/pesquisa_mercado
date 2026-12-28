import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { visualizer } from 'rollup-plugin-visualizer'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons.svg', 'pwa-192.png', 'pwa-512.png', 'apple-touch-icon.png', 'img/logo-guaracamp.png'],
      devOptions: {
        enabled: true,
        type: 'module',
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        globPatterns: ['**/*.{js,css,html,woff2}'],
        // react-*.js é o runtime do Motion, separado do painel. O vendedor não precisa baixar isso.
        globIgnores: ['**/xlsx-*.js', '**/AdminDashboard-*.js', '**/motionFeatures-*.js', '**/react-*.js'],
        importScripts: ['pending-sync.js'],
        // Guarda as telas fora do pacote inicial (ex.: painel) no primeiro uso.
        // Os nomes mudam a cada versão, então o arquivo guardado nunca fica desatualizado.
        runtimeCaching: [
          {
            urlPattern: /\/assets\/.+\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'telas', expiration: { maxEntries: 16 } },
          },
        ],
        // O APK é baixado direto do servidor, não pode virar a página do app.
        navigateFallbackDenylist: [/^\/download\//],
      },
      manifest: {
        name: 'Guaracamp Pesquisa de Mercado',
        short_name: 'Guaracamp Pesquisa',
        description: 'Plataforma de Pesquisa de Mercado para equipes de vendas externas',
        theme_color: '#2b8020',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        id: '/',
        icons: [
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
    }),
    visualizer({
      filename: 'bundle-stats.html',
      gzipSize: true,
      brotliSize: true,
      template: 'treemap',
      open: false,
    }),
  ],
})

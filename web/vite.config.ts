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
      manifest: {
        name: 'Ishaara',
        short_name: 'Ishaara',
        description: 'Talk with Indian Sign Language: translate, learn and practise signs.',
        theme_color: '#9AA9DA',
        background_color: '#9AA9DA',
        display: 'standalone',
        start_url: '/',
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

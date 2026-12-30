import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { foundationArchive } from './scripts/archive.mjs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), foundationArchive()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'motion', test: /node_modules[\\/](framer-motion|motion(?:-dom|-utils)?)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    watch: { ignored: ['**/public/archiv/**'] },
    proxy: { '^/(api|media)/': process.env.API_TARGET || 'http://127.0.0.1:5000' },
  },
})

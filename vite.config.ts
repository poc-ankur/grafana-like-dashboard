import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nlPanelDevPlugin } from './api/_lib/devServer.ts'

export default defineConfig({
  base: '/',
  // nlPanelDevPlugin serves /api/nl-panel under `npm run dev` only (Vercel runs it in production).
  plugins: [react(), tailwindcss(), nlPanelDevPlugin()],
  build: {
    target: 'es2022',
  },
  worker: {
    format: 'es',
  },
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { assistantDevPlugin } from './api/_lib/devServer.ts'

export default defineConfig({
  base: '/',
  // assistantDevPlugin serves /api/assistant under `npm run dev` only (Vercel runs it in production).
  plugins: [react(), tailwindcss(), assistantDevPlugin()],
  build: {
    target: 'es2022',
  },
  worker: {
    format: 'es',
  },
})

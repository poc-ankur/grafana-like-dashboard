import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { apiDevPlugin } from './api/_lib/devServer.ts'

export default defineConfig({
  base: '/',
  // apiDevPlugin serves api/ under `npm run dev` only (Vercel runs it in production).
  plugins: [react(), tailwindcss(), apiDevPlugin()],
  build: {
    target: 'es2022',
  },
})

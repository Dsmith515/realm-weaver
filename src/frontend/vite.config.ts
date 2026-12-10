/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const apiTarget = process.env.VITE_API_PROXY ?? 'http://localhost:5080'

// The Aspire AppHost assigns the port through PORT; a plain `npm run dev` keeps Vite's default (5173).
const port = process.env.PORT ? Number(process.env.PORT) : undefined

export default defineConfig({
  plugins: [react()],
  server: {
    port,
    strictPort: port !== undefined,
    proxy: {
      '/api': apiTarget,
      '/health': apiTarget,
    },
  },
  test: {
    environment: 'jsdom',
    // Vitest blanks stylesheets unless told otherwise; themeContrast.test.ts reads this one.
    css: { include: /index\.css/ },
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})

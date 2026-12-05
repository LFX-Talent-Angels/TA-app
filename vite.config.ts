import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { manifest: true }, // read by scripts/check-bundle.mjs
  // The API only accepts this origin: fail loudly rather than move to another port.
  server: { port: 5173, strictPort: true },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      'three/webgpu': path.resolve(import.meta.dirname, 'src/lib/no-webgpu.ts'),
    },
  },
  test: { include: ['src/**/*.test.ts'] },
})

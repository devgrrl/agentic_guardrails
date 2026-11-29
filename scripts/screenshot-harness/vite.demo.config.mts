// TEMPORARY: serves the renderer in a plain browser for screenshot capture.
// Delete after docs are generated.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  root: resolve(__dirname, '../..'),
  plugins: [react()],
  resolve: { alias: { '@renderer': resolve(__dirname, '../../src/renderer/src') } },
  server: { port: 5199, strictPort: true }
})

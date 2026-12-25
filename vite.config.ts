import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vitest reads this file too; its default "node" environment is what src/engine/ needs.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Works at the root of a domain as well as in a folder of one.
  base: './',
  // Three.js alone is larger than the usual limit. It has a chunk of its own, which the lobby does not wait for.
  build: { chunkSizeWarningLimit: 800 },
})

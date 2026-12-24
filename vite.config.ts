import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Vitest reads this file too; its default "node" environment is what src/engine/ needs.
export default defineConfig({
  plugins: [react(), tailwindcss()],
})

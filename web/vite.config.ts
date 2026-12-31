import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Separate entry builds keep the explorer self-contained for offline export.
  build: mode === 'neighbor' ? {
    emptyOutDir: false,
    copyPublicDir: false,
    rollupOptions: { input: 'neighbor.html' },
  } : {},
}))

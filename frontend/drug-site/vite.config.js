import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
  ],
  // Strip console calls and debugger statements from production builds.
  esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
  test: {
    environment: 'jsdom',
  },
}))

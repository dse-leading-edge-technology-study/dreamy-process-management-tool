import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  server: {
    host: true,
    proxy: {
      '/api': {
        target:
          process.env.API_BASE_URL ??
          process.env.API_URL ??
          process.env.services__api__https__0 ??
          process.env.services__api__http__0 ??
          'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    maxWorkers: 2,
    // CI runners (especially Windows) are slower than local machines.
    testTimeout: 15000,
    setupFiles: ['./src/test/setup.ts'],
    exclude: ['**/node_modules/**', '**/e2e/**'],
    coverage: {
      provider: 'v8',
      include: [
        'src/shared/**/*.{ts,tsx}',
        'src/app/**/*.{ts,tsx}',
        'src/features/**/*.{ts,tsx}',
        'src/pages/**/*.{ts,tsx}',
      ],
      exclude: ['**/index.ts', '**/*.test.*'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
})

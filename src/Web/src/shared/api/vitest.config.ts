import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
export default defineConfig({
  root,
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: [join(root, '..', '..', 'test', 'setup.ts')],
    include: ['*.test.ts', '*.test.tsx'],
    coverage: {
      provider: 'v8',
      include: ['*.ts', '*.tsx'],
      exclude: ['*.test.*', 'types.ts', 'index.ts', 'vitest.config.ts'],
      reportsDirectory: join(root, '.coverage'),
      reporter: ['text', 'json'],
      thresholds: { statements: 80, branches: 80, functions: 80, lines: 80 },
    },
  },
})

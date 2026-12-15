import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // *.spec-tests.ts: tests written from the spec by the test-writer agent (CLAUDE.md)
  test: {
    include: [...configDefaults.include, 'tests/**/*.spec-tests.ts'],
    exclude: [...configDefaults.exclude, '.claude/**'], // session worktrees live there
  },
})

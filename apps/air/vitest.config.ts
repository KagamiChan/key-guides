import { defineConfig } from 'vitest/config'

// The tests compile a fresh publication without starting a Worker.
export default defineConfig({ test: { include: ['tests/*.test.ts'] } })

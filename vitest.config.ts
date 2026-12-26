import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { include: ['**/*.test.{ts,tsx}'], css: { include: [/plex-(sans|jp|sc)\.css/] } } })

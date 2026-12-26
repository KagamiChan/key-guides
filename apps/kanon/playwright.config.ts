import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './smoke',
  testMatch: '**/*.pw.ts',
  outputDir: './out/smoke',
  use: { baseURL: 'http://127.0.0.1:4179', headless: true, screenshot: 'only-on-failure' },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4179 --strictPort',
    url: 'http://127.0.0.1:4179',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
})

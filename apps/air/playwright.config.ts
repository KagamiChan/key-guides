import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4287'
export default defineConfig({
  testDir: './tests',
  testMatch: /smoke\.ts$/,
  outputDir: 'out/playwright',
  use: { baseURL, browserName: 'chromium', headless: true },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4287 --strictPort',
    url: baseURL,
  },
})

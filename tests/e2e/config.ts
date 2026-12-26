import { defineConfig } from '@playwright/test'
export function workerTests(port: number) {
  const baseURL = 'http://127.0.0.1:' + port
  return defineConfig({
    testDir: './e2e',
    workers: 2,
    timeout: 45000,
    expect: { timeout: 10000 },
    webServer: {
      command: 'wrangler dev --local --config dist/server/wrangler.json --ip 127.0.0.1 --port ' + port,
      url: baseURL + '/robots.txt',
      timeout: 90000,
      env: { WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
    },
    use: { baseURL, actionTimeout: 10000, trace: 'retain-on-failure' },
    projects: [
      { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
      {
        name: 'mobile',
        grepInvert: /@server/,
        use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
      },
    ],
  })
}

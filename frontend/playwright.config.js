import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests',
  outputDir: './node_modules/.test-results',
  use: {
    baseURL: 'http://127.0.0.1:5182',
    channel: process.env.BROWSER_CHANNEL || undefined,
    locale: 'de-DE',
  },
  webServer: {
    command: 'npm run dev -- --port 5182 --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:5182',
  },
})

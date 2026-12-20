import { defineConfig, devices } from '@playwright/test'

// Screen recordings for the demo video (video/README.md). Not part of the test suite.
export default defineConfig({
  testDir: 'e2e/video',
  testMatch: '*.video.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // A slightly smaller page, scaled up to 1080p later, keeps text readable on a phone.
    ...devices['Desktop Chrome'],
    viewport: { width: 1536, height: 864 },
    video: { mode: 'on', size: { width: 1536, height: 864 } }, // same as the page; build.py scales to 1080p
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    env: { VITE_API_URL: 'https://api.seatmap.test', VITE_COGNITO_CLIENT_ID: 'test-client', VITE_BEDROCK_IMPORT: 'true' }, // never the real API
  },
})

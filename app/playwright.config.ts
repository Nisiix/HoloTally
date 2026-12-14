import { defineConfig, devices } from '@playwright/test';

const PORTA = 4178;
const URL_BASE = `http://localhost:${PORTA}`;
// Per usare un Chrome già installato invece del Chromium di Playwright: CHROME_PATH=/usr/bin/google-chrome
const lancio = process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {};

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: URL_BASE, trace: 'on-first-retry', locale: 'it-IT', colorScheme: 'light', ...lancio },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...lancio } },
    { name: 'telefono-360', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, ...lancio } },
  ],
  webServer: {
    command: `npx vite --port ${PORTA} --strictPort`,
    url: URL_BASE,
    reuseExistingServer: !process.env.CI,
    // Supabase finto: le chiamate a supabase.test sono intercettate nei test (nessuna rete).
    env: {
      VITE_SUPABASE_URL: 'http://supabase.test',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'chiave-pubblica-di-test',
      VITE_SITE_URL: URL_BASE,
    },
  },
});

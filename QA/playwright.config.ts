import { defineConfig, devices } from '@playwright/test'
import { BASE_URL, ENCABEZADOS } from './support/entorno'

// En GitHub Actions se usa el Chromium de Playwright; en el equipo, el Chrome instalado.
const CI = !!process.env.CI
const chrome = CI ? devices['Desktop Chrome'] : { ...devices['Desktop Chrome'], channel: 'chrome' }
const navegadores = [
  { name: 'compatibilidad-chrome', use: chrome },
  ...(CI ? [] : [{ name: 'compatibilidad-edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } }]),
  { name: 'compatibilidad-firefox', use: devices['Desktop Firefox'] },
].map(p => ({ ...p, testDir: './integracion', testMatch: /navegadores\.spec\.ts/ }))

export default defineConfig({
  outputDir: 'reportes/resultados',
  timeout: 240_000,
  expect: { timeout: 20_000 },
  // Las pruebas comparten la base de datos: se ejecutan en orden, una a la vez.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'reportes/html', open: 'never' }],
    ['junit', { outputFile: 'reportes/junit.xml' }],
    ['json', { outputFile: 'reportes/resultados.json' }],
  ],
  globalSetup: './support/global-setup.ts',
  globalTeardown: './support/global-teardown.ts',
  use: {
    baseURL: BASE_URL,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: ENCABEZADOS,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  projects: [
    { name: 'funcionales', testDir: './funcionales', use: { ...chrome, viewport: { width: 1280, height: 900 } } },
    { name: 'integracion', testDir: './integracion', testIgnore: /navegadores\.spec\.ts/, use: { ...chrome, viewport: { width: 1280, height: 900 } } },
    ...navegadores,
    { name: 'usabilidad', testDir: './usabilidad', use: { ...chrome, viewport: { width: 1280, height: 900 } } },
  ],
})

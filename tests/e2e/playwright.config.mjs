import { defineConfig, devices } from '@playwright/test';

// E2E_NIGHTLY=1：夜间全量（retries=0，配合 --repeat-each=3 观察原始不稳定率）
// 其余环境（PR/本地）：CI 上 retries=1，避免偶发失败挡住合并
const NIGHTLY = !!process.env.E2E_NIGHTLY;

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.mjs/,
  testIgnore: ['results/**', 'node_modules/**'],
  outputDir: process.env.E2E_OUTPUT_DIR || 'results/artifacts',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  retries: NIGHTLY ? 0 : (process.env.CI ? 1 : 0),
  fullyParallel: true,
  // 夜间主集含访问线上的 csp-sweep，限制并发避免触发 WAF 限速
  workers: NIGHTLY ? 2 : undefined,
  forbidOnly: !!process.env.CI,
  reporter: [
    ['list'],
    ['json', { outputFile: process.env.E2E_JSON || 'results/results.json' }],
    ['html', { open: 'never', outputFolder: process.env.E2E_HTML || 'results/html' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    video: 'off',
  },
  webServer: {
    command: 'node server.mjs',
    url: 'http://127.0.0.1:4173/space/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['iPhone 13'] } },
  ],
});

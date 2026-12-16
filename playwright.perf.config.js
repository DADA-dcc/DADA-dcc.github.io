const path = require('path');
const { createRequire } = require('module');
const requireE2E = createRequire(path.resolve(__dirname, 'tests/e2e/package.json'));
const { defineConfig } = requireE2E('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/perf',
  testMatch: 'perf-baseline.spec.js',
  outputDir: path.resolve(__dirname, process.env.PERF_OUT || 'perf-results', 'playwright'),
  retries: 0,
  workers: 1,
  timeout: 180_000,
  fullyParallel: false,
  reporter: 'list',
  use: {
    launchOptions: {
      args: ['--use-gl=angle', '--use-angle=swiftshader'],
    },
  },
});

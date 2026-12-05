import { defineConfig } from 'vitest/config';

// Transition tests in a real browser (Chromium, through Playwright). `pnpm test:e2e`.
export default defineConfig({ test: { environment: 'node', include: ['e2e/**/*.e2e.ts'], testTimeout: 30_000, hookTimeout: 120_000, fileParallelism: false } });

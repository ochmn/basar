import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/simulation/**/*.test.ts'], environment: 'node', testTimeout: 600_000, maxWorkers: 5, disableConsoleIntercept: true },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/{unit,integration}/**/*.test.ts'],
    globalSetup: 'tests/integration/global-setup.ts',
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});

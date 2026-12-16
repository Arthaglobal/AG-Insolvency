import { defineConfig } from 'vitest/config';

/**
 * Acceptance tests AT-01 … AT-06 (AGIRCP-SSD-PKG-001 §7), end to end over HTTP against a separate
 * copy of the built API and a test database. See test/acceptance/README.md.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/acceptance/**/*.at.test.ts'],
    globalSetup: ['test/acceptance/setup/global.ts'],
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
  },
});
